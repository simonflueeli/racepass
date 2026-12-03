/**
 * Transactional email via Resend. Without RESEND_API_KEY it fails closed: only with the dev gate
 * open (vite dev, e2e) do messages go to the dev outbox instead. Never log addresses or links.
 */
import { dev } from '$app/env';
import { isDevToolsEnabled } from './devtools';
import { currentLocale, m, withLocale, type Locale } from '#lib/i18n/index.ts';

export interface OutboxItem {
	to: string;
	/** The magic link, or the main link of other emails (e.g. the race page). */
	url: string;
	at: number;
	kind: 'magic-link' | 'weather' | 'review';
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

/** HTML-escapes text for the email bodies. */
export const escapeHtml = (s: string) =>
	s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The sign-in email in `locale` (the recipient's stored language, else the request's). */
export function magicLinkContent(
	url: string,
	locale: Locale = currentLocale()
): { subject: string; text: string; html: string } {
	const safe = url.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
	return withLocale(locale, () => ({
		subject: m.email_magic_subject(),
		text: [
			m.email_hi(),
			'',
			m.email_magic_text(),
			'',
			url,
			'',
			m.email_magic_ignore(),
			'',
			'Pacecard'
		].join('\n'),
		html: `<p>${escapeHtml(m.email_hi())}</p><p>${escapeHtml(m.email_magic_html())}</p><p><a href="${safe}" style="display:inline-block;background:#FF5A1F;color:#0E1116;font-weight:700;padding:14px 22px;border-radius:12px;text-decoration:none">${escapeHtml(m.email_magic_button())}</a></p><p style="color:#5C6170">${escapeHtml(m.email_magic_ignore())}</p>`
	}));
}

type MailEnv = Pick<Env, 'RESEND_API_KEY' | 'EMAIL_FROM' | 'ENABLE_DEV_OUTBOX'>;

export interface SendOptions {
	/** `vite dev` (defaults to `$app/env`). Opens the dev outbox together with ENABLE_DEV_OUTBOX. */
	isDev?: boolean;
	fetchFn?: typeof fetch;
}

/** Thrown when no mail provider is configured outside development. The message holds no PII. */
export class EmailNotConfiguredError extends Error {
	constructor() {
		super('Email is not configured (RESEND_API_KEY not set)');
		this.name = 'EmailNotConfiguredError';
	}
}

/**
 * Sends one email through Resend when RESEND_API_KEY is set. Without it: with the dev gate open
 * the message goes to the dev outbox (`outbox` says how to file it), otherwise it throws.
 */
export async function sendEmail(
	msg: EmailMessage,
	env: MailEnv | undefined,
	outbox: Pick<OutboxItem, 'kind' | 'url'>,
	{ isDev = dev, fetchFn = fetch }: SendOptions = {}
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
	if (!isDevToolsEnabled(isDev, env)) throw new EmailNotConfiguredError();
	// Dev/e2e only: the dev outbox (and console) stand in for the provider.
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
	env: MailEnv | undefined,
	opts: SendOptions = {},
	locale: Locale = currentLocale()
): Promise<void> {
	await sendEmail({ to, ...magicLinkContent(url, locale) }, env, { kind: 'magic-link', url }, opts);
}
