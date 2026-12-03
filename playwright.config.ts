import { defineConfig } from '@playwright/test';

// e2e runs the built Worker under `wrangler dev` with a throwaway local D1/R2 state.
// ENABLE_DEV_OUTBOX=1 (set here only, never in production) lets tests read magic links from
// /api/dev/outbox; the mail/Google credentials are blanked so a developer's .dev.vars cannot
// make tests send real email. The Stripe key is blanked too, so checkout uses the dev test
// checkout (/dev/checkout) and never reaches Stripe.
// Set PW_PORT to run e2e on another port (parallel worktrees); default 4173.
const PORT = Number(process.env.PW_PORT ?? 4173);
const STATE = '.wrangler/e2e-state';
const vars = [
	'ENABLE_DEV_OUTBOX:1',
	'BETTER_AUTH_SECRET:e2e-only-secret-0123456789abcdef0123456789',
	'RESEND_API_KEY:',
	'GOOGLE_CLIENT_ID:',
	'GOOGLE_CLIENT_SECRET:',
	'STRIPE_SECRET_KEY:',
	'STRIPE_WEBHOOK_SECRET:'
]
	.map((v) => `--var ${v}`)
	.join(' ');

export default defineConfig({
	webServer: {
		command: [
			`node -e "require('fs').rmSync('${STATE}',{recursive:true,force:true})"`,
			`npx wrangler d1 migrations apply racepass --local --persist-to ${STATE}`,
			'npm run build',
			`npx wrangler dev .svelte-kit/cloudflare/_worker.js --port ${PORT} --persist-to ${STATE} ${vars}`
		].join(' && '),
		port: PORT,
		timeout: 180_000
	},
	// `wrangler dev` fills request.cf.country from the developer's real location (a Swiss machine
	// would get CHF prices), so every test pretends to be in Germany unless it says otherwise.
	use: { baseURL: `http://localhost:${PORT}`, extraHTTPHeaders: { 'x-dev-country': 'DE' } },
	testDir: 'tests/e2e',
	testMatch: '**/*.e2e.{ts,js}'
});
