import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getEnv } from '#lib/server/bindings.ts';
import { getDb } from '#lib/server/db/index.ts';
import { requireUserOrLogin } from '#lib/server/guards.ts';
import { checkoutStatus } from '#lib/server/payments.ts';
import { createStripe } from '#lib/server/stripe.ts';

/** Stripe success_url: fulfils right away (no waiting for the webhook) for the session's owner. */
export const load: PageServerLoad = async (event) => {
	const user = requireUserOrLogin(event);
	const sessionId = event.url.searchParams.get('session_id');
	if (!sessionId) error(404, 'Purchase not found');
	const status = await checkoutStatus(getDb(), user.id, sessionId, createStripe(getEnv()));
	if (status.status === 'unknown') error(404, 'Purchase not found');
	return { sessionId, status };
};
