import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { getOwnedRace, requireUser } from '#lib/server/guards.ts';
import {
	aidStationsFor,
	deleteRace,
	latestPlan,
	patchRace,
	runAidStationsFor
} from '#lib/server/races.ts';
import { patchRaceSchema } from '#lib/race-schema.ts';
import type { Prediction } from '#lib/engine-client.ts';
import { hasRaceAccess } from '#lib/server/entitlements.ts';
import { freePrediction } from '#lib/server/plans.ts';

export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const db = getDb();
	const race = await getOwnedRace(db, user.id, event.params.id);
	const plan = await latestPlan(db, race.id);
	// The stored row may hold a full (paid) plan: free fields only, unless the race is unlocked.
	const stored = plan ? (JSON.parse(plan.outputJson) as Prediction) : null;
	const prediction =
		stored && ((await hasRaceAccess(db, user.id, race.id)) ? stored : freePrediction(stored));
	return json({
		race,
		aidStations: await aidStationsFor(db, race.bikeCourseId),
		runAidStations: await runAidStationsFor(getFiles(), user.id, race),
		plan: plan && {
			version: plan.version,
			engineVersion: plan.engineVersion,
			prediction
		}
	});
};

export const PATCH: RequestHandler = async (event) => {
	const user = requireUser(event);
	const db = getDb();
	const race = await getOwnedRace(db, user.id, event.params.id);
	let body: unknown;
	try {
		body = await event.request.json();
	} catch {
		error(400, 'Invalid JSON');
	}
	const parsed = patchRaceSchema.safeParse(body);
	if (!parsed.success) error(400, parsed.error.issues[0]?.message ?? 'Invalid request');
	await patchRace(db, getFiles(), user.id, race, parsed.data);
	return json({ ok: true });
};

export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	const db = getDb();
	const race = await getOwnedRace(db, user.id, event.params.id);
	await deleteRace(db, getFiles(), user.id, race);
	return json({ ok: true });
};
