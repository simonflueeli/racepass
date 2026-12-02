import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import type { Prediction } from '#lib/engine-client.ts';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { getOwnedRace, requireUserOrLogin } from '#lib/server/guards.ts';
import { aidStationsFor, latestPlan, profileKey, readCourse } from '#lib/server/races.ts';
import { sampleElevation } from '#lib/spark.ts';

export const load: PageServerLoad = async (event) => {
	const user = requireUserOrLogin(event);
	const db = getDb();
	const race = await getOwnedRace(db, user.id, event.params.id);
	const plan = await latestPlan(db, race.id);
	if (!plan) error(404, 'Race not found');
	const course = await readCourse(getFiles(), profileKey(user.id, race.bikeCourseId));
	return {
		race: {
			id: race.id,
			name: race.name,
			distanceType: race.distanceType,
			date: race.date ?? '',
			startTime: race.startTime
		},
		prediction: JSON.parse(plan.outputJson) as Prediction,
		planVersion: plan.version,
		aidStations: await aidStationsFor(db, race.bikeCourseId),
		course: course && {
			distanceM: course.distanceM,
			gainM: course.gainM,
			loops: course.loops,
			elevation: sampleElevation(course.profile, 120)
		}
	};
};
