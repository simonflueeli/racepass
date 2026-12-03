/** Route-level checks with the Worker env and D1 replaced by test doubles. */
import Stripe from 'stripe';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isDevToolsEnabled } from './devtools';
import { isOutboxEnabled } from './email';
import { cryptoProvider } from './stripe';
import { createTestDb, seedRace, seedUser } from './testing/db';
import type { Db } from './db/index';

const h = vi.hoisted(() => {
	const state: { env: Record<string, string>; db: unknown } = { env: {}, db: null };
	return state;
});
vi.mock('$app/env', () => ({ dev: false }));
vi.mock('#lib/server/bindings.ts', () => ({ getEnv: () => h.env }));
vi.mock('#lib/server/db/index.ts', () => ({ getDb: () => h.db }));

const { POST: checkout } = await import('../../routes/api/checkout/+server');
const { POST: webhook } = await import('../../routes/api/webhooks/stripe/+server');
const devCheckout = await import('../../routes/dev/checkout/+page.server');

const user = { id: 'u1', email: 'u1@example.com', name: 'U', isAdmin: false };

function ev(request: Request, signedIn = true) {
	return {
		request,
		url: new URL(request.url),
		locals: { user: signedIn ? user : null, session: null },
		params: {}
	} as never;
}

async function status(p: unknown): Promise<number> {
	try {
		const r = await (p as Promise<Response>);
		return r.status;
	} catch (e) {
		return (e as { status: number }).status;
	}
}

const post = (body: unknown) =>
	new Request('http://localhost/api/checkout', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});

beforeEach(async () => {
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	const db: Db = createTestDb();
	await seedUser(db, 'u1');
	await seedRace(db, 'u1', 'r1');
	h.db = db;
	h.env = {};
});

describe('dev tools gate', () => {
	it('is closed in production unless ENABLE_DEV_OUTBOX=1, open in dev', () => {
		expect(isDevToolsEnabled(false, undefined)).toBe(false);
		expect(isDevToolsEnabled(false, { ENABLE_DEV_OUTBOX: '0' })).toBe(false);
		expect(isDevToolsEnabled(false, { ENABLE_DEV_OUTBOX: '1' })).toBe(true);
		expect(isDevToolsEnabled(true, {})).toBe(true);
		expect(isOutboxEnabled).toBe(isDevToolsEnabled);
	});
});

describe('POST /api/checkout', () => {
	it('401 when signed out', async () => {
		expect(
			await status(
				checkout(ev(post({ kind: 'race_pass', raceId: 'r1', withdrawalWaiver: true }), false))
			)
		).toBe(401);
	});

	it('503 "Payments are not configured" with no key and the gate closed', async () => {
		h.env = { STRIPE_SECRET_KEY: '', ENABLE_DEV_OUTBOX: '' };
		const err = await (
			checkout(
				ev(post({ kind: 'race_pass', raceId: 'r1', withdrawalWaiver: true }))
			) as Promise<Response>
		)
			.then(() => null)
			.catch((e: { status: number; body: { message: string } }) => e);
		expect(err?.status).toBe(503);
		expect(err?.body.message).toBe('Payments are not configured');
	});

	it('returns the dev checkout URL when the gate is open and there is no key', async () => {
		h.env = { ENABLE_DEV_OUTBOX: '1' };
		const res = await checkout(
			ev(post({ kind: 'race_pass', raceId: 'r1', withdrawalWaiver: true }))
		);
		expect(await res.json()).toEqual({
			url: '/dev/checkout?kind=race_pass&currency=eur&race=r1',
			currency: 'eur',
			fellBack: false
		});
	});

	it('passes a validated currency through; rejects unknown ones', async () => {
		h.env = { ENABLE_DEV_OUTBOX: '1' };
		const res = await checkout(
			ev(post({ kind: 'race_pass', raceId: 'r1', currency: 'chf', withdrawalWaiver: true }))
		);
		expect(await res.json()).toMatchObject({ currency: 'chf' });
		expect(
			await status(
				checkout(
					ev(post({ kind: 'race_pass', raceId: 'r1', currency: 'usd', withdrawalWaiver: true }))
				)
			)
		).toBe(400);
	});

	it('400 without the withdrawal waiver consent', async () => {
		h.env = { ENABLE_DEV_OUTBOX: '1' };
		expect(await status(checkout(ev(post({ kind: 'race_pass', raceId: 'r1' }))))).toBe(400);
		expect(
			await status(checkout(ev(post({ kind: 'race_pass', raceId: 'r1', withdrawalWaiver: false }))))
		).toBe(400);
	});

	it('400 for an unknown kind', async () => {
		h.env = { ENABLE_DEV_OUTBOX: '1' };
		expect(await status(checkout(ev(post({ kind: 'free' }))))).toBe(400);
	});
});

describe('/dev/checkout', () => {
	const url = 'http://localhost/dev/checkout?kind=race_pass&race=r1';

	it('404 when the gate is closed, or when a Stripe key exists', async () => {
		h.env = {};
		expect(await status(devCheckout.load(ev(new Request(url))))).toBe(404);
		expect(await status(devCheckout.actions.pay(ev(new Request(url, { method: 'POST' }))))).toBe(
			404
		);
		h.env = { ENABLE_DEV_OUTBOX: '1', STRIPE_SECRET_KEY: 'sk_test_x' };
		expect(await status(devCheckout.actions.pay(ev(new Request(url, { method: 'POST' }))))).toBe(
			404
		);
	});

	it('grants via fulfilment and redirects to the success page when open', async () => {
		h.env = { ENABLE_DEV_OUTBOX: '1' };
		const e = await (
			devCheckout.actions.pay(ev(new Request(url, { method: 'POST' }))) as Promise<unknown>
		)
			.then(() => null)
			.catch((x: { status: number; location: string }) => x);
		expect(e?.status).toBe(303);
		expect(e?.location).toMatch(/^\/pass\/success\?session_id=dev_cs_[0-9a-f]+$/);
	});
});

describe('POST /api/webhooks/stripe', () => {
	it('verifies the signature over the raw body', async () => {
		h.env = { STRIPE_WEBHOOK_SECRET: 'whsec_route' };
		const payload = JSON.stringify({
			id: 'evt_1',
			object: 'event',
			type: 'checkout.session.completed',
			data: {
				object: {
					id: 'cs_test_r',
					payment_status: 'paid',
					metadata: { userId: 'u1', kind: 'race_pass', raceId: 'r1' }
				}
			}
		});
		const header = await Stripe.webhooks.generateTestHeaderStringAsync({
			payload,
			secret: 'whsec_route',
			cryptoProvider
		});
		const req = (sig: string, body = payload) =>
			new Request('http://localhost/api/webhooks/stripe', {
				method: 'POST',
				headers: { 'stripe-signature': sig },
				body
			});
		expect(await status(webhook(ev(req(header), false)))).toBe(200);
		expect(await status(webhook(ev(req(header, payload.replace('r1', 'r2')), false)))).toBe(400);
		expect(await status(webhook(ev(req('t=1,v1=deadbeef'), false)))).toBe(400);
	});
});
