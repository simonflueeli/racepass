import { error, json } from '@sveltejs/kit';
import { dev } from '$app/env';
import type { RequestHandler } from './$types';
import { getEnv } from '#lib/server/bindings.ts';
import { getDb } from '#lib/server/db/index.ts';
import { entitlement } from '#lib/server/db/schema.ts';
import { isOutboxEnabled } from '#lib/server/email.ts';
import { getOwnedRace, requireUser } from '#lib/server/guards.ts';

/**
 * TEST-ONLY. Gives the signed-in user a Race Pass on their own race without paying, so e2e tests
 * can see the paid screens. Gated exactly like the dev outbox (vite dev or ENABLE_DEV_OUTBOX=1);
 * answers 404 when the gate is closed, so it does not exist in production.
 * Real entitlements are written only by the verified Stripe webhook.
 */
export const POST: RequestHandler = async (event) => {
	if (!isOutboxEnabled(dev, getEnv())) error(404, 'Not found');
	const user = requireUser(event);
	let body: unknown;
	try {
		body = await event.request.json();
	} catch {
		error(400, 'Invalid JSON');
	}
	const raceId = (body as { raceId?: unknown } | null)?.raceId;
	if (typeof raceId !== 'string') error(400, 'raceId is required');
	const db = getDb();
	const race = await getOwnedRace(db, user.id, raceId);
	await db.insert(entitlement).values({
		id: crypto.randomUUID(),
		userId: user.id,
		kind: 'race_pass',
		raceId: race.id,
		status: 'active',
		createdAt: Date.now()
	});
	return json({ ok: true });
};
