# Backlog (product owner)

Known follow-ups not yet scheduled into a milestone. Newest first within each group.

## Before launch (must)

- Weather (M6): apply migration `0001_m6_weather.sql` to production D1; set `BETTER_AUTH_URL`
  (MET User-Agent host and email links) or `WEATHER_USER_AGENT`; check Workers Logs for
  `weather_cron` after the first 6-hourly run. Mention MET Norway (CC BY 4.0) and weather emails
  in the privacy policy. Review the heat model (engine 1.1.0: +3% sweat/°C above 20 °C, run
  +0.4%/°C) and the email thresholds (3 min / 100 ml/h) in `src/lib/server/weather/rules.ts`.

- Cloudflare rate-limiting rule on `/login` and `/api/auth/*` (magic-link email bombing) and on
  `/api/races` POST. Needs the owner's Cloudflare account.
- Owner accounts/config: Cloudflare (D1 id, R2 bucket, API token secret in GitHub), Stripe
  (EUR 19 / 49 prices, Stripe Tax origin address, webhook + 4 events), Resend (domain, EMAIL_FROM),
  `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`. VAT registration (EU non-Union OSS, Swiss VAT) with an
  accountant.
- Validate the engine on real GPX exports (race websites, Garmin, Komoot, Strava), ideally the
  real Rapperswil-Jona course. Only synthetic fixtures are tested so far.
- Lawyer review of the privacy policy and terms drafts (`/privacy`, `/terms`), fill every
  `[OWNER: ...]` placeholder (company, address, contact email, governing law, retention, refund
  policy) and remove the "Draft" note (`src/lib/components/LegalPage.svelte`). Confirm D1/R2 EU
  jurisdiction.

- Review (M7): apply migration `0002_m7_review.sql` to production D1. Mention the review in the
  privacy policy (derived summary stored; original .FIT only on opt-in, in the export, deleted with
  the account). Validate `fit-summary.ts` and the calibration steps (`config.calibration`) on real
  Garmin / Wahoo / Coros multisport files; only synthetic fixtures are tested so far.

## Later (post-MVP, from the architecture doc)

- Review follow-ups: keep several original files (opt-in works for one file); calibrate FTP for
  athletes without a power meter; use the fuel self-report in the next fuel plan; feed per-km run
  fade into the run blocks; exclude the lazy FIT SDK chunk (~64 KB gzip) from the service-worker
  precache; email nudge after race day.
- Printed vinyl stickers (partner, price).
- Garmin/Strava sync; native app wrappers; German translation; CHF prices.
