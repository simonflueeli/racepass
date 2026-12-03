# RacePass — Product & Technical Architecture

As of 2026-12-03. Source of truth for collaboration: the Claude Doc
https://claude.ai/artifact/LkvUc52ba5mJhVa3SfkS2z — this file is the repo copy for implementation.
If the two disagree, update both.

## Summary

We build RacePass as one responsive web app (installable PWA) on Cloudflare, with light accounts, for about €5–10 per month in production. The product in the mockups is called **Pacecard**; **Race Pass** is its paid per-race unlock. It turns a race course GPX and a triathlete's training numbers into a race plan: predicted finish, bike power per section, run pacing, a fuel timeline, printable stickers, a lock-screen wallpaper, a public cheer link for family, and a post-race review.

Key decisions:

- **Accounts: yes, but only when needed.** The free finish-time prediction works without signing up. An account (passwordless email link) is required to buy a Race Pass, save races, use the cheer link and get the post-race review.
- **Platform: web first, not app stores.** One SvelteKit app serves the phone screens, the desktop view, the cheer link and the landing page. Native wrappers can come later.
- **Hosting: Cloudflare** (Workers, D1, R2, Cron). Free tier while building, Workers Paid ($5/month) at launch.
- **Heavy work runs in the browser.** GPX and .FIT parsing, PDF stickers and the lock-screen image are made on the user's device.
- **Payments through Stripe** (Checkout + Stripe Tax). Stripe is not a merchant of record, so we register for and file VAT ourselves; Stripe Tax computes and collects it.

## What the prototype shows

Mockups: `design/mockups/*.dc.html` (index in `design/mockups/canvas.json`), originally at
https://claude.ai/artifact/4gMFN8ZnvsQw7aBMXu6Myh. 13 artboards: 10 phone screens (390 × 844), a desktop plan view, an A4 sticker sheet and a landing page. Worked example: IRONMAN 70.3 Rapperswil-Jona, 14 Jun 2027, FTP 280 W, swim 1:50/100 m, run threshold 4:25/km → predicted 4:56:00.

| Screen (file) | Purpose | Key content and interactions |
| --- | --- | --- |
| 0 · Home (`Home`) | Returning user | Next-race card (countdown, plan time, elevation sparkline, weather/cheer chips); past races with review status or "Add .FIT"; avatar; "Plan a new race" |
| 1 · Course upload (`Main`) | Step 1 of 2 | Race name, distance chip, date + start time; GPX upload; route map with aid stations; elevation profile; distance, climbing, key climbs; tap map to add aid stations; optional run course |
| 2 · Athlete inputs (`Inputs`) | Step 2 of 2 | Goal finish strong / target time; swim pace; FTP; position TT/road; run threshold; weight; sweat rate; salty sweater; no-power-meter fallback |
| Paywall (`Paywall`) | Conversion | Free prediction shown; Race Pass €19 (CHF 19 in Switzerland/Liechtenstein, switchable); Season Pass €49 / CHF 49 / 12 months; one-time payment; restore purchase |
| 3 · Race plan (`Plan`) | Core output | Finish + range (4:50–5:04); split bar; leg times; race-week weather banner; bike card (avg 205 W, NP 212, IF 0.76) with per-section power and climb caps; run in 3 blocks; swim pace, T1, T2; share |
| 4 · Fuel plan (`Nutrition`) | Nutrition | 80 g carbs/h, 700 ml/h, 700 mg sodium/h; timeline from −3:00 through bike and run tied to km, aid stations, terrain; caffeine; over-drinking note; print sticker |
| 5 · Cheer link (`Cheer`) | Public, no login | Clock times per spectator spot; "planned, not live"; add to calendar; send to family; "make your own plan" |
| 6 · Review (`Review`) | After race | .FIT import; plan vs actual per leg/transition; climb power vs cap per loop; run pace per km and fade; advice; "model learns from N races" |
| Export (`Export`) | Take-aways | Sticker sheet A4 PDF; lock-screen wallpaper; 2-page plan PDF; printed vinyl (price open) |
| Lock screen (`LockScreen`) | Phone image | Target, legs with cues, fuel |
| Sticker sheet (`Sticker`) | A4 print | Top tube 230×30 mm, run 150×28 mm, stem 50×50 mm, transition box 120×30 mm with T1 checklist |
| Desktop plan (`Desktop`) | Wide view | Tabs plan/fuel/cheer/review; bike pacing chart per loop; section table (terrain, target, speed, split, cue); fuel list; cheer link copy |
| Landing (`Landing`) | Marketing | Hero, 3 steps, features, pricing Free/€19/€49 (or CHF), FAQ, log in, not-affiliated disclaimer |

Implied but not shown: sign-in, checkout, editing a built plan, aid-station editing, settings, data deletion, race-week email. Run course is optional, so the run plan must work from distance alone.

## Features

Tier: Free, Pass (Race Pass or Season Pass), Account, Public (no login).

| ID | Feature | Tier | Release | Acceptance criteria |
| --- | --- | --- | --- | --- |
| F1 | Course upload and analysis | Free | MVP | GPX (track + optional waypoints) ≤ 10 MB; distance, climbing, route, elevation profile; loops and 3–8 sections per loop (flat, climb, descent, rolling); waypoints → aid stations |
| F2 | Aid-station editing | Free | MVP | Add, move, delete by tapping the route or entering a km |
| F3 | Race details | Free | MVP | Name, distance type (sprint, olympic, 70.3, full, custom), date, start time, timezone from course location |
| F4 | Athlete inputs | Free | MVP | Swim pace, FTP / 20-min power / none, position, run threshold, weight, sweat rate, salt; goal; saved as profile for next race |
| F5 | Free prediction | Free | MVP | Finish, range and leg splits within 2 s; no account |
| F6 | Race Pass / Season Pass | Pass | MVP | €19 per race or €49 / 12 months; unlock within 10 s of payment; restore by signing in on any device |
| F7 | Full race plan | Pass | MVP | Bike power + speed per section, climb caps, spin on descents, loop-2 rule; run 3 blocks; swim; T1/T2; desktop table; no power meter → speed targets |
| F8 | Fuel plan | Pass | MVP | Carbs/fluid/sodium per hour; timeline placed on descents and aid stations, never on climbs; caffeine; fluid ≤ sweat rate |
| F9 | Exports | Pass | MVP | A4 sticker PDF at true mm size, lock-screen PNG, 2-page plan PDF; all on device |
| F10 | Cheer link | Public | MVP | Clock times per spectator spot, .ics, share sheet, OG preview; owner can disable; planned times only |
| F11 | My races | Account | MVP | Next race countdown; past races with review status |
| F12 | Race-week weather | Pass (card + finish delta: Account) | v1.1 | Done (M6): forecast card from 10 days out; from 7 days out wind + heat adjust targets, fluid and finish; email on first forecast and on material change; see "M6 · Race-week weather" |
| F13 | Post-race review | Pass | v1.1 | Done (M7): .FIT parsed on the device (or manual splits); plan vs actual per leg, bike section and run block; climbs vs cap; run pace per km + fade; verdict + fuel self-report; see "M7 · Post-race review" |
| F14 | Personal calibration | Pass | v1.1 | Done (M7 + follow-ups): bounded suggestions (swim pace, effective CdA factor, run threshold, carb/fluid factors from the fuel self-report, run hold back from a fade, FTP estimate without an FTP) written to the athlete profile only on confirm; "learns from N races"; post-race nudge email |
| F15 | Landing page | Public | MVP | Static, fast, sample plan, pricing, FAQ, legal pages |
| F16 | Printed vinyl | Pass | Later | Print partner; price and partner open |
| F17 | Watch / platform sync | Account | Later | Garmin or Strava import; push targets as workout |
| F18 | Native apps | — | Later | Capacitor wrapper if store presence proves worth it |

### Planning engine — starting models

Defaults chosen so the mockup example reproduces. All constants in `src/lib/engine/config.ts`.

- **Course:** resample every 50 m, smooth elevation over ~100 m, grade per point; climb = sustained grade > 3% for ≥ 400 m; loops found when the track passes the start again.
- **Bike:** steady-state physics (Crr, gravity, aero drag with CdA by position, drivetrain loss, air density from altitude + temperature), solved for speed per section. Base intensity by distance (70.3 ≈ IF 0.75–0.78); climbs capped ≈ 0.9 × FTP; spin on fast descents. Mockup: FTP 280 → 205 W avg, 250 W cap, 2:32:10.
- **Run:** race pace from threshold + distance (70.3 ≈ 1.10 × threshold pace); blocks hold back / lock in / empty it (+2%, 0%, −3%). Mockup: 4:25 → 4:51 avg, 1:42:20.
- **Swim:** ≈ CSS + 1 s/100 m. Transitions: defaults by distance (70.3: T1 4:00, T2 2:30), editable.
- **Range:** ≈ ±2.5% around prediction, narrowed by calibration.
- **Fuel:** carbs/h by distance + intensity (70.3 bike 80 g); fluid = min(sweat rate, 0.8 L/h); sodium 700 mg/h (salty 1,000). Product library: gel 25 g, bar 40 g, bottle mix 60 g, cola.
- **Cheer times:** race start + cumulative planned splits at spectator points (swim exit, end of each bike loop, T2, each run lap, finish).

## User accounts: yes, deferred until they pay or save

Needed for: purchases across devices + restore; My races; calibration history; weather email; cheer link ownership.

Flow is **anonymous first**:

| Stage | Identity | Where data lives |
| --- | --- | --- |
| Upload, inputs, free prediction | None | Browser (IndexedDB); only the processed profile is sent for prediction |
| "Get Race Pass" or "Save race" | Email magic link (Google optional) | Draft uploaded and attached to the account |
| After | Session cookie, 30 days, renewed on use | Server (D1 + R2) |

Auth: Better Auth (magic-link plugin, Google; Drizzle adapter on D1). Email via Resend. HttpOnly, Secure, SameSite=Lax cookie; no tokens in localStorage. Roles: user, admin flag.
Rejected: no accounts (licence keys, no history); hosted auth like Clerk/Auth0 (extra vendor and cost).

## Technical architecture

```
┌──────────── Athlete's browser · PWA ────────────┐   ┌── Family's browser ──┐
│ Svelte UI          │ Planning engine (TS)       │   │ cheer page, .ics,    │
│ File parsers       │ Exports (PDF, PNG)         │   │ share sheet          │
└───────────────┬─────────────────────────────────┘   └──────────┬───────────┘
                │ profile + inputs (JSON)                        │ GET /c/:slug
┌───────────────▼──── Cloudflare Worker · SvelteKit ─────────────▼───────────┐
│ SSR pages │ API routes (shared engine) │ Better Auth │ Cron (race week)    │
└───────────────┬───────────────────────────────────────┬────────────────────┘
      ┌─────────▼─────────┐                 ┌───────────▼──────────────────────┐
      │ D1 (SQLite) · R2  │                 │ Stripe · Resend · MET Norway ·   │
      │ (EU jurisdiction) │                 │ OpenFreeMap tiles (browser)      │
      └───────────────────┘                 └──────────────────────────────────┘
```

The same engine code runs in the browser (instant feedback) and in the Worker (stored, paid plan — the full plan is never computed for someone who has not paid). Stripe Checkout is a hosted payment page and confirms via webhook to the Worker.

Main flows:

1. **Free prediction:** browser parses GPX, resamples, `POST /api/predict` with profile + inputs; nothing stored.
2. **Save and buy:** magic-link sign in → draft (raw GPX + inputs) uploaded to R2/D1 → Stripe Checkout → webhook writes entitlement → Worker computes full plan, stores a plan version.
3. **Race day:** plan, fuel and exports cached by the service worker, open offline; cheer page rendered by the Worker from the stored plan.
4. **Race week:** cron (every 6 h) fetches the forecast for races up to 10 days out, from 7 days out recomputes with wind + heat, saves a new plan version, emails on the first forecast and when the plan moved materially (details: M6 section).
5. **After race:** browser decodes .FIT, sends per-leg/section/block summary; Worker writes the review; calibration is applied to the profile only when the user confirms.

## Technology stack and costs

Prices approximate from memory — verify before launch.

| Layer | Choice | Why | Cost |
| --- | --- | --- | --- |
| Language | TypeScript everywhere | Engine shared by browser and Worker | Free |
| Framework | SvelteKit + `@sveltejs/adapter-cloudflare` | SSR for landing/cheer (previews, SEO), small bundles, form actions | Free |
| Styling | Tailwind CSS v4 with mockup tokens | ground #F3F3EF, ink #0E1116, accent #FF5A1F, swim #2F6BFF; Archivo (condensed, 72% stretch) for numbers, Inter for text | Free |
| PWA | `static/manifest.webmanifest` + SvelteKit's built-in service worker (`src/service-worker/`, rules in `src/lib/sw/policy.ts`) | Home-screen install, offline race day | Free |
| Hosting/API | Cloudflare Workers (assets + SSR + API in one Worker) | Free tier allows commercial use | Free → $5/mo Workers Paid at launch |
| Database | Cloudflare D1 + Drizzle ORM | Relational, typed migrations, zero ops | Included |
| Files | Cloudflare R2 | GPX, course JSON, opt-in .FIT; no egress fees | 10 GB free |
| Jobs | Cloudflare Cron Triggers | Race-week weather every 6 h | Included |
| Auth | Better Auth | See above | Free |
| Email | Resend | Magic links, weather updates | Free ≈ 3,000/month |
| Payments | Stripe Checkout + Stripe Tax | Hosted checkout (cards, Apple/Google Pay, TWINT), receipts, refunds, webhooks; Stripe Tax computes VAT | ≈ 1.5–3% + €0.25 per sale + ≈ 0.5% Stripe Tax |
| Weather | MET Norway Locationforecast | Free, global, commercial OK with attribution; needs identifying User-Agent | Free |
| Map | MapLibre GL JS + OpenFreeMap | No key, no fees | Free |
| GPX | Own parser (DOMParser) in engine | Simple XML, no dependency | Free |
| .FIT | `@garmin/fitsdk` in browser | Official decoder, multisport | Free |
| PDF/images | Pure layout functions → display list (mm/px) → pdf-lib + @pdf-lib/fontkit (embedded Latin-subset TTFs) / canvas → PNG; loaded lazily on export | Exact mm sizes, real text, no server cost | Free |
| Charts | Plain SVG components | Match the mockups | Free |
| Validation | Zod | Shared API + engine schemas | Free |
| Tests | Vitest, Playwright | Engine fixture tests | Free |
| CI/CD | GitHub Actions → Wrangler; preview per PR | | Free |
| Monitoring | Sentry free; Cloudflare Web Analytics (cookieless) | No consent banner | Free |
| Domain | e.g. pacecard.app | Cheer links | ≈ $15/year |

Alternatives rejected: Next.js on Vercel + Supabase (Vercel Hobby excludes commercial use, Supabase free pauses when idle); native apps (two codebases, store fees).

## Data model and API

Eighteen D1 tables (four from Better Auth). Bulky files in R2 by key. Plans stored as versioned JSON.

| Table | Key columns | Notes |
| --- | --- | --- |
| user, session, account, verification | Better Auth | Email, name, Google link, magic-link tokens; `user.weather_emails`, `user.review_emails` (default on), `user.locale` (en/de, null = not chosen) |
| athlete_profile | user_id, swim_pace_s_per_100m, ftp_w, position, run_threshold_s_per_km, weight_kg, sweat_l_per_h, salty, cda_factor, carbs_factor, fluid_factor, run_hold_back, updated_at | Prefills next race (`GET /api/me/profile`); the last four from calibration (M7), null = engine default |
| course | id, user_id, sport (bike/run), r2_gpx_key, r2_profile_key, distance_m, gain_m, loops, start_lat, start_lon, bbox | Profile JSON = resampled points + sections |
| aid_station | id, course_id, km, label, source (gpx/user) | Editable |
| race | id, user_id, name, distance_type, date, start_time, timezone, bike_course_id, run_course_id, goal_type, goal_time_s, status | One per event |
| plan | id, race_id, version, engine_version, inputs_json, weather_json, output_json, created_at | Latest shown; history kept |
| entitlement | id, user_id, kind (race_pass/season_pass), race_id (null for season), valid_until, stripe_checkout_session_id, status | Written only by webhook |
| cheer_link | slug, race_id, enabled, athlete_display_name, created_at | Public read |
| race_result | id, race_id (unique), source (fit/manual), legs_json, climbs_json, run_km_json, fuel_json, file_name, plan_version, calibration_applied_at, imported_at, updated_at | Review (M7): derived summary only |
| review_file | race_id, slot (1–3), r2_key, file_name, sport (swim/bike/run/multi), bytes, created_at | Opt-in original .FIT files (PK race + slot); migration 0004 moved the single kept file of earlier reviews to slot 1 |
| review_email | race_id (PK), sent_at | Post-race nudge sent: at most one per race, ever (claimed before sending) |
| calibration | user_id, bike_factor, run_fade_factor, swim_factor, races_count, updated_at | Written when a review's suggestions are applied: bike_factor = CdA factor, swim/run = last applied ratio, races_count = reviews applied |
| weather_check | race_id, fetched_at, forecast_json, changed_targets, conditions_json, plan_version, delta_json | One row per run and race: forecast points around the race, derived race weather, delta vs. no forecast; drives the weather card |
| weather_forecast | location_key (lat,lon at 4 decimals), fetched_at, expires_at, last_modified, forecast_json | MET cache per location (Expires / If-Modified-Since) |
| weather_email | race_id, kind (forecast/change), day, plan_version, sent_at | Unique (race_id, day) = max one weather email per race per UTC day; plan_version = baseline for the next change check |

Paid access rule: full plan only if an active entitlement for that race_id exists, or a season pass with `valid_until` in the future; otherwise the server returns only the prediction fields.

| Method and path | Auth | Purpose |
| --- | --- | --- |
| POST /api/predict | None | Profile + inputs → prediction; stateless, rate limited |
| /api/auth/* | — | Better Auth |
| POST /api/races | User | Create race from local draft |
| GET, PATCH, DELETE /api/races/:id | Owner | Read, edit details/aid stations, delete |
| POST /api/races/:id/plan | Owner | Recompute; full plan if entitled |
| POST /api/checkout | User | Stripe Checkout Session for race_pass (race_id) or season_pass |
| POST /api/webhooks/stripe | Signature | Verify, write entitlement idempotently, handle refunds |
| PUT /api/races/:id/cheer | Owner, entitled | Enable/disable; returns slug |
| GET /c/:slug, /c/:slug.ics, /c/:slug/og.png | Public | Cheer page, calendar, preview image |
| PUT, PATCH, DELETE /api/races/:id/review | Owner, entitled, after race day | Derived summary (≤ 64 KB) / fuel self-report / delete |
| PUT, GET, DELETE /api/races/:id/review/file?slot=1..3 | Owner, entitled, after race day (GET/DELETE: owner) | Opt-in original .FIT files, up to 3 (≤ 10 MB each, FIT header check, `x-file-sport`); DELETE without slot removes all |
| POST /api/races/:id/review/calibration | Owner, entitled, after race day | Apply chosen suggestions to the athlete profile (recomputed server-side) |
| GET /api/me/profile | User | Athlete profile for prefill |
| GET /api/me/export, DELETE /api/me | User | GDPR export and deletion |
| Cron `0 */6 * * *` → POST /api/cron/weather | System (in-isolate token) | Races ≤ 10 days out: forecast; ≤ 7 days: recompute, email; then the post-race nudge with the rest of the subrequest budget |
| GET/POST /unsubscribe?u=&t=[&k=review] | Signed link | Weather (no `k`) or race review emails off (HMAC token per kind, POST to confirm) |
| POST /api/dev/weather | Dev gate + owner | Runs the weather job now for one race with a fixture forecast (e2e) |
| POST /api/dev/review-nudge | Dev gate + owner | Runs the nudge job for one race as if it were noon the day after race day (e2e) |

## Security, privacy, performance, operations

- **Privacy (GDPR, Swiss revDSG):** minimal data; raw .FIT on device by default; D1/R2 EU jurisdiction; export + deletion; privacy policy and terms before launch; cookieless analytics.
- **Cheer link:** planned times + first name only; slug = name + 4 random chars; owner can disable; `noindex`.
- **Payments:** entitlements only from the verified Stripe webhook (checkout.session.completed, charge.refunded); idempotent on Stripe event id.
- **Currency:** EUR or CHF. Default from Cloudflare's visitor country (`request.cf.country` / `cf-ipcountry`; CH and LI → CHF), overridden by the `pc_currency` cookie set by the switch on `/pass` and the landing pricing. The client sends only `currency`; the server maps it to the Stripe Price id (`STRIPE_PRICE_*` for EUR, `STRIPE_PRICE_*_CHF` for CHF) and falls back to EUR (telling the buyer) when the CHF price is not configured. `entitlement.amount_total`/`currency` record what was paid and show on /account. Display amounts: `src/lib/currency.ts`.
- **Auth:** HttpOnly cookies; SvelteKit CSRF protection; magic links 15 min, single use; rate limits on sign-in and /api/predict.
- **Uploads:** GPX ≤ 10 MB parsed in browser; server accepts the processed profile (Zod, capped point count) + raw file for storage.
- **Performance:** prediction < 2 s on mid-range phone; landing LCP < 2 s on 4G; < 200 KB JS on first app load.
- **Offline:** the service worker precaches the build (incl. the lazy export chunks) and the export fonts, except the lazy .FIT decoder chunk (post-race review, ~64 KB gzip, needed only online after a race), which is cached on first use (a Vite plugin in `vite.config.ts` lists it as `virtual:pacecard-lazy-chunks`; `precachePlan` in `src/lib/sw/policy.ts`); race pages (`/races`, `/races/[id]`, plan, fuel, export + their `__data.json`) are network-first with a per-URL copy used only when the network fails. Never cached: `/api/*`, `/login`, `/account`, `/c/*`, `/pass*`, non-GET. The page copies are cleared on sign-in, sign-out and account deletion. New versions take over at the next navigation; old build caches go once cached pages were refreshed.
- **Reliability:** deterministic, versioned engine (`engine_version` per plan); recompute creates a new version.
- **Accessibility:** 4.5:1 contrast, real buttons/labels, 44 px targets.
- **Ops:** Sentry; D1 Time Travel (30 days); preview env per PR; deploy main after tests.
- **Security headers / CSP:** SvelteKit's `csp` option (vite.config.ts) emits a nonce-based CSP on dynamic pages and a hash-based `<meta>` CSP on prerendered pages: self only, plus Google Fonts (styles/fonts) and `accounts.google.com` as form target; no Stripe or Google JS (both are redirects); `img-src` self/data/blob; same-origin service worker and manifest. `hooks.server.ts` adds HSTS, nosniff, Referrer-Policy, Permissions-Policy, X-Frame-Options and `frame-ancestors 'none'`; the root `_headers` file repeats them for prerendered pages and static assets, which never reach the Worker. e2e (`security.e2e.ts`, `exports.e2e.ts`) fails on any CSP violation.
- **Error logging:** `handleError` in `hooks.server.ts` / `hooks.client.ts` writes one JSON line (`event: unhandled_error`, errorId, routeId, status, scrubbed message/stack; no URLs, emails or tokens) via `src/lib/error-log.ts` and returns the id, shown by `+error.svelte`. Read it in Workers Logs or `wrangler tail`. To add Sentry later: init it in both hooks files and call its capture function next to `logError`; allow its ingest host in `connect-src`.
- **Legal:** keep "not affiliated with IRONMAN or any race organiser"; no race logos.

## Implementation plan

Engine first, then the free flow, then money. Each milestone ends deployed.

```
racepass/
  CLAUDE.md
  docs/architecture.md
  design/mockups/               13 .dc.html artboards + canvas.json
  src/lib/engine/               pure TS: gpx, course, bike, run, swim, fuel, cheer, config.ts
  src/lib/engine/__fixtures__/  sample GPX + expected outputs
  src/lib/components/           Svelte UI
  src/lib/export/               sticker PDF, plan PDF, lock-screen PNG
  src/lib/server/               db (Drizzle schema), auth, stripe, weather, email
  src/routes/                   (marketing) landing, (app) races, c/[slug], api/
  drizzle/                      migrations
  wrangler.toml                 D1, R2, cron bindings
  tests/e2e/                    Playwright
```

1. **M0 · Foundation:** SvelteKit + TS + Tailwind tokens, Worker with D1/R2 bindings, Vitest, Playwright, GitHub Actions deploy, domain.
2. **M1 · Engine:** GPX parser, resampling, sections + loops, bike physics, run/swim, prediction + range. Gate: Rapperswil example reproduces 4:56:00 ± 1 min and the mockup's section targets.
3. **M2 · Free flow:** screens 1, 2, free prediction, IndexedDB draft, landing page. Gate: stranger gets a prediction in < 3 min on a phone.
4. **M3 · Accounts:** Better Auth, claim draft, My races, athlete profile.
5. **M4 · Payments + full plan:** Stripe Checkout/webhook, entitlements, paywall, plan, fuel, desktop. Gate: real €19 purchase unlocks on a second device.
6. **M5 · Exports + cheer link:** sticker PDF, plan PDF, lock-screen PNG, cheer page, .ics, OG image, PWA offline.
7. **Launch:** legal pages (drafts written, lawyer review open), export/deletion, security headers and error logging (done; Sentry optional), Workers Paid.
8. **M6 · Weather (v1.1).** Done, see below.
9. **M7 · Review + calibration (v1.1).** Done, see below.

First tasks:

- [ ] Confirm product name and domain
- [ ] Create GitHub repo, Cloudflare account, D1 database, R2 bucket
- [ ] Scaffold SvelteKit with Cloudflare adapter and Tailwind tokens
- [ ] Get a real bike course GPX (ideally Rapperswil-Jona) as first engine fixture
- [ ] Write engine types (Course, Section, AthleteInputs, Plan) and GPX parser with tests
- [ ] Open Stripe (with Stripe Tax) and Resend accounts; clarify VAT registration (Swiss VAT, EU non-Union OSS) with an accountant

## M6 · Race-week weather (done)

- **Source:** MET Norway Locationforecast 2.0 `compact` (`src/lib/server/weather/met.ts`), free, no
  key, CC BY 4.0 (credit "MET Norway" on the card and in emails). Terms honoured: identifying
  User-Agent (`WEATHER_USER_AGENT`, default `Pacecard/1.0 https://<BETTER_AUTH_URL host>`, never a
  personal email), coordinates rounded to 4 decimals, one cache row per location
  (`weather_forecast`) reused until `Expires` (30 min without it), `If-Modified-Since` with the
  stored `Last-Modified` (304 keeps the cache), 203 logged as deprecated but used, 429 stops all
  requests for the rest of the run, 5xx/network errors fall back to the stale cache. Compact has no
  precipitation probability: rain is shown as mm; probability is used when present (`complete`).
- **Schedule:** Cron Trigger `0 */6 * * *` in `wrangler.jsonc`. adapter-cloudflare 8 only emits a
  `fetch` handler and SvelteKit has no hook for other Worker handlers, so `npm run build` runs
  `scripts/wrap-worker.mjs` after `vite build`: it renames the generated
  `.svelte-kit/cloudflare/_worker.js` to `_sveltekit.js` (added to `.assetsignore`) and writes a
  new `_worker.js` that re-exports `fetch` and adds `scheduled`. `scheduled` sends
  `POST /api/cron/weather` through the SvelteKit fetch handler in the same isolate, so the job runs
  with the normal app code and bindings. It is authorised by a random one-time token put into
  `globalThis.__pacecardCronTokens` and sent as `x-pacecard-cron` (`src/lib/server/cron.ts`);
  outside requests cannot know a live token and get 404 (no shared secret to manage). The request
  is same-origin JSON so SvelteKit's CSRF check passes. Deploy must use `npm run build` (CI does);
  a bare `vite build` deploys without the cron handler. Local test: `npm run build`, then
  `npx wrangler dev .svelte-kit/cloudflare/_worker.js --test-scheduled` and
  `GET /__scheduled?cron=0+*/6+*+*+*`.
- **Job** (`src/lib/server/weather/job.ts`): active races whose local start
  (`zonedTimeToUtc(date, start_time, race.timezone)`, DST-aware) is 0–10 days ahead; forecast for
  the bike course start; race window from the latest plan's leg splits; per leg mean temperature
  (10-min samples, linear interpolation), bike wind as mean speed + vector-mean direction, rain
  over the window (`window.ts`). Null until MET covers the whole race (~9.5 days). Each run writes
  a `weather_check` row.
  - 7–10 days out: "early outlook" card only.
  - ≤ 7 days: engine conditions `{ tempC: bike, windMS, windFromDeg, runTempC: run }`. When they
    moved (≥ 1 °C, ≥ 1 m/s, ≥ 30° in wind) a new plan version is stored with the conditions in
    `inputs_json.setup.conditions` and the race weather in `weather_json`. With access the
    version holds the full plan (served as is by `getFullPlan`), without it the free prediction.
    Later versions (aid-station/start-time edits, engine bumps) copy inputs, so the forecast
    stays applied; `getFullPlan` rebuilds a full plan from those inputs when the latest version is
    a free prediction (the aid-station invalidation scheme).
  - Delta shown: finish (all), fluid and carbs per hour (paid) vs. the same plan without forecast.
- **Engine 1.1.0** (weather enters only via `RaceSetup.conditions`): optional
  `Conditions.runTempC` (run heat penalty; defaults to `tempC`), and fluid grows with heat (sweat
  +3%/°C above 20 °C on the hotter leg) but never above the entered sweat rate or 800 ml/h.
  Outputs at default conditions are unchanged.
- **Emails** (`weather/email.ts`, Resend or dev outbox `kind=weather`): first forecast once ≤ 7
  days out; then "plan changed" when, against the plan version of the last weather email, the
  finish moved ≥ 3 min or (paid) fluid ≥ 100 ml/h. Claimed in `weather_email` before sending
  (unique race + UTC day, slot freed if the send fails). Free emails carry the finish delta only.
  Signed unsubscribe link (`/unsubscribe`, HMAC of the user id with BETTER_AUTH_SECRET, POST to
  confirm) plus `List-Unsubscribe`; toggle on `/account` (`user.weather_emails`).
- **UI:** `WeatherCard.svelte` on the race page (under the prediction) and the plan page (the
  former weather slot; desktop above the table). Paid: "Updated for forecast: 24 °C, 15 km/h from
  SW" + finish/fluid/carbs delta; free: forecast + finish delta + Race Pass line.
- **Testing:** `POST /api/dev/weather { raceId, fixture: 'hot-windy' | 'mild' }` (dev gate, owner)
  runs the job for one race with a synthetic MET response (`weather/fixtures.ts`); unit tests
  inject `fetch` (no network anywhere in tests).

## M7 · Post-race review + calibration (done)

- **Route** `/races/[id]/review` (Review tab in `PlanTabs`, "Post-race review" on the race page).
  Order of checks everywhere: owner (404) → `hasRaceAccess` (403, free users see the locked page)
  → race day reached in the race timezone (409; the page explains "unlocks after the race", and
  races without a date stay closed).
- **Import on the device:** `src/lib/review/fit-decode.ts` wraps `@garmin/fitsdk` and is loaded
  with `import()` only when a file is picked (lazy chunk ≈ 436 KB / 64 KB gzip, not in the
  Worker). `fit-summary.ts` (pure) finds swim/T1/bike/T2/run from sessions (falls back to laps;
  `transition` sessions or the gap between separate files give T1/T2, back-to-back sessions
  without markers leave them unknown), builds 1 Hz streams (distance interpolated, power 0 across
  gaps > 10 s) and maps them onto the plan by distance along the leg, scaled to the planned length
  (GPS error spread evenly): per bike section avg W, NP (30 s), speed, time; per run block pace;
  per-km paces; avg HR per leg. Several files (swim, bike, run) are merged. Manual splits work
  without a file.
- **Privacy:** only that summary (a few KB, `reviewSchema`, `.strict()`, 64 KB cap) is sent.
  "Keep the original file in my account" (off by default; up to 3 files, e.g. separate swim,
  bike and run, in race order; each ≤ 10 MB, header + `.FIT` signature + size check) stores them at
  `users/{id}/races/{raceId}/activity.fit` (slot 1, the key of the former single file),
  `activity-2.fit`, `activity-3.fit`, listed in `review_file` with the sport found on the device;
  removed with the review (or one by one), the race and the account (fixed keys, no lookup), base64
  in the data export (`activityFiles[raceId]` = list by slot). A replaced review drops them.
- **Engine 1.2.0** (`review.ts`): `reviewRace(plan, actual)` → plan vs actual per leg / section /
  block, climbs over cap (time-weighted), run fade km, a headline ("Bike: rode climbs 8% over cap,
  lost ~2 min on the run") and detail lines (swim, transitions, fade, fuel answers).
  `calibrate(course, setup, athlete, plan, actual)` → bounded suggestions, each moving
  `blend` = 50% towards the value that would have reproduced the race: swim pace (time ratio,
  max 5 s/100 m), run threshold (time ratio, max 3%, no slower step after climbs over the cap),
  effective CdA factor (bisection so the physics at the actual section powers gives the actual
  section times; needs power on ≥ 80% of the bike; max ±0.06 per race, bounds 0.75–1.35). New
  optional `AthleteInputs.cdaFactor` scales the position CdA (absent = unchanged outputs).
  Constants: `config.review`, `config.calibration`.
- **Engine 1.3.0 (follow-ups)**, three more optional, bounded `AthleteInputs` (absent or default =
  identical outputs; clamped in `factors.ts`) and matching `calibrate()` suggestions:
  - `carbsFactor` (0.75–1) scales the carb rate. Fuel self-report: stomach trouble after taking
    in all/most of the plan → −10% (bad) / −5% (mild) with a "train your gut" reason; a clean race
    with everything taken in moves a lowered factor +5% back; trouble with little taken in → note.
  - `fluidFactor` (0.8–1.25) scales the share of sweat replaced; fluid still never above the
    sweat rate or 800 ml/h. "Drank more" in a hot race (hottest leg ≥ 25 °C) → +10%, only when
    that raises the rate (otherwise a note to measure the sweat rate in the heat); "drank less" in
    mild weather walks a raised factor back.
  - `runHoldBack` (0–0.03): first run block slower by that fraction and longer by 10× it (0.03 →
    70.3 first block to km 6.5). A fade (per-km paces) after climbs over the cap, after a fast
    first block (≥ 2% faster than planned) or a strong fade (≥ 6% slower after the fade km) →
    +0.01; a milder fade → +0.005; no fade with an on-plan or faster last block → −0.005.
  - FTP estimate (`ftpW`, `from: null`): only when the plan had no FTP and the file has power on
    ≥ 80% of the bike (≥ 20 min): NP / assumed race IF (sprint 0.95, olympic 0.90, 70.3 0.80,
    full 0.72: the upper end, so it errs low), rounded to 5 W, bounds 100–450 W, reason "Estimate:
    … Confirm it with an FTP test". Unchecked by default on the page. Without power (HR + speed
    only) it is skipped with a note. The server never applies it over an FTP entered since.
- **Confirm:** "Use these numbers for your next race" → `POST /review/calibration { keys }`; the
  server recomputes and writes `athlete_profile` + `calibration` (idempotent per race, which counts
  once towards "learns from N races"). The page also updates the on-device profile; the athlete
  step prefills from the newer of device and account copy and carries `cdaFactor`, `carbsFactor`,
  `fluidFactor` and `runHoldBack` along ("Learned from your race reviews: …" note).
- **Post-race nudge email** (`src/lib/server/review-nudge.ts`): the day after race day in the race
  timezone, one email per race ("How did <race> go?", link to `/races/:id/review`) to users with a
  Race Pass for the race or a Season Pass, without a review, with `user.review_emails` on (toggle
  on `/account`; signed unsubscribe `/unsubscribe?…&k=review`, token HMAC of
  `review-emails:<user id>`; weather links unchanged). Runs in `POST /api/cron/weather` after the
  weather job with the rest of its subrequest budget (`subrequestsUsed`); claimed in
  `review_email` before sending, released when the send fails. Dev outbox `kind=review`; e2e via
  `POST /api/dev/review-nudge { raceId }`.
- **Tests:** `scripts/make-fit-fixtures.mjs` writes deterministic fixtures with the SDK Encoder
  (`tests/fixtures/fit/`: one multisport file, and the same race as swim/bike/run files);
  unit tests for extraction, mapping, calibration (`engine/learning.test.ts` for the follow-ups),
  API rules, kept files, migration 0004, nudge job; `tests/e2e/review.e2e.ts` (confirm flow
  applying fuel/run adjustments to the next race, three kept files, nudge email + unsubscribe).

## Languages: English + German (done)

English (base) and German everywhere: UI, emails, cheer page, .ics, PDF/PNG exports.

- **Messages:** Paraglide JS. Source catalogues `messages/en.json` and `messages/de.json`
  (`project.inlang/settings.json`), compiled by the Vite plugin (and `npm run i18n`) into
  tree-shakable functions in `src/lib/paraglide` (generated, git-ignored). Code imports `m` from
  `#lib/i18n/index.ts` only. Plurals are separate keys (`_one` / `_n`). German uses "du" and ß.
- **Which locale:** `resolveLocale()` in `src/lib/i18n/resolve.ts`, called once per request in
  `hooks.server.ts` (`locals.locale`, `<html lang>`):
  1. URL prefix for the public marketing pages: `/`, `/privacy`, `/terms` are English,
     `/de`, `/de/privacy`, `/de/terms` German (route `[[lang=locale]]`, matcher `src/params.js`).
     All six are prerendered with hreflang alternates (+ x-default) and listed in `/sitemap.xml`.
  2. Everything else has no prefix: `user.locale` (signed in, migration 0006) → cookie
     `pc_locale` → `Accept-Language` (q-values, region ignored) → English.
  The language switch (landing header/footer, legal pages) links to the other URL and sets the
  cookie; `/account` saves `user.locale` and the cookie. New accounts get the request locale.
- **Ambient locale:** messages and formatters read `currentLocale()`: on the server the request's
  `locals.locale`, in the browser the page data's `locale` (root layout; marketing pages and the
  cheer page override it). `withLocale(locale, fn)` (synchronous) renders for someone else.
- **Someone else's language:** emails use the recipient's `user.locale` (magic link: the stored
  one for an existing account, else the request's); weather and review-nudge emails the
  athlete's. The public cheer page and its .ics use the athlete's locale, not the viewer's.
- **Formatting:** `src/lib/format.ts` uses Intl per locale (`1.082`, `90,2 km`,
  `14. Juni 2027`); clock times and paces are the same everywhere. Prices: `€19` / `19 €`.
- **Engine (1.3.1):** the engine stays English-only and deterministic. Outputs keep their
  English strings and gain stable keys + params next to them (`labelKey`, `cueParts`,
  `whatKey`, `noteKey`, cheer `labelKey`/`noteKey`, review/calibration keys, `EngineError.key`).
  `src/lib/i18n/engine-text.ts` translates them at the UI edge; a missing or unknown key falls
  back to the stored English text, and old English section labels ("Climb 2") are recognised,
  so plans stored before 1.3.1 still render. Numbers are identical to 1.3.0.
- **Exports:** sticker sheet, plan PDF and lock screen are built in the reader's locale; the
  self-hosted Latin subsets of Inter and Archivo cover äöüß„“€°≤.
- **Checks:** `npm run i18n:check` (part of `npm run check` and the unit tests): every key in
  both locales, same placeholders, nothing empty, no unused or unknown keys.
- **Not translated:** user and GPX data (race names, aid-station labels), the dev test checkout.

## Open questions and risks

Open questions:

- Brand: Pacecard (mockups) vs RacePass (folder) — Race Pass is the paid tier. Domain availability?
- ~~Prices in EUR only, or CHF too?~~ Decided: EUR + CHF (CH/LI default to CHF, switch on /pass and landing).
- Does the free prediction show leg splits or only the finish time? (Paywall shows only finish.)
- Sprint/Olympic in MVP, or 70.3 and full only?
- Printed vinyl: partner, price, countries?
- ~~German as well as English at launch?~~ Decided: English + German (see Languages).

| Risk | Effect | Mitigation |
| --- | --- | --- |
| Prediction accuracy | Trust lost if off by 10+ min | Calibrate on 10–20 real races before launch; show range; per-athlete calibration |
| GPX without/noisy elevation | Wrong climbs and targets | Smoothing; warn; later DEM fill |
| Health/safety advice | Liability | Conservative defaults, "test in training", terms |
| Worker CPU limit on free plan (10 ms) | Plan computation fails | Parse in browser; send resampled profile; Workers Paid before launch |
| VAT duties without a merchant of record | Back taxes or penalties | Stripe Tax collects the right rate; register for EU non-Union OSS (and Swiss VAT over threshold) before launch |
| Weather API terms change | Race-week update breaks | Provider behind one interface; Open-Meteo paid fallback |
| Race brand trademarks | Legal letters | Disclaimer, no logos, user-typed race names |
