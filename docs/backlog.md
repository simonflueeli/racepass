# Backlog (product owner)

Known follow-ups not yet scheduled into a milestone. Newest first within each group.

## Before launch (must)

- German (i18n): have the German privacy policy and terms (`src/lib/components/legal/*De.svelte`,
  marked "Entwurf — vor dem Launch anwaltlich prüfen lassen") reviewed together with the English
  ones; fill the same `[OWNER: ...]` placeholders. Have a native speaker proofread
  `messages/de.json` (tone "du"). Set `PUBLIC_SITE_ORIGIN` in `src/lib/site.ts` to the final
  domain (hreflang and sitemap URLs in the prerendered pages).
- Migration numbering: the locale column is `drizzle/0006_i18n_locale.sql` (journal idx 5; there is
  no 0005 file). If another branch adds 0005, regenerate/renumber before merging so the journal
  and files stay in order; D1 applies by file name.

- D1 migrations (0000–0004, 0006) are applied by the CI deploy job (`wrangler d1 migrations apply --remote`); for a manual first deploy run it once by hand.
- Weather (M6): set `BETTER_AUTH_URL`
  (MET User-Agent host and email links) or `WEATHER_USER_AGENT`; check Workers Logs for
  `weather_cron` after the first 6-hourly run. Mention MET Norway (CC BY 4.0) and weather emails
  in the privacy policy. Review the heat model (engine 1.1.0: +3% sweat/°C above 20 °C, run
  +0.4%/°C) and the email thresholds (3 min / 100 ml/h) in `src/lib/server/weather/rules.ts`.

- Cloudflare rate-limiting rule on `/login` and `/api/auth/*` (magic-link email bombing) and on
  `/api/races` POST. Needs the owner's Cloudflare account.
- Owner accounts/config: Cloudflare (D1 id, R2 bucket, API token secret in GitHub), Stripe
  (EUR 19 / 49 prices and CHF prices (set the amounts to your decision, update `PRICES.chf` in `src/lib/currency.ts`, add `STRIPE_PRICE_RACE_PASS_CHF` / `STRIPE_PRICE_SEASON_PASS_CHF` secrets), Stripe Tax origin address, webhook + 4 events), Resend (domain, EMAIL_FROM),
  `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`. VAT registration (EU non-Union OSS, Swiss VAT) with an
  accountant.
- Validate the engine on real GPX exports (race websites, Garmin, Komoot, Strava), ideally the
  real Rapperswil-Jona course. Only synthetic fixtures are tested so far.
- Lawyer review of the privacy policy and terms drafts (`/privacy`, `/terms`), fill every
  `[OWNER: ...]` placeholder (company, address, contact email, governing law, retention, refund
  policy) and remove the "Draft" note (`src/lib/components/LegalPage.svelte`). Confirm D1/R2 EU
  jurisdiction.

- Review (M7): mention the review in the
  privacy policy (derived summary stored; up to 3 original .FIT files only on opt-in, in the
  export, deleted with the account; the "How did it go?" email the day after race day, with its own
  unsubscribe). Validate `fit-summary.ts` and the calibration steps (`config.calibration`) on real
  Garmin / Wahoo / Coros multisport files; only synthetic fixtures are tested so far. Review the
  learning steps of engine 1.3.0 (carbs −10/−5%, fluid +10% at ≥ 25 °C, run hold back +0.01 /
  +0.005, FTP estimate IFs 0.95/0.90/0.80/0.72) with a coach. Check Workers Logs for
  `review_nudge_summary` after the first race weekend.

- Workers Paid plan: the weather job's subrequest budget (900) assumes it; on the free plan lower `DEFAULT_SUBREQUEST_BUDGET` in `src/lib/server/weather/job.ts`.
- Set `RESEND_API_KEY`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` before launch: sign-in now fails closed without them (`config_missing` in Workers Logs).

## Later (post-MVP, from the architecture doc)

- Review: an FTP estimate from heart rate + speed alone (no power) is not reliable and is
  skipped; revisit if a validated model turns up.
- Printed vinyl stickers (partner, price).
- Garmin/Strava sync; native app wrappers.
- Swiss German spelling: "ss" instead of "ß" for visitors from CH/LI (e.g. a `de-CH` locale
  generated from `de.json`, chosen by Accept-Language or the Cloudflare country).
- The cheer 404 page is cached publicly for 60 s and renders in the first viewer's locale;
  vary or skip the cache if that matters.
- The dev test checkout (`/dev/checkout`, dev gate only) is English-only by design.
- More languages: add the locale to `project.inlang/settings.json`, `LOCALES` in
  `src/lib/i18n/resolve.ts`, `LOCALE_PREFIXES` in `src/params.js` and a `messages/<l>.json`.
