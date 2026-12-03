import { error, redirect } from '@sveltejs/kit';
import { dev } from '$app/env';
import type { Actions, PageServerLoad } from './$types';
import { getEnv } from '#lib/server/bindings.ts';
import { getDb } from '#lib/server/db/index.ts';
import { isDevToolsEnabled } from '#lib/server/devtools.ts';
import { getOwnedRace, requireUserOrLogin } from '#lib/server/guards.ts';
import { devCheckoutSession, fulfillCheckoutSession, isPassKind } from '#lib/server/payments.ts';
import { isStripeConfigured } from '#lib/server/stripe.ts';
import { parseCurrency } from '#lib/currency.ts';

/**
 * Test checkout without Stripe. Exists only while the dev gate is open (vite dev or
 * ENABLE_DEV_OUTBOX=1) AND no STRIPE_SECRET_KEY is set; otherwise 404.
 */
function gate() {
	const env = getEnv();
	if (!isDevToolsEnabled(dev, env) || isStripeConfigured(env)) error(404, 'Not found');
}

async function purchase(event: { locals: App.Locals; url: URL }) {
	const user = requireUserOrLogin(event);
	const kind = event.url.searchParams.get('kind');
	if (!isPassKind(kind)) error(400, 'Unknown pass');
	const raceParam = event.url.searchParams.get('race');
	const race = raceParam ? await getOwnedRace(getDb(), user.id, raceParam) : null;
	if (kind === 'race_pass' && !race) error(404, 'Race not found');
	const currency = parseCurrency(event.url.searchParams.get('currency')) ?? 'eur';
	return { user, kind, race, currency };
}

export const load: PageServerLoad = async (event) => {
	gate();
	const { user, kind, race, currency } = await purchase(event);
	return { email: user.email, kind, currency, race: race && { id: race.id, name: race.name } };
};

export const actions: Actions = {
	pay: async (event) => {
		gate();
		const { user, kind, race, currency } = await purchase(event);
		const session = devCheckoutSession(user.id, kind, race?.id ?? null, currency);
		await fulfillCheckoutSession(getDb(), session);
		redirect(303, `/pass/success?session_id=${session.id}`);
	}
};
