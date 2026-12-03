import { error, json } from '@sveltejs/kit';
import { dev } from '$app/env';
import type { RequestHandler } from './$types';
import { getEnv } from '#lib/server/bindings.ts';
import { getDb } from '#lib/server/db/index.ts';
import { isDevToolsEnabled } from '#lib/server/devtools.ts';
import { getOwnedRace, requireUser } from '#lib/server/guards.ts';
import { siteOrigin } from '#lib/server/site.ts';
import { fixtureFetch, type FixtureName } from '#lib/server/weather/fixtures.ts';
import { runWeatherJobWithEnv } from '#lib/server/weather/run.ts';

const FIXTURES: FixtureName[] = ['hot-windy', 'mild'];

/**
 * TEST-ONLY. Runs the race-week weather job now for one of the signed-in user's races, with a
 * synthetic MET forecast (no network). Body: { raceId, fixture?: 'hot-windy' | 'mild' }.
 * Gated like /api/dev/grant (vite dev or ENABLE_DEV_OUTBOX=1); 404 when the gate is closed.
 */
export const POST: RequestHandler = async (event) => {
	if (!isDevToolsEnabled(dev, getEnv())) error(404, 'Not found');
	const user = requireUser(event);
	let body: { raceId?: unknown; fixture?: unknown } | null;
	try {
		body = await event.request.json();
	} catch {
		error(400, 'Invalid JSON');
	}
	if (typeof body?.raceId !== 'string') error(400, 'raceId is required');
	const fixture = (body.fixture ?? 'hot-windy') as FixtureName;
	if (!FIXTURES.includes(fixture)) error(400, 'Unknown fixture');
	const race = await getOwnedRace(getDb(), user.id, body.raceId);
	const now = Date.now();
	const result = await runWeatherJobWithEnv(siteOrigin(event.url), {
		raceIds: [race.id],
		fetchFn: fixtureFetch(fixture, now),
		refresh: true,
		now
	});
	return json(result);
};
