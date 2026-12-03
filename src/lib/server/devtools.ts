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

/**
 * Production config that auth cannot run without (names only, never values). With the dev gate
 * open (vite dev, e2e) BETTER_AUTH_URL may be derived from the request.
 */
export function missingAuthConfig(
	env: Pick<Env, 'BETTER_AUTH_SECRET' | 'BETTER_AUTH_URL' | 'ENABLE_DEV_OUTBOX'> | undefined,
	isDev: boolean
): string[] {
	if (isDevToolsEnabled(isDev, env)) return [];
	const missing: string[] = [];
	if (!env?.BETTER_AUTH_SECRET) missing.push('BETTER_AUTH_SECRET');
	if (!env?.BETTER_AUTH_URL) missing.push('BETTER_AUTH_URL');
	return missing;
}
