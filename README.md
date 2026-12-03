# RacePass

Race planner for triathletes (working product name: Pacecard). Upload a course GPX, enter your
training numbers, get a race plan: power per section, pacing, fuel timeline, stickers and a cheer
link for your family.

- Architecture and plan: [docs/architecture.md](docs/architecture.md)
- Mockups: [design/mockups/](design/mockups/)

Status: milestone M0 (foundation) done; engine (M1) is next.

## Getting started

Requires Node 22.17 or newer (SvelteKit 3).

```sh
npm install
npm run dev      # dev server
npm test         # unit tests (Vitest)
npm run lint && npm run check && npm run build
npm run test:e2e # Playwright (run `npx playwright install` once first)
```

## Accounts and local data (M3)

Everything runs locally with no Cloudflare account, email or Google credentials:

```sh
cp .dev.vars.example .dev.vars          # local secrets/vars; never commit .dev.vars
npx wrangler d1 migrations apply racepass --local   # creates the local D1 tables
npm run dev                              # local D1 + R2 via the Cloudflare adapter's platform proxy
```

- Sign-in links: without `RESEND_API_KEY` the magic link is printed in the server console and kept
  in an in-memory outbox readable at `GET /api/dev/outbox` (`?to=email`). The route returns 404
  unless running `vite dev` or `ENABLE_DEV_OUTBOX=1` (set in `.dev.vars` and by the Playwright
  web server only; never set it in production).
- Google sign-in shows on `/login` only when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set.
- Production secrets: `npx wrangler secret put BETTER_AUTH_SECRET` (also `BETTER_AUTH_URL`,
  `RESEND_API_KEY`, `EMAIL_FROM`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`). Remote migrations:
  `npx wrangler d1 migrations apply racepass --remote`.
- Schema changes: edit `src/lib/server/db/schema.ts`, run `npm run db:generate`, commit `drizzle/`.
- `npm run test:e2e` builds, applies migrations to a throwaway state in `.wrangler/e2e-state` and
  runs the Worker with `wrangler dev` on port 4173. Set `PW_PORT` (e.g. `PW_PORT=4273 npm run test:e2e`)
  to use another port, so parallel worktrees do not clash.

Other scripts: `npm run format`, `npm run db:generate` (Drizzle migrations),
`npx wrangler types` (regenerate `worker-configuration.d.ts` after editing `wrangler.jsonc`).

## Payments (M4a)

Race Pass (EUR 19 / CHF 19) and Season Pass (EUR 49 / CHF 49, 12 months) are one-time Stripe Checkout payments with
Stripe Tax. Code: `src/lib/server/stripe.ts` (Workers client: fetch HTTP client, Web Crypto webhook
verification) and `src/lib/server/payments.ts` (checkout, fulfilment, refunds).

- `POST /api/checkout` `{kind: 'race_pass' | 'season_pass', raceId?, currency?: 'eur' | 'chf'}` →
  `{url, currency, fellBack}` (`fellBack`: CHF was asked for but no CHF price is configured, so the EUR
  price is used and /pass says so; the client sends only the currency, the server picks the Price id). 401 signed out,
  404 race not owned, 409 already has access, 503 when payments are not configured.
- `POST /api/webhooks/stripe`: signature-verified; `checkout.session.completed` and
  `checkout.session.async_payment_succeeded` fulfil, `checkout.session.async_payment_failed` is a
  no-op, `charge.refunded` (full refunds) marks the entitlement `refunded`,
  `charge.dispute.created` marks it `disputed` (access ends), `charge.dispute.closed` with status
  `won` reactivates a disputed one (lost: stays `disputed`). Unknown types → 200.
- Account deletion keeps an anonymised `purchase_record` per paid session (session id, kind,
  amount, currency, date, status; no user, email or race) so later refunds/disputes still match
  and for VAT records. A Race Pass whose race was deleted stays on `/account` as "Race Pass (race
  deleted)".
- `/pass/success?session_id=` fulfils right away by retrieving the session server-side (no wait for
  the webhook); async methods show "Payment processing" and poll `GET /api/pass/status?session_id=`.
  `GET /api/pass/status?race=` answers `{hasAccess}`.
- Fulfilment is idempotent (unique `stripe_checkout_session_id`), so webhook retries, the success
  page and duplicate deliveries never create a second entitlement.

**Currency:** visitors in CH/LI default to CHF, everyone else EUR (`request.cf.country`, else the
`cf-ipcountry` header; there is no `event.platform`). The choice is a `pc_currency` cookie set by the
EUR/CHF switch on `/pass` and the landing pricing; `GET /api/currency` returns the default for the
prerendered landing page. Locally (dev gate open) send `x-dev-country: CH` to fake the country.

**Without Stripe (local dev, e2e):** when `STRIPE_SECRET_KEY` is unset and the dev gate is open
(`vite dev` or `ENABLE_DEV_OUTBOX=1`), checkout sends you to `/dev/checkout`, a page labelled
"Test checkout (no real payment)". "Simulate successful payment" runs the same fulfilment with a
synthetic `dev_cs_…` session. With no key and the gate closed (production), `/api/checkout` answers
503 "Payments are not configured" and `/dev/checkout` is 404. When a key is set, `/dev/checkout`
is always 404.

### Stripe setup (owner, one time)

1. **Products and prices** (Dashboard → Product catalog), currency EUR, one-time, tax behaviour
   **inclusive**: "Race Pass" EUR 19.00 and "Season Pass" EUR 49.00. Copy the two `price_…` ids.
   Add a second price in **CHF** (same products, one-time, inclusive; CHF 19.00 / 49.00 are placeholders,
   change `PRICES.chf` in `src/lib/currency.ts` to match whatever you set) and copy those ids too.
   Without the CHF ids CHF visitors are charged EUR.
2. **Stripe Tax** (Dashboard → Tax): set the origin (head office) address, the default product tax
   code (e.g. "General – Electronically Supplied Services"), and add a registration for every
   jurisdiction where you are registered. Stripe only collects tax where a registration exists.
3. **Payment methods** (Dashboard → Settings → Payment methods): enable cards, Apple Pay, Google
   Pay and TWINT as wanted. Checkout uses dynamic payment methods, no code change needed.
4. **Webhook** (Dashboard → Developers → Webhooks → Add endpoint):
   `https://<your-domain>/api/webhooks/stripe`, events `checkout.session.completed`,
   `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`,
   `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`. Copy the signing secret
   (`whsec_…`).
5. **Secrets** (production):
   ```sh
   npx wrangler secret put STRIPE_SECRET_KEY        # sk_live_…
   npx wrangler secret put STRIPE_WEBHOOK_SECRET    # whsec_… from step 4
   npx wrangler secret put STRIPE_PRICE_RACE_PASS   # price_…
   npx wrangler secret put STRIPE_PRICE_SEASON_PASS # price_…
   npx wrangler secret put STRIPE_PRICE_RACE_PASS_CHF   # price_… (CHF)
   npx wrangler secret put STRIPE_PRICE_SEASON_PASS_CHF # price_… (CHF)
   ```
   `BETTER_AUTH_URL` must be the public origin: it builds the success and cancel URLs.
6. **Test locally with real Stripe (test mode)**: put `sk_test_…` and test-mode price ids in
   `.dev.vars`, then
   ```sh
   stripe listen --forward-to localhost:5173/api/webhooks/stripe   # prints a whsec_… for .dev.vars
   npm run dev
   ```
   Pay with `4242 4242 4242 4242`; refund from the Dashboard to see `charge.refunded` revoke access.

**VAT registration is the owner's job, not the code's:** Stripe is not a merchant of record.
Register for the EU non-Union OSS scheme (EU consumers) and for Swiss VAT once over the threshold,
enter those registrations in Stripe Tax, and file the returns. Get an accountant to confirm.

## Cloudflare setup (owner, one time)

1. `npx wrangler login`, then `npx wrangler d1 create racepass`; put the returned `database_id` in
   `wrangler.jsonc` (replace `REPLACE_ME`).
2. `npx wrangler r2 bucket create racepass-files`.
3. Create an API token (Workers edit, D1 edit, R2 edit) and add it as the GitHub Actions secret
   `CLOUDFLARE_API_TOKEN` (and `CLOUDFLARE_ACCOUNT_ID`). Pushes to `main` then deploy via
   `wrangler deploy`; without the secret the deploy job is skipped. The deploy job first runs
   `npx wrangler d1 migrations apply racepass --remote` (the D1 `database_name` in
   `wrangler.jsonc`), then `wrangler deploy`. The workflow has read-only `contents` permission and
   its actions are pinned to commit SHAs (update the SHA and the version comment together).
4. `BETTER_AUTH_URL` must be set on the Worker: without it the weather cron still refreshes
   forecasts but sends no emails (the links would be broken) and logs an error.

**No `workers.dev` or preview URLs.** `wrangler.jsonc` sets `workers_dev: false` and
`preview_urls: false`, because a preview of this Worker would use the production D1, R2 and
secrets. Staging later: add an `env.staging` block to `wrangler.jsonc` with its own `name`, D1
database, R2 bucket and vars (nothing is inherited for bindings), create those resources and set
its secrets with `npx wrangler secret put <NAME> --env staging`, apply migrations with
`--env staging`, and only there set `workers_dev: true`.
