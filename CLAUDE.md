# RacePass (product name in mockups: Pacecard)

Race-plan web app for triathletes: GPX course + training numbers → predicted finish, bike power per
section, run pacing, fuel timeline, stickers/lock-screen exports, public cheer link, post-race review.

**Read first:** `docs/architecture.md` (features, accounts decision, stack, data model, API, milestones).
Collaborative copy: https://claude.ai/artifact/LkvUc52ba5mJhVa3SfkS2z
**UI reference:** `design/mockups/*.dc.html` — static HTML mockups (open in a browser; ignore the
`support.js` / `<x-dc>` wrapper). `canvas.json` lists screen titles. Match their layout, copy and tokens.

## Status

Planning done, no code yet. Next: milestone M0 (scaffold) then M1 (engine). See "First tasks" in the doc.

## Stack (decided)

- SvelteKit + TypeScript on Cloudflare Workers (`@sveltejs/adapter-cloudflare`), single Worker
- Cloudflare D1 via Drizzle ORM; R2 for files; Cron Triggers for race-week weather
- Better Auth (magic link + Google), Resend for email
- Stripe Checkout + Stripe Tax for Race Pass €19 / Season Pass €49 (we handle VAT filing ourselves)
- Tailwind CSS v4; MapLibre + OpenFreeMap; @garmin/fitsdk; pdf-lib + svg2pdf.js
- Vitest + Playwright; GitHub Actions → Wrangler

## Conventions

- `src/lib/engine/` is pure TypeScript: no Svelte, no DOM except the GPX parser's XML input, no
  Cloudflare imports. It must run identically in the browser and the Worker. Deterministic; bump
  `ENGINE_VERSION` when outputs change.
- All engine tuning constants live in `src/lib/engine/config.ts`.
- Units inside the engine are SI (m, s, W, kg, m/s); format only at the UI edge.
- Every engine change needs fixture tests; the mockup example (FTP 280, swim 1:50/100 m, run
  threshold 4:25/km, 70.3) must keep predicting ≈ 4:56:00.
- Full (paid) plans are computed and returned only server-side after an entitlement check.
  Entitlements are written only by the verified Stripe webhook.
- Anonymous drafts live in IndexedDB until the user signs in.
- Privacy: raw .FIT files stay on the device unless the user opts in; cheer link shows planned
  times + first name only.
- Design tokens: ground #F3F3EF, ink #0E1116, accent #FF5A1F, swim #2F6BFF, muted text #5C6170,
  borders #E4E4DE; fonts Inter (text) and Archivo at 72% stretch (numbers, headings).
