/**
 * Internal cron requests. The Worker's `scheduled` handler (scripts/wrap-worker.mjs) cannot call
 * SvelteKit code directly, so it sends a request through the SvelteKit fetch handler in the same
 * isolate. It first puts a random one-time token into `globalThis.__pacecardCronTokens` and sends
 * it as `x-pacecard-cron`; only a request carrying a live token is accepted. Nobody outside the
 * isolate can read that set, so no shared secret is needed.
 */
export const CRON_HEADER = 'x-pacecard-cron';
/** Set by the scheduled handler when BETTER_AUTH_URL is missing: the origin is a placeholder. */
export const CRON_NO_ORIGIN_HEADER = 'x-pacecard-no-origin';
const KEY = '__pacecardCronTokens';

export function isCronRequest(request: Request): boolean {
	const token = request.headers.get(CRON_HEADER);
	const live = (globalThis as Record<string, unknown>)[KEY];
	return Boolean(token) && live instanceof Set && live.has(token);
}
