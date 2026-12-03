/**
 * Signed unsubscribe links for weather and post-race emails:
 * /unsubscribe?u=<user id>&t=<HMAC>[&k=review]. The token is HMAC-SHA256(secret,
 * "<kind>-emails:<user id>") so a link works without signing in, cannot be forged for another user
 * and only turns off its own kind. Weather links carry no `k` (the format of links already sent).
 * The page asks for a click (POST) so mail scanners that open links do not unsubscribe anyone.
 */
const enc = new TextEncoder();

export type EmailKind = 'weather' | 'review';

export const EMAIL_KINDS: readonly EmailKind[] = ['weather', 'review'];

/** `k` query value → kind (missing = weather); null for anything else. */
export function emailKindOf(k: string | null): EmailKind | null {
	if (k === null || k === '' || k === 'weather') return 'weather';
	return k === 'review' ? 'review' : null;
}

function b64url(buf: ArrayBuffer): string {
	let s = '';
	for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
	return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function unsubscribeToken(
	secret: string,
	userId: string,
	kind: EmailKind = 'weather'
): Promise<string> {
	const key = await crypto.subtle.importKey(
		'raw',
		enc.encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(`${kind}-emails:${userId}`)));
}

/** Constant-time comparison of the expected and given token. */
export async function verifyUnsubscribeToken(
	secret: string,
	userId: string,
	token: string,
	kind: EmailKind = 'weather'
): Promise<boolean> {
	if (!userId || !token) return false;
	const expected = await unsubscribeToken(secret, userId, kind);
	if (expected.length !== token.length) return false;
	let diff = 0;
	for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
	return diff === 0;
}

export async function unsubscribeUrl(
	origin: string,
	secret: string,
	userId: string,
	kind: EmailKind = 'weather'
) {
	const t = await unsubscribeToken(secret, userId, kind);
	const k = kind === 'weather' ? '' : `&k=${kind}`;
	return `${origin}/unsubscribe?u=${encodeURIComponent(userId)}&t=${t}${k}`;
}
