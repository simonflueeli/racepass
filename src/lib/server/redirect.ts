/** Validates a post-login `next` target: same-origin absolute paths only. */
export function safeNext(next: string | null | undefined, fallback = '/races'): string {
	if (!next) return fallback;
	// Must start with a single "/", no backslashes or control characters (browsers treat "/\" as "//").
	// eslint-disable-next-line no-control-regex
	if (!next.startsWith('/') || next.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(next)) {
		return fallback;
	}
	try {
		const u = new URL(next, 'http://internal.invalid');
		if (u.origin !== 'http://internal.invalid') return fallback;
		const out = u.pathname + u.search + u.hash;
		return out.startsWith('//') ? fallback : out;
	} catch {
		return fallback;
	}
}
