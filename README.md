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
  runs the Worker with `wrangler dev` on port 4173.

Other scripts: `npm run format`, `npm run db:generate` (Drizzle migrations),
`npx wrangler types` (regenerate `worker-configuration.d.ts` after editing `wrangler.jsonc`).

## Cloudflare setup (owner, one time)

1. `npx wrangler login`, then `npx wrangler d1 create racepass`; put the returned `database_id` in
   `wrangler.jsonc` (replace `REPLACE_ME`).
2. `npx wrangler r2 bucket create racepass-files`.
3. Create an API token (Workers edit, D1 edit, R2 edit) and add it as the GitHub Actions secret
   `CLOUDFLARE_API_TOKEN` (and `CLOUDFLARE_ACCOUNT_ID`). Pushes to `main` then deploy via
   `wrangler deploy`; without the secret the deploy job is skipped.
4. Later milestones: apply migrations with `npx wrangler d1 migrations apply racepass --remote` and
   uncomment the cron trigger in `wrangler.jsonc` when weather refresh ships.
