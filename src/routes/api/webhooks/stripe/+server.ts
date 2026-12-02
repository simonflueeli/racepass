import type { RequestHandler } from './$types';
import { getEnv } from '#lib/server/bindings.ts';
import { getDb } from '#lib/server/db/index.ts';
import { handleStripeWebhook } from '#lib/server/payments.ts';
import { createStripe } from '#lib/server/stripe.ts';

/** Stripe webhook: signature-verified; fulfils paid sessions and records refunds. */
export const POST: RequestHandler = ({ request }) => {
	const env = getEnv();
	return handleStripeWebhook(request, { db: getDb(), env, stripe: createStripe(env) });
};
