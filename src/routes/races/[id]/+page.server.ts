import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import type { Prediction } from '#lib/engine-client.ts';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { getOwnedRace, requireUserOrLogin } from '#lib/server/guards.ts';
import { hasActiveRacePass, hasRaceAccess } from '#lib/server/entitlements.ts';
import { aidStationsFor, latestPlan, profileKey, readCourse } from '#lib/server/races.ts';
import { sampleElevation } from '#lib/spark.ts';
import { freePrediction } from '#lib/server/plans.ts';
import { loadCheerView } from '#lib/server/cheer.ts';
import { loadWeatherView } from '#lib/server/weather/view.ts';

export const load: PageServerLoad = async (event) => {
	const user = requireUserOrLogin(event);
	const db = getDb();
	const race = await getOwnedRace(db, user.id, event.params.id);
	const plan = await latestPlan(db, race.id);
	if (!plan) error(404, 'Race not found');
	const course = await readCourse(getFiles(), profileKey(user.id, race.bikeCourseId));
	const runCourse = race.runCourseId
		? await readCourse(getFiles(), profileKey(user.id, race.runCourseId))
		: null;
	const hasAccess = await hasRaceAccess(db, user.id, race.id);
	return {
		race: {
			id: race.id,
			name: race.name,
			distanceType: race.distanceType,
			date: race.date ?? '',
			startTime: race.startTime
		},
		hasAccess,
		/** An active Race Pass is tied to this race: deleting the race loses it (warned in the UI). */
		racePass: await hasActiveRacePass(db, user.id, race.id),
		weather: await loadWeatherView(db, race.id, hasAccess),
		cheer: await loadCheerView(db, user, race.id, event.url.origin),
		// Free fields only: the stored row may hold a full plan (never send it from here).
		prediction: freePrediction(JSON.parse(plan.outputJson) as Prediction),
		planVersion: plan.version,
		aidStations: await aidStationsFor(db, race.bikeCourseId),
		runAidStations: runCourse?.aidStations ?? null,
		runDistanceM: runCourse?.distanceM ?? null,
		course: course && {
			distanceM: course.distanceM,
			gainM: course.gainM,
			loops: course.loops,
			elevation: sampleElevation(course.profile, 120)
		}
	};
};
