import type {
	ActualRace,
	AthleteInputs,
	Calibration,
	Course,
	DistanceType,
	ParsedGpx,
	Prediction,
	RacePlan,
	RaceReview,
	RaceSetup
} from './types';
import { parseGpx as parseGpxImpl } from './gpx';
import { analyzeCourse as analyzeCourseImpl } from './course';
import {
	buildPlan as buildPlanImpl,
	predict as predictImpl,
	standardDistances as standardDistancesImpl
} from './plan';
import { calibrate as calibrateImpl, reviewRace as reviewRaceImpl } from './review';

export type * from './types';
export { EngineError, type EngineErrorKey } from './errors';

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

/** Post-race review (M7): plan vs actual per leg, bike section and run block, plus a verdict. */
export function reviewRace(plan: Prediction | RacePlan, actual: ActualRace): RaceReview {
	return reviewRaceImpl(plan, actual);
}

/**
 * Personal calibration (M7): bounded suggestions for swim pace, effective CdA factor, run
 * threshold, fuel (carbs/fluid factors from the self-report), run hold back (fade) and an FTP
 * estimate (no FTP but power data) that would make the next plan fit this race better. Inputs
 * are those of `plan`.
 */
export function calibrate(
	bikeCourse: Course,
	setup: RaceSetup,
	athlete: AthleteInputs,
	plan: Prediction | RacePlan,
	actual: ActualRace
): Calibration {
	return calibrateImpl(bikeCourse, setup, athlete, plan, actual);
}
