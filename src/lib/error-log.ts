/**
 * Structured error logging shared by `hooks.server.ts` and `hooks.client.ts`. One JSON line per
 * error, readable in Workers Logs / `wrangler tail`; the same short id is shown to the user
 * (+error.svelte) so a support request can be matched to the log line.
 *
 * No PII: only the route id (the pattern, never the URL), status, an error id, the error name and a
 * scrubbed message and stack. Emails, tokens, query strings and long opaque strings are redacted.
 * To forward to Sentry (or similar) later, call its capture function inside `handleError` in the two
 * hooks files, next to `logError` (see docs/architecture.md, "Error logging").
 */

export interface ErrorLogInput {
	scope: 'server' | 'client';
	errorId: string;
	routeId: string | null;
	status: number;
	error: unknown;
}

/** Short random id, 10 hex characters. */
export function newErrorId(): string {
	const b = new Uint8Array(5);
	crypto.getRandomValues(b);
	return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** Removes emails, URL query strings and token-like strings from free text. */
export function scrub(text: string, max = 300): string {
	return text
		.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
		.replace(/\?[^\s'")]*/g, '?[query]')
		.replace(/\b(?:cs|sk|pk|whsec|rk)_[A-Za-z0-9_]{6,}/g, '[key]')
		.replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[token]')
		.slice(0, max);
}

export function errorRecord(i: ErrorLogInput): Record<string, unknown> {
	const e = i.error;
	const name = e instanceof Error ? e.name : typeof e;
	const message = scrub(e instanceof Error ? e.message : String(e));
	const stack =
		e instanceof Error && e.stack
			? scrub(e.stack.split('\n').slice(1, 6).join(' | '), 600)
			: undefined;
	return {
		level: 'error',
		event: 'unhandled_error',
		scope: i.scope,
		errorId: i.errorId,
		routeId: i.routeId,
		status: i.status,
		name,
		message,
		stack
	};
}

/**
 * One structured server log line for an expected failure (no PII: callers pass ids/counters only,
 * the error contributes its name and a scrubbed message).
 */
export function logEvent(
	level: 'warn' | 'error',
	event: string,
	fields: Record<string, string | number | boolean | null> = {},
	error?: unknown
): void {
	const rec: Record<string, unknown> = { level, event, ...fields };
	if (error !== undefined) {
		rec.name = error instanceof Error ? error.name : typeof error;
		rec.message = scrub(
			error instanceof Error ? error.message : (JSON.stringify(error) ?? typeof error)
		);
	}
	console[level](JSON.stringify(rec));
}

/** Writes the record to the console and returns the error id. */
export function logError(input: Omit<ErrorLogInput, 'errorId'> & { errorId?: string }): string {
	const errorId = input.errorId ?? newErrorId();
	console.error(JSON.stringify(errorRecord({ ...input, errorId })));
	return errorId;
}

/**
 * Shared body of both `handleError` hooks. Every error gets an id for the error page; only
 * unexpected ones and 5xx are written to the log (404s and other expected 4xx are not errors).
 */
export function handleCaught(
	scope: 'server' | 'client',
	routeId: string | null,
	caught: { kind: string; error: unknown }
): { errorId: string } {
	const e = caught.error as { status?: unknown } | null;
	const status = caught.kind === 'unknown' ? 500 : typeof e?.status === 'number' ? e.status : 500;
	const errorId =
		status >= 500 ? logError({ scope, routeId, status, error: caught.error }) : newErrorId();
	return { errorId };
}
