import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearOutbox, getOutbox, sendEmail } from './email';
import {
	emailKindOf,
	unsubscribeToken,
	unsubscribeUrl,
	verifyUnsubscribeToken
} from './unsubscribe';

describe('unsubscribe links', () => {
	it('verify only for the right user and secret', async () => {
		const t = await unsubscribeToken('s1', 'user-a');
		expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(await verifyUnsubscribeToken('s1', 'user-a', t)).toBe(true);
		expect(await verifyUnsubscribeToken('s1', 'user-b', t)).toBe(false);
		expect(await verifyUnsubscribeToken('s2', 'user-a', t)).toBe(false);
		expect(await verifyUnsubscribeToken('s1', 'user-a', '')).toBe(false);
		expect(await verifyUnsubscribeToken('s1', '', t)).toBe(false);
	});

	it('builds the link on the site origin', async () => {
		const url = new URL(await unsubscribeUrl('https://pacecard.app', 's1', 'user-a'));
		expect(url.pathname).toBe('/unsubscribe');
		expect(url.searchParams.get('u')).toBe('user-a');
		// Weather links keep the format of links already sent (no kind parameter).
		expect(url.searchParams.has('k')).toBe(false);
	});

	it('kinds: each token turns off only its own kind of email', async () => {
		const review = new URL(await unsubscribeUrl('https://pacecard.app', 's1', 'user-a', 'review'));
		expect(review.searchParams.get('k')).toBe('review');
		const t = review.searchParams.get('t')!;
		expect(await verifyUnsubscribeToken('s1', 'user-a', t, 'review')).toBe(true);
		expect(await verifyUnsubscribeToken('s1', 'user-a', t, 'weather')).toBe(false);
		expect(
			await verifyUnsubscribeToken('s1', 'user-a', await unsubscribeToken('s1', 'user-a'))
		).toBe(true);
		expect(emailKindOf(null)).toBe('weather');
		expect(emailKindOf('review')).toBe('review');
		expect(emailKindOf('stripe')).toBeNull();
	});
});

describe('sendEmail (weather)', () => {
	beforeEach(() => {
		clearOutbox();
		vi.spyOn(console, 'log').mockImplementation(() => {});
	});

	it('without Resend goes to the dev outbox with its kind', async () => {
		const fetchFn = vi.fn();
		await sendEmail(
			{ to: 'a@example.com', subject: 'S', text: 'T', html: '<p>T</p>' },
			{},
			{ kind: 'weather', url: 'https://x/races/1' },
			{ isDev: true, fetchFn }
		);
		expect(fetchFn).not.toHaveBeenCalled();
		expect(getOutbox()).toMatchObject([
			{ to: 'a@example.com', kind: 'weather', subject: 'S', text: 'T', url: 'https://x/races/1' }
		]);
	});

	it('with Resend posts the headers (List-Unsubscribe) and skips the outbox', async () => {
		const fetchFn = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
		await sendEmail(
			{
				to: 'a@example.com',
				subject: 'S',
				text: 'T',
				html: 'H',
				headers: { 'List-Unsubscribe': '<https://x/u>' }
			},
			{ RESEND_API_KEY: 'k' },
			{ kind: 'weather', url: 'u' },
			{ isDev: false, fetchFn }
		);
		const body = JSON.parse((fetchFn.mock.calls[0] as [string, RequestInit])[1].body as string) as {
			headers: Record<string, string>;
		};
		expect(body.headers['List-Unsubscribe']).toBe('<https://x/u>');
		expect(getOutbox()).toHaveLength(0);
	});

	it('without Resend and with the dev gate closed throws and logs nothing', async () => {
		await expect(
			sendEmail(
				{ to: 'a@example.com', subject: 'S', text: 'T', html: 'H' },
				{ ENABLE_DEV_OUTBOX: '' },
				{ kind: 'weather', url: 'https://x/races/1' },
				{ isDev: false, fetchFn: vi.fn() }
			)
		).rejects.toThrow(/not configured/);
		expect(console.log).not.toHaveBeenCalled();
		expect(getOutbox()).toHaveLength(0);
	});
});
