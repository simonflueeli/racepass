import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { dev } from '$app/env';
import type { RequestHandler } from './$types';
import { getEnv } from '#lib/server/bindings.ts';
import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { createCheckout } from '#lib/server/payments.ts';
import { createStripe } from '#lib/server/stripe.ts';

const bodySchema = z.object({
	kind: z.enum(['race_pass', 'season_pass']),
	raceId: z.string().min(1).max(64).optional(),
	/** Only chooses which Stripe Price the server uses; never an amount. Default EUR. */
	currency: z.enum(['eur', 'chf']).default('eur'),
	/** Immediate delivery + loss of the 14-day withdrawal right, ticked on /pass. */
	withdrawalWaiver: z.literal(true)
});

/** Starts a purchase. Amounts come from the Stripe Price ids in env, never from the client. */
export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	let body: unknown;
	try {
		body = await event.request.json();
	} catch {
		error(400, 'Invalid JSON');
	}
	const parsed = bodySchema.safeParse(body);
	if (!parsed.success) {
		const missing = parsed.error.issues.some((i) => i.path[0] === 'withdrawalWaiver');
		error(
			400,
			missing ? 'Please confirm the waiver of the withdrawal right' : 'Invalid checkout request'
		);
	}
	const env = getEnv();
	const result = await createCheckout({
		db: getDb(),
		user,
		kind: parsed.data.kind,
		raceId: parsed.data.raceId,
		currency: parsed.data.currency,
		env,
		origin: event.url.origin,
		isDev: dev,
		stripe: createStripe(env),
		withdrawalWaiverAt: Date.now()
	});
	return json(result);
};
