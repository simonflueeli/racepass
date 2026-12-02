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
