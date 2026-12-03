/** Glue between the stored draft and the engine. Shared by the plan pages. */
import {
	analyzeCourse,
	parseGpx,
	predict,
	standardDistances,
	type AidStation,
	type Course,
	type Prediction,
	type RaceSetup
} from '#lib/engine-client.ts';
import type { Draft, GpxFile, RaceDetails } from '#lib/draft/types.ts';
import { m } from '#lib/i18n/index.ts';

export const MAX_GPX_BYTES = 10 * 1024 * 1024;
/** Highest manual bike loop count. */
export const MAX_LOOPS = 6;

/** Parse and analyse GPX text. Throws an Error with a user-readable message. */
export function courseFromText(text: string, opts?: { loops?: number | null }): Course {
	const gpx = parseGpx(text);
	if (gpx.points.length < 2) throw new Error(m.flow_no_track());
	return analyzeCourse(gpx, opts?.loops ? { loops: opts.loops } : undefined);
}

export function raceDistances(
	race: RaceDetails
): { swimM: number; bikeM: number; runM: number } | null {
	if (race.distanceType === 'custom') {
		const { customSwimM: s, customBikeKm: b, customRunKm: r } = race;
		if (!s || !b || !r || s <= 0 || b <= 0 || r <= 0) return null;
		return { swimM: s, bikeM: b * 1000, runM: r * 1000 };
	}
	return standardDistances(race.distanceType);
}

export function buildSetup(draft: Draft): RaceSetup | null {
	const dist = raceDistances(draft.race);
	if (!dist || !draft.athlete) return null;
	return {
		distanceType: draft.race.distanceType,
		...dist,
		startTime: draft.race.startTime || '08:00',
		goal: draft.athlete.goal
	};
}

export interface PredictionResult {
	prediction: Prediction;
	course: Course;
}

/** Everything the prediction page needs from a stored draft, or null if the draft is incomplete. */
export function predictFromDraft(draft: Draft | null): PredictionResult | null {
	if (!draft?.bikeGpx || !draft.athlete) return null;
	const setup = buildSetup(draft);
	if (!setup) return null;
	const course = courseFromText(draft.bikeGpx.text, { loops: draft.bikeLoops });
	if (draft.aidStations) course.aidStations = draft.aidStations;
	const runCourse = draft.runGpx ? courseFromText(draft.runGpx.text) : undefined;
	return { prediction: predict(course, setup, draft.athlete.inputs, runCourse), course };
}

export type { AidStation, GpxFile };
