/**
 * Signed unsubscribe links for weather emails: /unsubscribe?u=<user id>&t=<HMAC>. The token is
 * HMAC-SHA256(secret, "weather-emails:<user id>") so a link works without signing in and cannot
 * be forged for another user. The page asks for a click (POST) so mail scanners that open links
 * do not unsubscribe anyone.
 */
const enc = new TextEncoder();

function b64url(buf: ArrayBuffer): string {
	let s = '';
	for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
	return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function unsubscribeToken(secret: string, userId: string): Promise<string> {
	const key = await crypto.subtle.importKey(
		'raw',
		enc.encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(`weather-emails:${userId}`)));
}

/** Constant-time comparison of the expected and given token. */
export async function verifyUnsubscribeToken(
	secret: string,
	userId: string,
	token: string
): Promise<boolean> {
	if (!userId || !token) return false;
	const expected = await unsubscribeToken(secret, userId);
	if (expected.length !== token.length) return false;
	let diff = 0;
	for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
	return diff === 0;
}

export async function unsubscribeUrl(origin: string, secret: string, userId: string) {
	const t = await unsubscribeToken(secret, userId);
	return `${origin}/unsubscribe?u=${encodeURIComponent(userId)}&t=${t}`;
}
