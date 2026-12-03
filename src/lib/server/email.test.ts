import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	EmailNotConfiguredError,
	clearOutbox,
	getOutbox,
	isOutboxEnabled,
	magicLinkContent,
	sendMagicLink
} from './email';

beforeEach(() => {
	clearOutbox();
	vi.restoreAllMocks();
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('dev outbox gate', () => {
	it('is closed in production unless ENABLE_DEV_OUTBOX=1', () => {
		expect(isOutboxEnabled(false, undefined)).toBe(false);
		expect(isOutboxEnabled(false, {})).toBe(false);
		expect(isOutboxEnabled(false, { ENABLE_DEV_OUTBOX: '0' })).toBe(false);
		expect(isOutboxEnabled(false, { ENABLE_DEV_OUTBOX: '1' })).toBe(true);
	});
	it('is open in dev', () => {
		expect(isOutboxEnabled(true, undefined)).toBe(true);
	});
});

describe('sendMagicLink', () => {
	it('without RESEND_API_KEY and the dev gate open stores the link in the outbox, no network', async () => {
		const fetchFn = vi.fn();
		await sendMagicLink('a@example.com', 'http://x/link', {}, { isDev: true, fetchFn });
		expect(fetchFn).not.toHaveBeenCalled();
		expect(getOutbox()).toMatchObject([
			{ to: 'a@example.com', url: 'http://x/link', kind: 'magic-link' }
		]);
	});

	it('ENABLE_DEV_OUTBOX=1 opens the outbox outside vite dev (e2e)', async () => {
		await sendMagicLink(
			'a@example.com',
			'http://x/link',
			{ ENABLE_DEV_OUTBOX: '1' },
			{
				isDev: false,
				fetchFn: vi.fn()
			}
		);
		expect(getOutbox()).toHaveLength(1);
	});

	it('without RESEND_API_KEY in production fails closed: throws, never logs the link or address', async () => {
		const fetchFn = vi.fn();
		await expect(
			sendMagicLink('a@example.com', 'http://x/link?token=secret', {}, { isDev: false, fetchFn })
		).rejects.toBeInstanceOf(EmailNotConfiguredError);
		expect(fetchFn).not.toHaveBeenCalled();
		expect(getOutbox()).toHaveLength(0);
		const logged = [console.log, console.warn, console.error]
			.flatMap((f) => vi.mocked(f).mock.calls)
			.map((c) => c.join(' '))
			.join(' | ');
		expect(logged).not.toContain('a@example.com');
		expect(logged).not.toContain('token=secret');
		expect(new EmailNotConfiguredError().message).not.toMatch(/@|http/);
	});

	it('with RESEND_API_KEY posts to Resend and does not store the link', async () => {
		const fetchFn = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
		await sendMagicLink(
			'a@example.com',
			'http://x/link?a=1&b=2',
			{ RESEND_API_KEY: 're_test', EMAIL_FROM: 'Pacecard <hi@example.com>' },
			{ isDev: false, fetchFn }
		);
		const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
		expect(url).toBe('https://api.resend.com/emails');
		expect((init.headers as Record<string, string>).authorization).toBe('Bearer re_test');
		const body = JSON.parse(init.body as string) as { from: string; to: string[]; text: string };
		expect(body.from).toBe('Pacecard <hi@example.com>');
		expect(body.to).toEqual(['a@example.com']);
		expect(body.text).toContain('http://x/link?a=1&b=2');
		expect(getOutbox()).toHaveLength(0);
	});

	it('throws when Resend rejects', async () => {
		const fetchFn = vi.fn().mockResolvedValue(new Response('no', { status: 422 }));
		await expect(
			sendMagicLink(
				'a@example.com',
				'u',
				{ RESEND_API_KEY: 'k' },
				{ fetchFn: fetchFn as unknown as typeof fetch }
			)
		).rejects.toThrow(/422/);
	});

	it('escapes the url in the html body', () => {
		expect(magicLinkContent('http://x/?a=1&b="2"').html).toContain('a=1&amp;b=&quot;2&quot;');
	});
});
