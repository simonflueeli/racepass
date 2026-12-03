# RacePass (product name in mockups: Pacecard)

Race-plan web app for triathletes: GPX course + training numbers → predicted finish, bike power per
section, run pacing, fuel timeline, stickers/lock-screen exports, public cheer link, post-race review.

**Read first:** `docs/architecture.md` (features, accounts decision, stack, data model, API, milestones).
Collaborative copy: https://claude.ai/artifact/LkvUc52ba5mJhVa3SfkS2z
**UI reference:** `design/mockups/*.dc.html` — static HTML mockups (open in a browser; ignore the
`support.js` / `<x-dc>` wrapper). `canvas.json` lists screen titles. Match their layout, copy and tokens.

## Status

Done: M0 scaffold, landing, M1 engine, M2 free flow, M3 accounts, M4 Stripe + full plan,
M5 exports + cheer link + PWA offline, launch hardening (CSP, error ids, legal drafts, self-hosted
fonts), M6 race-week weather, M7 post-race review + calibration (engine 1.2.0), M7 follow-ups (fuel/run-split learning, FTP
estimate, up to 3 kept .FIT files, lazy FIT chunk out of the precache, post-race nudge email;
engine 1.3.0, migration 0004), English + German (Paraglide, engine 1.3.1 text keys,
migration 0006). Next: backlog
polish. Owner tasks: see `docs/backlog.md`.
The engine contract is `src/lib/engine/types.ts` + the signatures in `src/lib/engine/index.ts`:
change it only on purpose, since UI and server code depend on it.

## Product decisions (owner)

- Free tier shows finish time, likely range AND leg splits (swim/T1/bike/T2/run), as the landing
  page pricing says. Per-section targets, fuel, cheer link and exports are paid.
- MVP supports all distance types (sprint, olympic, 70.3, full, custom); marketing focuses on 70.3/full.
- English and German. Marketing pages have the locale in the URL (`/`, `/de`, `/de/privacy`);
  the app uses `user.locale` → cookie `pc_locale` → Accept-Language. German uses "du" and ß
  (Swiss "ss" spelling is a backlog item). Emails go out in the recipient's language, the
  cheer page and .ics in the athlete's.
- Prices in EUR and CHF: Switzerland/Liechtenstein default to CHF (Cloudflare country), everyone else EUR, with a
  switch on `/pass` and the landing pricing (cookie `pc_currency`). Display amounts live in `src/lib/currency.ts`;
  the charge is the per-currency Stripe Price id chosen server-side (`src/lib/server/currency.ts`).
- Brand in the UI: "Pacecard"; paid unlock: "Race Pass" / "Season Pass".
- Course map MVP: own SVG rendering of the route (no map tiles); MapLibre later if needed.
- Node 22.17+ is required (SvelteKit 3). Use npm (not pnpm).

## Stack (decided)

- SvelteKit + TypeScript on Cloudflare Workers (`@sveltejs/adapter-cloudflare`), single Worker
- Cloudflare D1 via Drizzle ORM; R2 for files; Cron Triggers for race-week weather
- Better Auth (magic link + Google), Resend for email
- Stripe Checkout + Stripe Tax for Race Pass €19 / CHF 19 and Season Pass €49 / CHF 49 (we handle VAT filing ourselves)
- Tailwind CSS v4; MapLibre + OpenFreeMap; @garmin/fitsdk; pdf-lib + @pdf-lib/fontkit (client-side exports)
- Vitest + Playwright (e2e port 4173, override with `PW_PORT` for parallel worktrees); GitHub Actions → Wrangler

## Conventions

- `src/lib/engine/` is pure TypeScript: no Svelte, no DOM (the GPX parser is string-based), no
  Cloudflare imports. It must run identically in the browser and the Worker. Deterministic; bump
  `ENGINE_VERSION` when outputs change.
- All engine tuning constants live in `src/lib/engine/config.ts`.
- Units inside the engine are SI (m, s, W, kg, m/s); format only at the UI edge.
- Every engine change needs fixture tests. The mockup's numbers are illustrative and partly
  physically inconsistent: realistic physics wins (CdA TT 0.24, Crr 0.004). The calibration test
  (mockup athlete: FTP 280, swim 1:50/100 m, run threshold 4:25/km, 70.3, synthetic 2-loop course)
  checks power targets, run paces, fuel rates and a 4:54–5:06 total (currently ≈ 5:03).
- Race timezone: `race.timezone` (IANA) is derived offline from the bike course start with
  `timezoneFor()` in `src/lib/timezone.ts` (`@photostructure/tz-lookup`, server-only: ~73 KB, ~29 KB gzip in
  the Worker; never import it from client code, use `src/lib/zone-date.ts` for date math). Set on
  create and lazily backfilled by `getOwnedRace`/`loadPublicCheer`. Cheer .ics uses `TZID=<zone>`
  (no VTIMEZONE block; floating when unknown); "days to go" uses the race zone.
- Weather (M6) enters the engine only via `RaceSetup.conditions` (stored in the plan inputs).
  The Worker's `scheduled` handler is added by `scripts/wrap-worker.mjs` in `npm run build`
  (never deploy a bare `vite build`); cron work lives in SvelteKit routes guarded by
  `isCronRequest`. MET requests only through `src/lib/server/weather/met.ts` (User-Agent, 4-decimal
  coords, cache); tests inject `fetch`, e2e uses `POST /api/dev/weather` with a fixture.
- Fuel item `atS` is race clock; bike-leg views subtract the bike start time.
- Full (paid) plans are computed and returned only server-side after an entitlement check.
  Entitlements are written only by `fulfillCheckoutSession` (`src/lib/server/payments.ts`) after
  Stripe verified the payment (signed webhook or server-side session retrieval on the success
  page), or by the dev test checkout (dev gate open AND no STRIPE_SECRET_KEY).
- Anonymous drafts live in IndexedDB until the user signs in.
- Privacy: raw .FIT files stay on the device unless the user opts in; cheer link shows planned
  times + first name only.
- Review (M7): `.FIT` is decoded in the browser (`src/lib/review/fit-decode.ts`, lazy `import()`
  only; never import it statically or from server code); only the `ActualRace` summary goes to
  `PUT /api/races/[id]/review`. Calibration math is `calibrate()` in the engine; the profile changes
  only via `POST /review/calibration` after the user confirms. Fixtures: `node scripts/make-fit-fixtures.mjs`.
  Learned inputs (`cdaFactor`, `carbsFactor`, `fluidFactor`, `runHoldBack`) are optional and
  bounded (clamped in `src/lib/engine/factors.ts`): absent = identical outputs. Kept originals:
  `review_file` rows + `fitKey(user, race, slot)`; deletion uses `fitKeys()` (all 3 slots).
  The post-race nudge (`src/lib/server/review-nudge.ts`) runs in the weather cron route after the
  weather job with the remaining budget; e2e uses `POST /api/dev/review-nudge`. Unsubscribe links
  are per kind (`unsubscribeUrl(..., 'review')` adds `k=review`; weather links have no `k`).
- Copy (i18n): never hard-code user-facing text. Add the key to BOTH `messages/en.json` and
  `messages/de.json` (same `{placeholders}`), then use `m.key()` with `m` imported from
  `#lib/i18n/index.ts` (alias `{ m as i18n }` where `m` is taken). `npm run i18n:check` (also in
  `npm run check` and the tests) fails on missing, extra or unused keys. Plurals: separate
  `_one` / `_n` keys. Numbers and dates only via `#lib/format.ts` (Intl per locale). For another
  person's language (emails, cheer page) wrap the rendering in `withLocale(locale, () => …)`.
  Marketing links: `resolve('/[[lang=locale]]/terms', { lang: langParam() })`.
  Engine text: the engine stays English; new output strings get a stable key + params next to
  the English string (`EngineText`) and a translator in `src/lib/i18n/engine-text.ts` with the
  English fallback (stored plans without keys must still render).
- Design tokens: ground #F3F3EF, ink #0E1116, accent #FF5A1F, swim #2F6BFF, muted text #5C6170,
  borders #E4E4DE; fonts Inter (text) and Archivo at 72% stretch (numbers, headings).
