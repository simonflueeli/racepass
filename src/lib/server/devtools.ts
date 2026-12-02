/**
 * Gate for development-only tools: the dev email outbox and the test checkout without Stripe.
 * Open in `vite dev`, or when ENABLE_DEV_OUTBOX=1 (set in .dev.vars and by the Playwright web
 * server only). Never set ENABLE_DEV_OUTBOX in production.
 */
export function isDevToolsEnabled(
	isDev: boolean,
	env: Pick<Env, 'ENABLE_DEV_OUTBOX'> | undefined
): boolean {
	return isDev || String(env?.ENABLE_DEV_OUTBOX) === '1';
}
