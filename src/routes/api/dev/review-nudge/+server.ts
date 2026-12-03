import { error, json } from '@sveltejs/kit';
import { dev } from '$app/env';
import type { RequestHandler } from './$types';
import { getEnv } from '#lib/server/bindings.ts';
import { getDb } from '#lib/server/db/index.ts';
import { isDevToolsEnabled } from '#lib/server/devtools.ts';
import { getOwnedRace, requireUser } from '#lib/server/guards.ts';
import { addDays } from '#lib/server/review-nudge.ts';
import { siteOrigin } from '#lib/server/site.ts';
import { runReviewNudgeWithEnv } from '#lib/server/weather/run.ts';
import { zonedTimeToUtc } from '#lib/zone-date.ts';

/**
 * TEST-ONLY. Runs the post-race nudge job now for one of the signed-in user's races, as if it were
 * noon the day after race day in the race timezone. Body: { raceId }. Gated like /api/dev/weather
 * (vite dev or ENABLE_DEV_OUTBOX=1); 404 when the gate is closed.
 */
export const POST: RequestHandler = async (event) => {
	if (!isDevToolsEnabled(dev, getEnv())) error(404, 'Not found');
	const user = requireUser(event);
	let body: { raceId?: unknown } | null;
	try {
		body = await event.request.json();
	} catch {
		error(400, 'Invalid JSON');
	}
	if (typeof body?.raceId !== 'string') error(400, 'raceId is required');
	const race = await getOwnedRace(getDb(), user.id, body.raceId);
	if (!race.date) error(409, 'The race has no date');
	const now = zonedTimeToUtc(addDays(race.date, 1), '12:00', race.timezone);
	if (now === null) error(409, 'Unknown race time');
	return json(await runReviewNudgeWithEnv(siteOrigin(event.url), { raceIds: [race.id], now }));
};
