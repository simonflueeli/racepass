/**
 * Payments: Checkout Session creation, fulfilment (the ONLY writer of entitlements), webhook
 * handling and refunds. Entitlements are written by `fulfillCheckoutSession` after payment was
 * verified with Stripe (signed webhook or server-side session retrieval), or by the dev test
 * checkout when the dev gate is open and no Stripe key exists. Kind, race and user always come
 * from the session metadata set at creation time, never from the client at fulfilment time.
 */
import { error } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import type { Db } from './db/index';
import { entitlement, purchaseRecord, race, user } from './db/schema';
import { activeSeasonPassUntil, hasRaceAccess } from './entitlements';
import { getOwnedRace } from './guards';
import { isDevToolsEnabled } from './devtools';
import { verifyWebhookEvent, type Stripe, type StripeApi, type StripeEnv } from './stripe';
import { logEvent } from '#lib/error-log.ts';
import { priceMinor, type Currency } from '#lib/currency.ts';
import { pickPrice } from './currency';

export type PassKind = 'race_pass' | 'season_pass';
export const PASS_KINDS: readonly PassKind[] = ['race_pass', 'season_pass'];
export const SEASON_PASS_MS = 365 * 24 * 60 * 60 * 1000;
export const DEV_SESSION_PREFIX = 'dev_cs_';

export function isPassKind(v: unknown): v is PassKind {
	return v === 'race_pass' || v === 'season_pass';
}

/** The fields of a Checkout Session that fulfilment reads. */
export interface CheckoutSessionLike {
	id: string;
	payment_status: string;
	client_reference_id?: string | null;
	metadata?: Record<string, string> | null;
	/** Smallest currency unit; kept for refunds/disputes and tax records. */
	amount_total?: number | null;
	currency?: string | null;
}

export type EntitlementRow = typeof entitlement.$inferSelect;

export type FulfilResult =
	| { status: 'not_paid' }
	| { status: 'invalid'; reason: string }
	| { status: 'fulfilled'; created: boolean; entitlement: EntitlementRow };

function bySession(db: Db, sessionId: string) {
	return db
		.select()
		.from(entitlement)
		.where(eq(entitlement.stripeCheckoutSessionId, sessionId))
		.get();
}

/**
 * Idempotent: the same session fulfilled twice (webhook + success page, or webhook retries) yields
 * one entitlement row (unique stripe_checkout_session_id + onConflictDoNothing).
 */
export async function fulfillCheckoutSession(
	db: Db,
	session: CheckoutSessionLike,
	now: number = Date.now()
): Promise<FulfilResult> {
	if (session.payment_status !== 'paid') return { status: 'not_paid' };

	const existing = await bySession(db, session.id);
	if (existing) return { status: 'fulfilled', created: false, entitlement: existing };

	const meta = session.metadata ?? {};
	const userId = meta.userId;
	const kind = meta.kind;
	if (!userId || !isPassKind(kind)) {
		logEvent('error', 'payment_invalid_metadata', { session: session.id });
		return { status: 'invalid', reason: 'metadata' };
	}
	const owner = await db.select({ id: user.id }).from(user).where(eq(user.id, userId)).get();
	if (!owner) {
		logEvent('error', 'payment_user_gone', { session: session.id });
		return { status: 'invalid', reason: 'user' };
	}

	let raceId: string | null = null;
	let validUntil: number | null = null;
	if (kind === 'race_pass') {
		const wanted = meta.raceId || null;
		const owned = wanted
			? await db
					.select({ id: race.id })
					.from(race)
					.where(and(eq(race.id, wanted), eq(race.userId, userId)))
					.get()
			: undefined;
		if (owned) raceId = owned.id;
		else
			// Paid, so still recorded: /account lists it as "Race Pass (race deleted)" and support can
			// move it to another race.
			logEvent('warn', 'race_pass_without_race', {
				session: session.id,
				reason: wanted ? 'race_missing' : 'no_race'
			});
	} else {
		const current = await activeSeasonPassUntil(db, userId, now);
		validUntil = Math.max(now, current ?? 0) + SEASON_PASS_MS;
	}

	const inserted = await db
		.insert(entitlement)
		.values({
			id: crypto.randomUUID(),
			userId,
			kind,
			raceId,
			validUntil,
			stripeCheckoutSessionId: session.id,
			status: 'active',
			amountTotal: session.amount_total ?? null,
			currency: session.currency ?? null,
			createdAt: now
		})
		.onConflictDoNothing({ target: entitlement.stripeCheckoutSessionId })
		.returning();
	if (inserted[0]) return { status: 'fulfilled', created: true, entitlement: inserted[0] };
	// Lost a race against a concurrent fulfilment of the same session.
	const row = await bySession(db, session.id);
	if (!row) throw new Error(`entitlement for ${session.id} vanished`);
	return { status: 'fulfilled', created: false, entitlement: row };
}

type EntitlementStatus = EntitlementRow['status'];

/**
 * Sets the status of the purchase made with this Checkout Session: the entitlement and, when the
 * buyer deleted their account, the anonymised purchase record. `onlyFrom` restricts the change to
 * rows currently in that status. Returns rows changed.
 */
async function setSessionStatus(
	db: Db,
	sessionId: string,
	status: EntitlementStatus,
	onlyFrom?: EntitlementStatus
): Promise<number> {
	const rows = await db
		.update(entitlement)
		.set({ status })
		.where(
			and(
				eq(entitlement.stripeCheckoutSessionId, sessionId),
				onlyFrom ? eq(entitlement.status, onlyFrom) : undefined
			)
		)
		.returning({ id: entitlement.id });
	const records = await db
		.update(purchaseRecord)
		.set({ status })
		.where(
			and(
				eq(purchaseRecord.stripeCheckoutSessionId, sessionId),
				onlyFrom ? eq(purchaseRecord.status, onlyFrom) : undefined
			)
		)
		.returning({ id: purchaseRecord.stripeCheckoutSessionId });
	return rows.length + records.length;
}

/** Marks the entitlement bought with this Checkout Session as refunded. Returns rows changed. */
export function markSessionRefunded(db: Db, sessionId: string): Promise<number> {
	return setSessionStatus(db, sessionId, 'refunded');
}

/** A chargeback was opened: access ends while it is open (and for good if it is lost). */
export function markSessionDisputed(db: Db, sessionId: string): Promise<number> {
	return setSessionStatus(db, sessionId, 'disputed', 'active');
}

/** A dispute was won: the disputed entitlement is active again (refunded ones stay refunded). */
export function markSessionDisputeWon(db: Db, sessionId: string): Promise<number> {
	return setSessionStatus(db, sessionId, 'active', 'disputed');
}

const paymentIntentId = (pi: string | { id: string } | null | undefined) =>
	typeof pi === 'string' ? pi : pi?.id;

/** Checkout Sessions of a PaymentIntent (one in practice). */
async function sessionsFor(stripe: StripeApi | null, pi: string): Promise<string[]> {
	if (!stripe) throw new Error('STRIPE_SECRET_KEY is required to process refunds and disputes');
	const sessions = await stripe.checkout.sessions.list({ payment_intent: pi, limit: 1 });
	return sessions.data.map((s) => s.id);
}

/** Applies one verified Stripe event. Unknown types are ignored. Safe to repeat. */
export async function handleStripeEvent(
	db: Db,
	event: Stripe.Event,
	stripe: StripeApi | null
): Promise<string> {
	switch (event.type) {
		case 'checkout.session.completed':
		case 'checkout.session.async_payment_succeeded': {
			const r = await fulfillCheckoutSession(db, event.data.object);
			return r.status;
		}
		case 'checkout.session.async_payment_failed':
			return 'ignored';
		case 'charge.refunded': {
			const charge = event.data.object;
			if (!charge.refunded) return 'partial_refund_ignored';
			const pi = paymentIntentId(charge.payment_intent);
			if (!pi) return 'no_payment_intent';
			let n = 0;
			for (const id of await sessionsFor(stripe, pi)) n += await markSessionRefunded(db, id);
			return n ? 'refunded' : 'refund_unmatched';
		}
		case 'charge.dispute.created': {
			const pi = paymentIntentId(event.data.object.payment_intent);
			if (!pi) return 'no_payment_intent';
			let n = 0;
			for (const id of await sessionsFor(stripe, pi)) n += await markSessionDisputed(db, id);
			return n ? 'disputed' : 'dispute_unmatched';
		}
		case 'charge.dispute.closed': {
			const dispute = event.data.object;
			// Lost (or warning_closed): stays `disputed`, access does not come back.
			if (dispute.status !== 'won') return 'dispute_closed';
			const pi = paymentIntentId(dispute.payment_intent);
			if (!pi) return 'no_payment_intent';
			let n = 0;
			for (const id of await sessionsFor(stripe, pi)) n += await markSessionDisputeWon(db, id);
			return n ? 'dispute_won' : 'dispute_unmatched';
		}
		default:
			return 'unhandled';
	}
}

const jsonResponse = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** POST /api/webhooks/stripe: raw body, signature check (400), then handle; 200 for anything else. */
export async function handleStripeWebhook(
	request: Request,
	deps: { db: Db; env: Partial<StripeEnv> | undefined; stripe: StripeApi | null }
): Promise<Response> {
	const secret = deps.env?.STRIPE_WEBHOOK_SECRET;
	if (!secret) return jsonResponse({ message: 'Payments are not configured' }, 503);
	const signature = request.headers.get('stripe-signature');
	const payload = await request.text();
	let event: Stripe.Event;
	try {
		if (!signature) throw new Error('missing Stripe-Signature');
		event = await verifyWebhookEvent(payload, signature, secret);
	} catch (e) {
		logEvent('warn', 'stripe_webhook_bad_signature', {}, e);
		return jsonResponse({ message: 'Invalid signature' }, 400);
	}
	// Errors propagate (500) so Stripe retries; fulfilment is idempotent.
	const result = await handleStripeEvent(deps.db, event, deps.stripe);
	return jsonResponse({ received: true, result });
}

export interface CheckoutRequest {
	db: Db;
	user: { id: string; email: string };
	kind: PassKind;
	raceId?: string | null;
	/** Wanted currency (validated by the caller); default EUR. Only picks the Price id. */
	currency?: Currency;
	env: Partial<StripeEnv> | undefined;
	origin: string;
	isDev: boolean;
	stripe: StripeApi | null;
	/**
	 * When the buyer ticked the box on /pass: immediate digital delivery, EU 14-day withdrawal right
	 * waived. Stored in the Stripe session metadata as proof of consent (ms since epoch).
	 */
	withdrawalWaiverAt?: number;
}

/** Validates the purchase and returns where to send the browser (Stripe or the dev test checkout). */
export async function createCheckout(
	req: CheckoutRequest
): Promise<{ url: string; currency: Currency; fellBack: boolean }> {
	const { db, user: u, kind, env } = req;
	let raceId: string | null = null;
	if (req.raceId) raceId = (await getOwnedRace(db, u.id, req.raceId)).id;

	if (kind === 'race_pass') {
		if (!raceId) error(404, 'Race not found');
		if (await hasRaceAccess(db, u.id, raceId)) error(409, 'You already have access');
	} else if ((await activeSeasonPassUntil(db, u.id)) !== null) {
		error(409, 'You already have access');
	}

	if (!req.withdrawalWaiverAt) error(400, 'Please confirm the waiver of the withdrawal right');

	const base = (env?.BETTER_AUTH_URL || req.origin).replace(/\/+$/, '');
	const cancel = `${base}/pass${raceId ? `?race=${encodeURIComponent(raceId)}` : ''}`;

	const waiver = { withdrawalWaiverAt: new Date(req.withdrawalWaiverAt).toISOString() };

	const wanted = req.currency ?? 'eur';

	if (req.stripe) {
		const { price, currency, fellBack } = pickPrice(env, kind, wanted);
		if (!price) error(503, 'Payments are not configured');
		if (fellBack) logEvent('warn', 'chf_price_missing', { kind });
		const session = await req.stripe.checkout.sessions.create({
			mode: 'payment',
			line_items: [{ price, quantity: 1 }],
			automatic_tax: { enabled: true },
			// Stripe Tax collects the address fields it needs for the customer's country.
			billing_address_collection: 'auto',
			customer_email: u.email,
			client_reference_id: u.id,
			metadata: { userId: u.id, kind, raceId: raceId ?? '', currency, ...waiver },
			payment_intent_data: {
				metadata: { userId: u.id, kind, raceId: raceId ?? '', currency, ...waiver }
			},
			custom_text: {
				submit: {
					message:
						'By paying you ask for immediate access and agree that you lose your 14-day right of withdrawal once the digital content is delivered.'
				}
			},
			// Literal {CHECKOUT_SESSION_ID}: Stripe substitutes it.
			success_url: `${base}/pass/success?session_id={CHECKOUT_SESSION_ID}`,
			cancel_url: cancel
		});
		if (!session.url) error(502, 'Stripe did not return a checkout URL');
		return { url: session.url, currency, fellBack };
	}

	if (isDevToolsEnabled(req.isDev, env)) {
		const q = new URLSearchParams({ kind, currency: wanted });
		if (raceId) q.set('race', raceId);
		return { url: `/dev/checkout?${q.toString()}`, currency: wanted, fellBack: false };
	}
	error(503, 'Payments are not configured');
}

/** A synthetic paid session for the dev test checkout (dev gate open and no Stripe key only). */
export function devCheckoutSession(
	userId: string,
	kind: PassKind,
	raceId: string | null,
	currency: Currency = 'eur'
): CheckoutSessionLike {
	return {
		id: `${DEV_SESSION_PREFIX}${crypto.randomUUID().replace(/-/g, '')}`,
		payment_status: 'paid',
		client_reference_id: userId,
		metadata: { userId, kind, raceId: raceId ?? '', currency },
		amount_total: priceMinor(currency, kind),
		currency
	};
}

export type CheckoutStatus =
	| { status: 'fulfilled'; kind: PassKind; raceId: string | null; active: boolean }
	| { status: 'processing' }
	| { status: 'unpaid' }
	| { status: 'unknown' };

/**
 * Success page / status poll: fulfils a paid session for its owner without waiting for the
 * webhook. Only the signed-in user who created the session can see or fulfil it.
 */
export async function checkoutStatus(
	db: Db,
	userId: string,
	sessionId: string,
	stripe: StripeApi | null
): Promise<CheckoutStatus> {
	const done = (e: EntitlementRow): CheckoutStatus => ({
		status: 'fulfilled',
		kind: e.kind,
		raceId: e.raceId,
		active: e.status === 'active'
	});
	const existing = await bySession(db, sessionId);
	if (existing) return existing.userId === userId ? done(existing) : { status: 'unknown' };
	if (!stripe || sessionId.startsWith(DEV_SESSION_PREFIX) || !/^cs_[\w]+$/.test(sessionId)) {
		return { status: 'unknown' };
	}
	let session: Stripe.Checkout.Session;
	try {
		session = await stripe.checkout.sessions.retrieve(sessionId);
	} catch {
		return { status: 'unknown' };
	}
	if (session.metadata?.userId !== userId) return { status: 'unknown' };
	const r = await fulfillCheckoutSession(db, session);
	if (r.status === 'fulfilled') return done(r.entitlement);
	if (r.status === 'invalid') return { status: 'unknown' };
	return session.status === 'complete' ? { status: 'processing' } : { status: 'unpaid' };
}
