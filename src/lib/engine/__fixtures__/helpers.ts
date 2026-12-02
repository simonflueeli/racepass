import mockupGpx from './bike-70.3-2loops.gpx?raw';
import { analyzeCourse, parseGpx, standardDistances } from '../index';
import type { AthleteInputs, Course, DistanceType, RaceSetup } from '../types';
import { makeLoopGpx } from './synthetic';

export const mockupAthlete: AthleteInputs = {
	swimPaceSPer100m: 110,
	ftpW: 280,
	position: 'tt',
	runThresholdSPerKm: 265,
	weightKg: 74,
	sweatLPerH: 0.9,
	salty: false
};

export function setupFor(type: DistanceType, extra: Partial<RaceSetup> = {}): RaceSetup {
	const d = standardDistances(type) ?? { swimM: 1000, bikeM: 50000, runM: 12000 };
	return {
		distanceType: type,
		...d,
		startTime: '08:00',
		goal: { type: 'finish_strong' },
		...extra
	};
}

export const mockupSetup: RaceSetup = setupFor('70.3', {
	goal: { type: 'target', timeS: 5 * 3600 }
});

let cached: Course | null = null;
export function mockupCourse(): Course {
	cached ??= analyzeCourse(parseGpx(mockupGpx));
	return cached;
}

/** Single-loop gently rolling course of the given length. */
export function simpleCourse(km: number, loops = 1, stepM = 25): Course {
	return analyzeCourse(
		parseGpx(
			makeLoopGpx({
				name: `Simple ${km} km`,
				loopKm: km / loops,
				loops,
				stepM,
				eleAt: (x) => 300 + 15 * Math.sin((2 * Math.PI * x) / Math.max(2, km / loops))
			})
		)
	);
}

export function fmt(s: number): string {
	const sign = s < 0 ? '-' : '';
	const a = Math.abs(Math.round(s));
	const h = Math.floor(a / 3600);
	const m = Math.floor((a % 3600) / 60);
	const ss = a % 60;
	return `${sign}${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}
