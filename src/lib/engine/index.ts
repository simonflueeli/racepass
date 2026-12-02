import type {
	AthleteInputs,
	Course,
	DistanceType,
	ParsedGpx,
	Prediction,
	RacePlan,
	RaceSetup
} from './types';
import { parseGpx as parseGpxImpl } from './gpx';
import { analyzeCourse as analyzeCourseImpl } from './course';
import {
	buildPlan as buildPlanImpl,
	predict as predictImpl,
	standardDistances as standardDistancesImpl
} from './plan';

export type * from './types';

/** Bump whenever engine outputs change. */
export { ENGINE_VERSION } from './version';

/**
 * Parse GPX XML (tracks, routes and waypoints). Must not use DOMParser: the engine also runs in a
 * Cloudflare Worker and in Node tests.
 */
export function parseGpx(xml: string): ParsedGpx {
	return parseGpxImpl(xml);
}

/** Resample, smooth, detect loops, sections and aid stations (from waypoints). */
export function analyzeCourse(gpx: ParsedGpx, opts?: { loops?: number }): Course {
	return analyzeCourseImpl(gpx, opts);
}

/** Standard swim/bike/run distances in metres for a distance type ('custom' returns null). */
export function standardDistances(
	type: DistanceType
): { swimM: number; bikeM: number; runM: number } | null {
	return standardDistancesImpl(type);
}

/** Free tier. `runCourse` is optional; without it the run is treated as flat. */
export function predict(
	bikeCourse: Course,
	setup: RaceSetup,
	athlete: AthleteInputs,
	runCourse?: Course
): Prediction {
	return predictImpl(bikeCourse, setup, athlete, runCourse);
}

/** Paid tier: full plan. Same inputs as predict; totals must match predict exactly. */
export function buildPlan(
	bikeCourse: Course,
	setup: RaceSetup,
	athlete: AthleteInputs,
	runCourse?: Course
): RacePlan {
	return buildPlanImpl(bikeCourse, setup, athlete, runCourse);
}
