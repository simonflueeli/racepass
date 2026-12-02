/** Transactional email. Resend over HTTP when configured; otherwise a console + dev outbox fallback. */

export interface OutboxItem {
	to: string;
	url: string;
	at: number;
}

const MAX_OUTBOX = 50;
const outbox: OutboxItem[] = [];

export function getOutbox(): readonly OutboxItem[] {
	return outbox;
}

export function clearOutbox(): void {
	outbox.length = 0;
}

/** The outbox is readable only in dev (`vite dev`) or when ENABLE_DEV_OUTBOX=1 (e2e, .dev.vars). */
export function isOutboxEnabled(
	isDev: boolean,
	env: Pick<Env, 'ENABLE_DEV_OUTBOX'> | undefined
): boolean {
	return isDev || String(env?.ENABLE_DEV_OUTBOX) === '1';
}

export function magicLinkContent(url: string): { subject: string; text: string; html: string } {
	const safe = url.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
	return {
		subject: 'Your Pacecard sign-in link',
		text: [
			'Hi,',
			'',
			'Tap the link below to sign in to Pacecard. It works once and expires in 15 minutes.',
			'',
			url,
			'',
			"If you didn't ask for this, you can ignore this email. Nobody gets in without the link.",
			'',
			'Pacecard'
		].join('\n'),
		html: `<p>Hi,</p><p>Tap the button below to sign in to Pacecard. It works once and expires in 15 minutes.</p><p><a href="${safe}" style="display:inline-block;background:#FF5A1F;color:#0E1116;font-weight:700;padding:14px 22px;border-radius:12px;text-decoration:none">Sign in to Pacecard</a></p><p style="color:#5C6170">If you didn't ask for this, you can ignore this email. Nobody gets in without the link.</p>`
	};
}

export async function sendMagicLink(
	to: string,
	url: string,
	env: Pick<Env, 'RESEND_API_KEY' | 'EMAIL_FROM'> | undefined,
	fetchFn: typeof fetch = fetch
): Promise<void> {
	if (env?.RESEND_API_KEY) {
		const { subject, text, html } = magicLinkContent(url);
		const res = await fetchFn('https://api.resend.com/emails', {
			method: 'POST',
			headers: {
				authorization: `Bearer ${env.RESEND_API_KEY}`,
				'content-type': 'application/json'
			},
			body: JSON.stringify({
				from: env.EMAIL_FROM || 'Pacecard <login@pacecard.app>',
				to: [to],
				subject,
				text,
				html
			})
		});
		if (!res.ok) throw new Error(`Email provider rejected the message (${res.status})`);
		return;
	}
	// No credentials: keep local development and tests working.
	console.log(`[email] RESEND_API_KEY not set. Magic link for ${to}: ${url}`);
	outbox.push({ to, url, at: Date.now() });
	if (outbox.length > MAX_OUTBOX) outbox.shift();
}
