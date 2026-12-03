import Stripe from 'stripe';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { entitlement } from './db/schema';
import { hasRaceAccess } from './entitlements';
import {
	SEASON_PASS_MS,
	checkoutStatus,
	createCheckout,
	devCheckoutSession,
	fulfillCheckoutSession,
	handleStripeWebhook,
	type CheckoutRequest
} from './payments';
import { cryptoProvider, type StripeApi } from './stripe';
import { createTestDb, seedRace, seedUser } from './testing/db';

const NOW = 1_800_000_000_000;
const WHSEC = 'whsec_test_secret';

beforeEach(() => {
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

async function setup() {
	const db = createTestDb();
	await seedUser(db, 'u1');
	await seedUser(db, 'u2');
	await seedRace(db, 'u1', 'r1');
	await seedRace(db, 'u2', 'r2');
	return db;
}

type Db = Awaited<ReturnType<typeof setup>>;

const paid = (id: string, metadata: Record<string, string>, payment_status = 'paid') => ({
	id,
	payment_status,
	client_reference_id: metadata.userId,
	metadata
});

const rows = (db: Db) => db.select().from(entitlement).all();

function fakeStripe() {
	const created: Stripe.Checkout.SessionCreateParams[] = [];
	const sessions = new Map<string, Record<string, unknown>>();
	const api: StripeApi = {
		checkout: {
			sessions: {
				create: (p) => {
					created.push(p);
					return Promise.resolve({ id: 'cs_test_new', url: 'https://checkout.stripe.com/c/pay/x' });
				},
				retrieve: (id) => {
					const s = sessions.get(id);
					return s
						? Promise.resolve(s as unknown as Stripe.Checkout.Session)
						: Promise.reject(new Error('No such checkout.session'));
				},
				list: (p) =>
					Promise.resolve({
						data: [...sessions.values()]
							.filter((s) => s.payment_intent === p.payment_intent)
							.map((s) => ({ id: s.id as string }))
					})
			}
		}
	};
	return { api, created, sessions };
}

describe('fulfillCheckoutSession', () => {
	it('does nothing until the session is paid', async () => {
		const db = await setup();
		const r = await fulfillCheckoutSession(
			db,
			paid('cs_1', { userId: 'u1', kind: 'race_pass', raceId: 'r1' }, 'unpaid'),
			NOW
		);
		expect(r.status).toBe('not_paid');
		expect(await rows(db)).toHaveLength(0);
	});

	it('is idempotent: the same session twice gives one row', async () => {
		const db = await setup();
		const s = paid('cs_1', { userId: 'u1', kind: 'race_pass', raceId: 'r1' });
		const a = await fulfillCheckoutSession(db, s, NOW);
		const b = await fulfillCheckoutSession(db, s, NOW + 1000);
		expect(a).toMatchObject({ status: 'fulfilled', created: true });
		expect(b).toMatchObject({ status: 'fulfilled', created: false });
		const all = await rows(db);
		expect(all).toHaveLength(1);
		expect(all[0]).toMatchObject({
			userId: 'u1',
			kind: 'race_pass',
			raceId: 'r1',
			status: 'active'
		});
		expect(await hasRaceAccess(db, 'u1', 'r1', NOW)).toBe(true);
	});

	it('records a Race Pass for a race the buyer does not own without the race', async () => {
		const db = await setup();
		const r = await fulfillCheckoutSession(
			db,
			paid('cs_1', { userId: 'u1', kind: 'race_pass', raceId: 'r2' }),
			NOW
		);
		expect(r).toMatchObject({ status: 'fulfilled', entitlement: { raceId: null } });
		expect(await hasRaceAccess(db, 'u1', 'r2', NOW)).toBe(false);
		expect(await hasRaceAccess(db, 'u2', 'r2', NOW)).toBe(false);
	});

	it('extends an active Season Pass from its end, otherwise from now', async () => {
		const db = await setup();
		const first = await fulfillCheckoutSession(
			db,
			paid('cs_1', { userId: 'u1', kind: 'season_pass', raceId: '' }),
			NOW
		);
		expect(first).toMatchObject({ entitlement: { validUntil: NOW + SEASON_PASS_MS } });
		const later = NOW + 100 * 86_400_000;
		const second = await fulfillCheckoutSession(
			db,
			paid('cs_2', { userId: 'u1', kind: 'season_pass', raceId: '' }),
			later
		);
		expect(second).toMatchObject({ entitlement: { validUntil: NOW + 2 * SEASON_PASS_MS } });
		// Expired season passes do not count.
		const muchLater = NOW + 3 * SEASON_PASS_MS;
		const third = await fulfillCheckoutSession(
			db,
			paid('cs_3', { userId: 'u1', kind: 'season_pass', raceId: '' }),
			muchLater
		);
		expect(third).toMatchObject({ entitlement: { validUntil: muchLater + SEASON_PASS_MS } });
	});

	it('rejects sessions without valid metadata or for deleted users', async () => {
		const db = await setup();
		expect(
			(await fulfillCheckoutSession(db, paid('cs_1', { userId: 'u1', kind: 'gold' }), NOW)).status
		).toBe('invalid');
		expect(
			(
				await fulfillCheckoutSession(
					db,
					paid('cs_2', { userId: 'ghost', kind: 'season_pass' }),
					NOW
				)
			).status
		).toBe('invalid');
		expect(await rows(db)).toHaveLength(0);
	});
});

async function signed(event: unknown, secret = WHSEC) {
	const payload = JSON.stringify(event);
	const header = await Stripe.webhooks.generateTestHeaderStringAsync({
		payload,
		secret,
		cryptoProvider
	});
	return new Request('http://x/api/webhooks/stripe', {
		method: 'POST',
		headers: { 'stripe-signature': header, 'content-type': 'application/json' },
		body: payload
	});
}

const event = (type: string, object: Record<string, unknown>) => ({
	id: `evt_${crypto.randomUUID()}`,
	object: 'event',
	type,
	data: { object }
});

describe('handleStripeWebhook', () => {
	const env = { STRIPE_WEBHOOK_SECRET: WHSEC, STRIPE_SECRET_KEY: 'sk_test_x' };
	const session = {
		id: 'cs_test_1',
		object: 'checkout.session',
		payment_status: 'paid',
		status: 'complete',
		payment_intent: 'pi_1',
		client_reference_id: 'u1',
		metadata: { userId: 'u1', kind: 'race_pass', raceId: 'r1' }
	};

	it('fulfils a correctly signed checkout.session.completed; repeats are harmless', async () => {
		const db = await setup();
		const { api } = fakeStripe();
		const e = event('checkout.session.completed', session);
		for (let i = 0; i < 2; i++) {
			const res = await handleStripeWebhook(await signed(e), { db, env, stripe: api });
			expect(res.status).toBe(200);
		}
		expect(await rows(db)).toHaveLength(1);
		expect(await hasRaceAccess(db, 'u1', 'r1')).toBe(true);
	});

	it('fulfils async_payment_succeeded and ignores async_payment_failed', async () => {
		const db = await setup();
		const failed = await handleStripeWebhook(
			await signed(
				event('checkout.session.async_payment_failed', { ...session, payment_status: 'unpaid' })
			),
			{ db, env, stripe: null }
		);
		expect(failed.status).toBe(200);
		expect(await rows(db)).toHaveLength(0);
		const ok = await handleStripeWebhook(
			await signed(event('checkout.session.async_payment_succeeded', session)),
			{ db, env, stripe: null }
		);
		expect(ok.status).toBe(200);
		expect(await rows(db)).toHaveLength(1);
	});

	it('answers 400 to a bad or missing signature and writes nothing', async () => {
		const db = await setup();
		const forged = await signed(event('checkout.session.completed', session), 'whsec_wrong');
		expect((await handleStripeWebhook(forged, { db, env, stripe: null })).status).toBe(400);
		const unsigned = new Request('http://x', {
			method: 'POST',
			body: JSON.stringify(event('checkout.session.completed', session))
		});
		expect((await handleStripeWebhook(unsigned, { db, env, stripe: null })).status).toBe(400);
		expect(await rows(db)).toHaveLength(0);
	});

	it('answers 200 to unhandled event types', async () => {
		const db = await setup();
		const res = await handleStripeWebhook(
			await signed(event('customer.created', { id: 'cus_1' })),
			{
				db,
				env,
				stripe: null
			}
		);
		expect(res.status).toBe(200);
	});

	it('answers 503 when the webhook secret is not configured', async () => {
		const db = await setup();
		const req = await signed(event('checkout.session.completed', session));
		expect((await handleStripeWebhook(req, { db, env: {}, stripe: null })).status).toBe(503);
	});

	it('charge.refunded marks the entitlement refunded (found via payment_intent)', async () => {
		const db = await setup();
		const { api, sessions } = fakeStripe();
		sessions.set(session.id, session);
		await handleStripeWebhook(await signed(event('checkout.session.completed', session)), {
			db,
			env,
			stripe: api
		});
		expect(await hasRaceAccess(db, 'u1', 'r1')).toBe(true);

		// A partial refund keeps access.
		const partial = event('charge.refunded', {
			id: 'ch_1',
			payment_intent: 'pi_1',
			refunded: false
		});
		expect(
			(await handleStripeWebhook(await signed(partial), { db, env, stripe: api })).status
		).toBe(200);
		expect(await hasRaceAccess(db, 'u1', 'r1')).toBe(true);

		const full = event('charge.refunded', { id: 'ch_1', payment_intent: 'pi_1', refunded: true });
		for (let i = 0; i < 2; i++) {
			expect((await handleStripeWebhook(await signed(full), { db, env, stripe: api })).status).toBe(
				200
			);
		}
		expect(await hasRaceAccess(db, 'u1', 'r1')).toBe(false);
		const [row] = await db
			.select()
			.from(entitlement)
			.where(eq(entitlement.stripeCheckoutSessionId, session.id));
		expect(row.status).toBe('refunded');
		// A late duplicate completed event does not re-activate it.
		await handleStripeWebhook(await signed(event('checkout.session.completed', session)), {
			db,
			env,
			stripe: api
		});
		expect(await hasRaceAccess(db, 'u1', 'r1')).toBe(false);
	});

	it('charge.dispute.created ends access; a won dispute reactivates, a lost one does not', async () => {
		const db = await setup();
		const { api, sessions } = fakeStripe();
		sessions.set(session.id, session);
		const send = async (e: unknown) => {
			const res = await handleStripeWebhook(await signed(e), { db, env, stripe: api });
			expect(res.status).toBe(200);
			return (await res.json<{ result: string }>()).result;
		};
		await send(
			event('checkout.session.completed', { ...session, amount_total: 1900, currency: 'eur' })
		);
		const [bought] = await rows(db);
		expect(bought).toMatchObject({ amountTotal: 1900, currency: 'eur' });

		const dispute = { id: 'dp_1', object: 'dispute', charge: 'ch_1', payment_intent: 'pi_1' };
		expect(
			await send(event('charge.dispute.created', { ...dispute, status: 'needs_response' }))
		).toBe('disputed');
		expect(await hasRaceAccess(db, 'u1', 'r1')).toBe(false);
		expect((await rows(db))[0].status).toBe('disputed');

		expect(await send(event('charge.dispute.closed', { ...dispute, status: 'lost' }))).toBe(
			'dispute_closed'
		);
		expect(await hasRaceAccess(db, 'u1', 'r1')).toBe(false);

		expect(await send(event('charge.dispute.closed', { ...dispute, status: 'won' }))).toBe(
			'dispute_won'
		);
		expect(await hasRaceAccess(db, 'u1', 'r1')).toBe(true);
	});

	it('a won dispute never reactivates a refunded entitlement', async () => {
		const db = await setup();
		const { api, sessions } = fakeStripe();
		sessions.set(session.id, session);
		const send = async (e: unknown) =>
			handleStripeWebhook(await signed(e), { db, env, stripe: api });
		await send(event('checkout.session.completed', session));
		await send(event('charge.refunded', { id: 'ch_1', payment_intent: 'pi_1', refunded: true }));
		await send(
			event('charge.dispute.closed', { id: 'dp_1', payment_intent: 'pi_1', status: 'won' })
		);
		expect((await rows(db))[0].status).toBe('refunded');
		expect(await hasRaceAccess(db, 'u1', 'r1')).toBe(false);
	});
});

function thrownStatus(p: Promise<unknown>) {
	return p.then(
		() => {
			throw new Error('did not throw');
		},
		(e: { status?: number; body?: { message?: string } }) => e
	);
}

describe('createCheckout', () => {
	const base = async (over: Partial<CheckoutRequest> = {}): Promise<CheckoutRequest> => ({
		db: await setup(),
		user: { id: 'u1', email: 'u1@example.com' },
		kind: 'race_pass',
		raceId: 'r1',
		env: {},
		origin: 'http://localhost:4173',
		isDev: false,
		stripe: null,
		withdrawalWaiverAt: Date.UTC(2027, 0, 2, 3, 4, 5),
		...over
	});

	it('refuses without the withdrawal waiver consent and records it in the metadata', async () => {
		const { api, created } = fakeStripe();
		const env = { STRIPE_PRICE_RACE_PASS: 'price_race' };
		const none = await base({ stripe: api, env, withdrawalWaiverAt: undefined });
		expect((await thrownStatus(createCheckout(none))).status).toBe(400);
		expect(created).toHaveLength(0);
		await createCheckout(await base({ stripe: api, env }));
		expect(created[0]).toMatchObject({
			metadata: { withdrawalWaiverAt: '2027-01-02T03:04:05.000Z' }
		});
	});

	it('creates a Stripe Checkout Session from env prices and session metadata', async () => {
		const { api, created } = fakeStripe();
		const req = await base({
			stripe: api,
			env: {
				STRIPE_SECRET_KEY: 'sk_test_x',
				STRIPE_PRICE_RACE_PASS: 'price_race',
				STRIPE_PRICE_SEASON_PASS: 'price_season',
				BETTER_AUTH_URL: 'https://pacecard.app'
			}
		});
		expect(await createCheckout(req)).toEqual({
			url: 'https://checkout.stripe.com/c/pay/x',
			currency: 'eur',
			fellBack: false
		});
		const p = created[0];
		expect(p).toMatchObject({
			mode: 'payment',
			line_items: [{ price: 'price_race', quantity: 1 }],
			automatic_tax: { enabled: true },
			billing_address_collection: 'auto',
			customer_email: 'u1@example.com',
			client_reference_id: 'u1',
			metadata: { userId: 'u1', kind: 'race_pass', raceId: 'r1' },
			success_url: 'https://pacecard.app/pass/success?session_id={CHECKOUT_SESSION_ID}',
			cancel_url: 'https://pacecard.app/pass?race=r1'
		});
		// Payment methods come from the dashboard (dynamic payment methods).
		expect('payment_method_types' in p).toBe(false);

		await createCheckout({ ...req, kind: 'season_pass', raceId: undefined });
		expect(created[1]).toMatchObject({
			line_items: [{ price: 'price_season', quantity: 1 }],
			metadata: { kind: 'season_pass', raceId: '' },
			cancel_url: 'https://pacecard.app/pass'
		});
	});

	it('404 for a race the user does not own, 409 when access exists', async () => {
		const req = await base({ isDev: true });
		expect((await thrownStatus(createCheckout({ ...req, raceId: 'r2' }))).status).toBe(404);
		expect((await thrownStatus(createCheckout({ ...req, raceId: undefined }))).status).toBe(404);
		await fulfillCheckoutSession(
			req.db,
			paid('cs_1', { userId: 'u1', kind: 'race_pass', raceId: 'r1' })
		);
		expect((await thrownStatus(createCheckout(req))).status).toBe(409);

		await fulfillCheckoutSession(req.db, paid('cs_2', { userId: 'u1', kind: 'season_pass' }));
		expect(
			(await thrownStatus(createCheckout({ ...req, kind: 'season_pass', raceId: undefined })))
				.status
		).toBe(409);
	});

	it('without a Stripe key: dev test checkout when the gate is open, else 503 and no entitlement', async () => {
		const open = await base({ env: { ENABLE_DEV_OUTBOX: '1' } });
		expect(await createCheckout(open)).toMatchObject({
			url: '/dev/checkout?kind=race_pass&currency=eur&race=r1'
		});
		expect(await createCheckout({ ...open, env: {}, isDev: true, currency: 'chf' })).toMatchObject({
			url: '/dev/checkout?kind=race_pass&currency=chf&race=r1',
			currency: 'chf'
		});

		const closed = await base({ env: { ENABLE_DEV_OUTBOX: '0' } });
		const e = await thrownStatus(createCheckout(closed));
		expect(e.status).toBe(503);
		expect(e.body?.message).toBe('Payments are not configured');
		expect(await rows(closed.db)).toHaveLength(0);
	});

	it('charges the CHF price when asked and configured; metadata records the currency', async () => {
		const { api, created } = fakeStripe();
		const env = {
			STRIPE_PRICE_RACE_PASS: 'price_race',
			STRIPE_PRICE_RACE_PASS_CHF: 'price_race_chf'
		};
		const r = await createCheckout(await base({ stripe: api, env, currency: 'chf' }));
		expect(r).toMatchObject({ currency: 'chf', fellBack: false });
		expect(created[0]).toMatchObject({
			line_items: [{ price: 'price_race_chf', quantity: 1 }],
			metadata: { currency: 'chf' }
		});
	});

	it('falls back to the EUR price (and says so) when the CHF price is not configured', async () => {
		const { api, created } = fakeStripe();
		const env = { STRIPE_PRICE_RACE_PASS: 'price_race' };
		const r = await createCheckout(await base({ stripe: api, env, currency: 'chf' }));
		expect(r).toMatchObject({ currency: 'eur', fellBack: true });
		expect(created[0]).toMatchObject({ line_items: [{ price: 'price_race', quantity: 1 }] });
	});

	it('dev checkout session carries currency and amount; fulfilment stores them', async () => {
		const db = await setup();
		const s = devCheckoutSession('u1', 'season_pass', null, 'chf');
		expect(s).toMatchObject({ currency: 'chf', amount_total: 4900 });
		await fulfillCheckoutSession(db, s, NOW);
		expect(await rows(db)).toMatchObject([{ amountTotal: 4900, currency: 'chf' }]);
	});

	it('503 when the key is set but the price ids are missing', async () => {
		const { api } = fakeStripe();
		const req = await base({ stripe: api, env: { STRIPE_SECRET_KEY: 'sk_test_x' } });
		expect((await thrownStatus(createCheckout(req))).status).toBe(503);
	});
});

describe('checkoutStatus (success page)', () => {
	it('fulfils a paid session for its owner only', async () => {
		const db = await setup();
		const { api, sessions } = fakeStripe();
		sessions.set('cs_test_9', {
			id: 'cs_test_9',
			payment_status: 'paid',
			status: 'complete',
			metadata: { userId: 'u1', kind: 'race_pass', raceId: 'r1' }
		});
		expect(await checkoutStatus(db, 'u2', 'cs_test_9', api)).toEqual({ status: 'unknown' });
		expect(await rows(db)).toHaveLength(0);
		expect(await checkoutStatus(db, 'u1', 'cs_test_9', api)).toEqual({
			status: 'fulfilled',
			kind: 'race_pass',
			raceId: 'r1',
			active: true
		});
		expect(await checkoutStatus(db, 'u2', 'cs_test_9', api)).toEqual({ status: 'unknown' });
	});

	it('reports processing for completed-but-unpaid (async) sessions', async () => {
		const db = await setup();
		const { api, sessions } = fakeStripe();
		sessions.set('cs_test_a', {
			id: 'cs_test_a',
			payment_status: 'unpaid',
			status: 'complete',
			metadata: { userId: 'u1', kind: 'season_pass', raceId: '' }
		});
		expect(await checkoutStatus(db, 'u1', 'cs_test_a', api)).toEqual({ status: 'processing' });
		expect(await checkoutStatus(db, 'u1', 'cs_unknown', api)).toEqual({ status: 'unknown' });
	});

	it('dev sessions are only found once the dev checkout fulfilled them', async () => {
		const db = await setup();
		const s = devCheckoutSession('u1', 'race_pass', 'r1');
		expect(s.id).toMatch(/^dev_cs_/);
		expect(await checkoutStatus(db, 'u1', s.id, null)).toEqual({ status: 'unknown' });
		await fulfillCheckoutSession(db, s);
		expect(await checkoutStatus(db, 'u1', s.id, null)).toMatchObject({ status: 'fulfilled' });
	});
});
