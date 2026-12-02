# Backlog (product owner)

Known follow-ups not yet scheduled into a milestone. Newest first within each group.

## Before launch (must)

- Cloudflare rate-limiting rule on `/login` and `/api/auth/*` (magic-link email bombing) and on
  `/api/races` POST. Needs the owner's Cloudflare account.
- Owner accounts/config: Cloudflare (D1 id, R2 bucket, API token secret in GitHub), Stripe
  (EUR 19 / 49 prices, Stripe Tax origin address, webhook + 4 events), Resend (domain, EMAIL_FROM),
  `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`. VAT registration (EU non-Union OSS, Swiss VAT) with an
  accountant.
- Validate the engine on real GPX exports (race websites, Garmin, Komoot, Strava), ideally the
  real Rapperswil-Jona course. Only synthetic fixtures are tested so far.
- Privacy policy and terms (placeholders at `/privacy`, `/terms`).
- Remove the temporary prerender tolerance for `/login` and `/plan/*` in `vite.config.ts` and the
  `svelte/no-navigation-without-resolve` override for landing files, now that those routes exist.
- Race timezone is null: derive it from the course start lat/lon; "days to go" and cheer .ics use
  floating local time until then.

## Polish

- Desktop bike chart strip: "≤255 W" label wraps, short sections truncate to "Clim…".
- Mobile landing header hides the anchor links and "Log in" (no menu).
- `PredictionSummary.svelte` duplicates the free prediction page markup; refactor to one component.
- Desktop fuel page reuses the 480 px column; design a wide layout.
- Section terrain column lacks grade ("Climb 1 · 6%"): add avg grade to `BikeSectionPlan` output.
- No-power-meter (`ftpW: null`) plan rendering has no test.
- Aid-station editing UI on saved races (PATCH API exists).
- Loop count override in step 1 (auto-detection only).

## Later (post-MVP, from the architecture doc)

- M6 race-week weather (MET Norway, cron, email).
- M7 post-race review (.FIT) and calibration.
- Printed vinyl stickers (partner, price).
- Garmin/Strava sync; native app wrappers; German translation; CHF prices.
