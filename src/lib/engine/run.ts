import { config, type DistanceCategory } from './config';
import type { Conditions, Course, RunBlock } from './types';

const R = config.run;

export function runCategory(distanceType: string, runM: number): DistanceCategory {
	if (
		distanceType === 'sprint' ||
		distanceType === 'olympic' ||
		distanceType === '70.3' ||
		distanceType === 'full'
	)
		return distanceType;
	if (runM <= 6000) return 'sprint';
	if (runM <= 12000) return 'olympic';
	if (runM <= 25000) return '70.3';
	return 'full';
}

/** Time multiplier for running on a grade (fraction). */
export function gradeFactor(grade: number): number {
	if (grade >= 0) return 1 + R.uphillCostPerGrade * grade;
	return 1 + R.downhillGainPerGrade * Math.max(R.downhillMaxGrade, grade);
}

export interface RunSim {
	runS: number;
	basePaceSPerKm: number;
	avgPaceSPerKm: number;
	blocks: RunBlock[];
	/** Time from run start at each distance in `atM` (same length arrays). */
	atM: number[];
	atS: number[];
	laps: number | null;
}

/** Average grade of the run course over a fraction range [f0, f1] of its length. */
function courseGrade(course: Course, f0: number, f1: number): number {
	const prof = course.profile;
	const total = course.distanceM;
	const d0 = f0 * total;
	const d1 = f1 * total;
	const eleAt = (d: number) => {
		let lo = 0;
		let hi = prof.length - 1;
		while (hi - lo > 1) {
			const m = (lo + hi) >> 1;
			if (prof[m].d <= d) lo = m;
			else hi = m;
		}
		const a = prof[lo];
		const b = prof[hi];
		const t = b.d > a.d ? Math.min(1, Math.max(0, (d - a.d) / (b.d - a.d))) : 0;
		return a.ele + (b.ele - a.ele) * t;
	};
	return d1 > d0 ? (eleAt(d1) - eleAt(d0)) / (d1 - d0) : 0;
}

/**
 * `holdBack` (0 to `config.calibration.holdBackMax`, from a fade in a review) makes the first block
 * slower by that fraction and longer by `holdBackLengthPerUnit` × holdBack of its length. 0 keeps
 * the default blocks.
 */
export function simulateRun(
	runM: number,
	cat: DistanceCategory,
	thresholdSPerKm: number,
	cond: Conditions,
	runCourse?: Course,
	holdBack = 0
): RunSim {
	const heat = 1 + Math.max(0, (cond.runTempC ?? cond.tempC) - R.heatThresholdC) * R.heatPerDegC;
	const base = thresholdSPerKm * R.paceFactor[cat] * heat;
	const round = (m: number) => Math.round(m / R.blockRoundM) * R.blockRoundM;
	const fractions = [
		Math.min(R.blockFractions[0] * (1 + R.holdBackLengthPerUnit * holdBack), R.blockFractions[1]),
		R.blockFractions[1]
	];
	const bounds = [0, ...fractions.map((f) => Math.min(runM, round(f * runM))), runM];
	const paceFactors = [
		R.blockPaceFactors[0] + holdBack,
		R.blockPaceFactors[1],
		R.blockPaceFactors[2]
	];
	const labels: RunBlock['label'][] = ['hold back', 'lock in', 'empty it'];

	const atM: number[] = [0];
	const atS: number[] = [0];
	const blocks: RunBlock[] = [];
	let t = 0;
	for (let b = 0; b < 3; b++) {
		const start = bounds[b];
		const end = bounds[b + 1];
		const pace = base * paceFactors[b];
		const t0 = t;
		let d = start;
		while (d < end - 1e-9) {
			const e = Math.min(end, d + R.stepM);
			const g = runCourse && runM > 0 ? courseGrade(runCourse, d / runM, e / runM) : 0;
			t += ((e - d) / 1000) * pace * gradeFactor(g);
			d = e;
			atM.push(d);
			atS.push(t);
		}
		const km = (end - start) / 1000;
		blocks.push({
			startM: start,
			endM: end,
			paceSPerKm: km > 0 ? Math.round((t - t0) / km) : Math.round(pace),
			label: labels[b]
		});
	}
	const runS = Math.round(t);
	return {
		runS,
		basePaceSPerKm: base,
		avgPaceSPerKm: runM > 0 ? Math.round(runS / (runM / 1000)) : 0,
		blocks,
		atM,
		atS,
		laps: runCourse ? runCourse.loops : null
	};
}

/** Interpolate time (s from leg start) at distance `m` from a cumulative table. */
export function timeAt(atM: ArrayLike<number>, atS: ArrayLike<number>, m: number): number {
	const n = atM.length;
	if (n === 0) return 0;
	if (m <= atM[0]) return atS[0];
	if (m >= atM[n - 1]) return atS[n - 1];
	let lo = 0;
	let hi = n - 1;
	while (hi - lo > 1) {
		const mid = (lo + hi) >> 1;
		if (atM[mid] <= m) lo = mid;
		else hi = mid;
	}
	const span = atM[hi] - atM[lo];
	const f = span > 0 ? (m - atM[lo]) / span : 0;
	return atS[lo] + (atS[hi] - atS[lo]) * f;
}

/** Inverse of timeAt: distance reached at time `s`. */
export function distanceAt(atM: ArrayLike<number>, atS: ArrayLike<number>, s: number): number {
	return timeAt(atS, atM, s);
}
