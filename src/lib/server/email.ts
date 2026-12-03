/** Transactional email. Resend over HTTP when configured; otherwise a console + dev outbox fallback. */
import { isDevToolsEnabled } from './devtools';

export interface OutboxItem {
	to: string;
	/** The magic link, or the main link of other emails (e.g. the race page). */
	url: string;
	at: number;
	kind: 'magic-link' | 'weather';
	subject: string;
	text: string;
}

export interface EmailMessage {
	to: string;
	subject: string;
	text: string;
	html: string;
	/** Extra headers, e.g. List-Unsubscribe. */
	headers?: Record<string, string>;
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
export const isOutboxEnabled = isDevToolsEnabled;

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

/**
 * Sends one email through Resend when RESEND_API_KEY is set. Without it the message goes to the
 * console and the dev outbox (`outbox` says how to file it), so local development and e2e work.
 */
export async function sendEmail(
	msg: EmailMessage,
	env: Pick<Env, 'RESEND_API_KEY' | 'EMAIL_FROM'> | undefined,
	outbox: Pick<OutboxItem, 'kind' | 'url'>,
	fetchFn: typeof fetch = fetch
): Promise<void> {
	if (env?.RESEND_API_KEY) {
		const res = await fetchFn('https://api.resend.com/emails', {
			method: 'POST',
			headers: {
				authorization: `Bearer ${env.RESEND_API_KEY}`,
				'content-type': 'application/json'
			},
			body: JSON.stringify({
				from: env.EMAIL_FROM || 'Pacecard <login@pacecard.app>',
				to: [msg.to],
				subject: msg.subject,
				text: msg.text,
				html: msg.html,
				...(msg.headers ? { headers: msg.headers } : {})
			})
		});
		if (!res.ok) throw new Error(`Email provider rejected the message (${res.status})`);
		return;
	}
	// No credentials: keep local development and tests working.
	console.log(`[email] RESEND_API_KEY not set. ${outbox.kind} email for ${msg.to}: ${outbox.url}`);
	pushOutbox({ to: msg.to, at: Date.now(), subject: msg.subject, text: msg.text, ...outbox });
}

function pushOutbox(item: OutboxItem) {
	outbox.push(item);
	if (outbox.length > MAX_OUTBOX) outbox.shift();
}

export async function sendMagicLink(
	to: string,
	url: string,
	env: Pick<Env, 'RESEND_API_KEY' | 'EMAIL_FROM'> | undefined,
	fetchFn: typeof fetch = fetch
): Promise<void> {
	if (!env?.RESEND_API_KEY) {
		console.log(`[email] RESEND_API_KEY not set. Magic link for ${to}: ${url}`);
		pushOutbox({ to, url, at: Date.now(), kind: 'magic-link', subject: '', text: '' });
		return;
	}
	await sendEmail({ to, ...magicLinkContent(url) }, env, { kind: 'magic-link', url }, fetchFn);
}
