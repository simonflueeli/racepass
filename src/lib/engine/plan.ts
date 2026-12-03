import { bikeCategory, simulateBike, type BikeSim } from './bike';
import { buildCheer } from './cheer';
import { config } from './config';
import { runHoldBackOf } from './factors';
import { buildFuel } from './fuel';
import { runCategory, simulateRun, type RunSim } from './run';
import { swimSplit } from './swim';
import type {
	AthleteInputs,
	Conditions,
	Course,
	DistanceType,
	Prediction,
	RacePlan,
	RaceSetup
} from './types';

import { ENGINE_VERSION } from './version';

export { ENGINE_VERSION };

export function standardDistances(
	type: DistanceType
): { swimM: number; bikeM: number; runM: number } | null {
	switch (type) {
		case 'sprint':
			return { swimM: 750, bikeM: 20000, runM: 5000 };
		case 'olympic':
			return { swimM: 1500, bikeM: 40000, runM: 10000 };
		case '70.3':
			return { swimM: 1900, bikeM: 90000, runM: 21100 };
		case 'full':
			return { swimM: 3800, bikeM: 180000, runM: 42200 };
		default:
			return null;
	}
}

interface Core {
	prediction: Prediction;
	bike: BikeSim;
	run: RunSim;
	swimPace: number;
	factor: number;
	baseFactor: number;
	cond: Conditions;
	bikeCat: ReturnType<typeof bikeCategory>;
	bikeAtM: Float64Array;
}

function validate(course: Course, setup: RaceSetup, athlete: AthleteInputs): void {
	const bad = (n: unknown) => typeof n !== 'number' || !Number.isFinite(n);
	if (!course || !course.profile || course.profile.length < 2)
		throw new Error('The bike course is empty.');
	if (bad(setup.swimM) || setup.swimM < 0 || bad(setup.runM) || setup.runM < 0)
		throw new Error('Swim and run distances must be zero or more metres.');
	if (bad(athlete.swimPaceSPer100m) || athlete.swimPaceSPer100m <= 0)
		throw new Error('Swim pace must be a positive number of seconds per 100 m.');
	if (bad(athlete.runThresholdSPerKm) || athlete.runThresholdSPerKm <= 0)
		throw new Error('Run threshold pace must be a positive number of seconds per km.');
	if (bad(athlete.weightKg) || athlete.weightKg <= 0) throw new Error('Weight must be positive.');
	if (athlete.ftpW !== null && (bad(athlete.ftpW) || athlete.ftpW < 0))
		throw new Error('FTP must be a positive number of watts, or empty.');
}

/** Shared code path for predict() and buildPlan(): totals come from here only. */
function computeCore(
	course: Course,
	setup: RaceSetup,
	athlete: AthleteInputs,
	runCourse?: Course
): Core {
	validate(course, setup, athlete);
	const cond: Conditions = { ...config.conditions.default, ...(setup.conditions ?? {}) };
	const bikeCat = bikeCategory(setup.distanceType, setup.bikeM || course.distanceM);
	const tCat = bikeCat;
	const [lo, mid, hi] = config.bike.intensity[bikeCat];

	const swim = swimSplit(setup.swimM, athlete.swimPaceSPer100m);
	const t1S = Math.round(setup.t1S ?? config.transitions.t1S[tCat]);
	const t2S = Math.round(setup.t2S ?? config.transitions.t2S[tCat]);
	const run = simulateRun(
		setup.runM,
		runCategory(setup.distanceType, setup.runM),
		athlete.runThresholdSPerKm,
		cond,
		runCourse,
		runHoldBackOf(athlete)
	);
	const sim = (f: number) => simulateBike(course, athlete, cond, bikeCat, f, mid);
	const totalWith = (b: BikeSim) => swim.swimS + t1S + Math.round(b.totalS) + t2S + run.runS;

	let factor = setup.goal.type === 'finish_strong' ? lo : mid;
	let bike = sim(factor);
	if (setup.goal.type === 'target' && totalWith(bike) > setup.goal.timeS) {
		// Push harder only as far as needed, never beyond the safe upper end.
		const hiSim = sim(hi);
		if (totalWith(hiSim) > setup.goal.timeS) {
			factor = hi;
			bike = hiSim;
		} else {
			let a = mid;
			let b = hi;
			let best = hiSim;
			let bestF = hi;
			for (let n = 0; n < config.bike.goalSolveIterations; n++) {
				const m = (a + b) / 2;
				const s = sim(m);
				if (totalWith(s) <= setup.goal.timeS) {
					b = m;
					best = s;
					bestF = m;
				} else a = m;
			}
			factor = bestF;
			bike = best;
		}
	}

	const bikeS = Math.round(bike.totalS);
	const totalS = swim.swimS + t1S + bikeS + t2S + run.runS;
	const prediction: Prediction = {
		engineVersion: ENGINE_VERSION,
		totalS,
		rangeS: [
			Math.round(totalS * config.range.lowFactor),
			Math.round(totalS * config.range.highFactor)
		],
		swimS: swim.swimS,
		t1S,
		bikeS,
		t2S,
		runS: run.runS
	};
	const bikeAtM = Float64Array.from(course.profile, (p) => p.d);
	return {
		prediction,
		bike,
		run,
		swimPace: swim.paceSPer100m,
		factor,
		baseFactor: mid,
		cond,
		bikeCat,
		bikeAtM
	};
}

export function predict(
	bikeCourse: Course,
	setup: RaceSetup,
	athlete: AthleteInputs,
	runCourse?: Course
): Prediction {
	return computeCore(bikeCourse, setup, athlete, runCourse).prediction;
}

export function buildPlan(
	bikeCourse: Course,
	setup: RaceSetup,
	athlete: AthleteInputs,
	runCourse?: Course
): RacePlan {
	const core = computeCore(bikeCourse, setup, athlete, runCourse);
	const p = core.prediction;
	const b = core.bike;
	const bikeStartS = p.swimS + p.t1S;
	const runStartS = bikeStartS + p.bikeS + p.t2S;
	// Scale the simulated time table so it ends exactly on the rounded bike split.
	const scale = b.totalS > 0 ? p.bikeS / b.totalS : 1;
	const bikeAtS = Float64Array.from(b.cumT, (t) => t * scale);

	const fuel = buildFuel({
		cat: core.bikeCat,
		athlete,
		tempC: Math.max(core.cond.tempC, core.cond.runTempC ?? core.cond.tempC),
		factor: core.factor,
		baseFactor: core.baseFactor,
		bikeStartS,
		bikeS: p.bikeS,
		bikeAtM: core.bikeAtM,
		bikeAtS,
		bikeSections: bikeCourse.sections,
		bikeAid: bikeCourse.aidStations,
		runStartS,
		run: core.run,
		runM: setup.runM,
		runAid: runCourse?.aidStations ?? []
	});

	const longRace = core.bikeCat === '70.3' || core.bikeCat === 'full';
	const cheer = buildCheer({
		startTime: setup.startTime,
		swimS: p.swimS,
		t1S: p.t1S,
		bikeS: p.bikeS,
		t2S: p.t2S,
		totalS: p.totalS,
		bikeCourse,
		bikeAtM: core.bikeAtM,
		bikeAtS,
		run: core.run,
		runM: setup.runM,
		assumedRunLaps: longRace ? config.run.assumedLapsLong : null
	});

	const avgKmh = p.bikeS > 0 ? (bikeCourse.distanceM / p.bikeS) * 3.6 : 0;
	return {
		...p,
		bike: {
			avgW: b.hasPower ? Math.round(b.avgW) : null,
			npW: b.hasPower ? Math.round(b.npW) : null,
			intensityFactor: b.hasPower ? Math.round((b.npW / b.ftpW) * 100) / 100 : null,
			avgKmh: Math.round(avgKmh * 10) / 10,
			sections: b.sections.map((s) => ({
				...s,
				speedKmh: Math.round(s.speedKmh * 10) / 10,
				durationS: Math.round(s.durationS * scale)
			}))
		},
		run: { avgPaceSPerKm: core.run.avgPaceSPerKm, blocks: core.run.blocks },
		swim: { paceSPer100m: core.swimPace },
		fuel,
		cheer
	};
}
