import type {
	AthleteInputs,
	Course,
	DistanceType,
	ParsedGpx,
	Prediction,
	RacePlan,
	RaceSetup
} from './types';

export type * from './types';

/** Bump whenever engine outputs change. */
export const ENGINE_VERSION = '0.0.0';

/**
 * Parse GPX XML (tracks, routes and waypoints). Must not use DOMParser: the engine also runs in a
 * Cloudflare Worker and in Node tests.
 */
export function parseGpx(xml: string): ParsedGpx {
	void xml;
	throw new Error('not implemented');
}

/** Resample, smooth, detect loops, sections and aid stations (from waypoints). */
export function analyzeCourse(gpx: ParsedGpx, opts?: { loops?: number }): Course {
	void gpx;
	void opts;
	throw new Error('not implemented');
}

/** Standard swim/bike/run distances in metres for a distance type ('custom' returns null). */
export function standardDistances(
	type: DistanceType
): { swimM: number; bikeM: number; runM: number } | null {
	void type;
	throw new Error('not implemented');
}

/** Free tier. `runCourse` is optional; without it the run is treated as flat. */
export function predict(
	bikeCourse: Course,
	setup: RaceSetup,
	athlete: AthleteInputs,
	runCourse?: Course
): Prediction {
	void [bikeCourse, setup, athlete, runCourse];
	throw new Error('not implemented');
}

/** Paid tier: full plan. Same inputs as predict; totals must match predict exactly. */
export function buildPlan(
	bikeCourse: Course,
	setup: RaceSetup,
	athlete: AthleteInputs,
	runCourse?: Course
): RacePlan {
	void [bikeCourse, setup, athlete, runCourse];
	throw new Error('not implemented');
}
