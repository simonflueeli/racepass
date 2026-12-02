import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getEnv } from '#lib/server/bindings.ts';
import { getDb } from '#lib/server/db/index.ts';
import { hasRaceAccess } from '#lib/server/entitlements.ts';
import { getOwnedRace, requireUser } from '#lib/server/guards.ts';
import { checkoutStatus } from '#lib/server/payments.ts';
import { createStripe } from '#lib/server/stripe.ts';

/**
 * `?session_id=` → purchase status (fulfils a paid session for its owner).
 * `?race=` → whether the signed-in user has paid access to that race.
 */
export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const db = getDb();
	const sessionId = event.url.searchParams.get('session_id');
	if (sessionId) {
		return json(await checkoutStatus(db, user.id, sessionId, createStripe(getEnv())));
	}
	const raceId = event.url.searchParams.get('race');
	if (raceId) {
		const race = await getOwnedRace(db, user.id, raceId);
		return json({ raceId: race.id, hasAccess: await hasRaceAccess(db, user.id, race.id) });
	}
	error(400, 'session_id or race is required');
};
