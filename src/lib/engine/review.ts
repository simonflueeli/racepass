/**
 * Post-race review (M7): plan vs actual, a short verdict, and personal calibration.
 * Pure and deterministic like the rest of the engine; constants in config.review / config.calibration.
 */
import { config } from './config';
import { sectionTimeAtPower } from './bike';
import type {
	ActualRace,
	AthleteInputs,
	BikeSectionCompare,
	Calibration,
	CalibrationSuggestion,
	Course,
	LegCompare,
	LegKey,
	Prediction,
	RacePlan,
	RaceReview,
	RaceSetup,
	RunBlockCompare
} from './types';

const RV = config.review;
const CB = config.calibration;

function isFull(p: Prediction | RacePlan): p is RacePlan {
	return 'bike' in p && 'run' in p;
}

/** "2:05" / "1:02:10" for a positive number of seconds. */
function clock(s: number): string {
	const t = Math.round(Math.abs(s));
	const h = Math.floor(t / 3600);
	const m = Math.floor((t % 3600) / 60);
	const sec = t % 60;
	const mm = h ? String(m).padStart(2, '0') : String(m);
	return `${h ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
}

function minutes(s: number): string {
	const m = Math.max(1, Math.round(Math.abs(s) / 60));
	return `~${m} min`;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 1-based km from which most remaining kms are slower than planned; null when there is no fade. */
export function runFadeFromKm(
	kmPaces: number[],
	plannedPaceAtKm: (km: number) => number
): number | null {
	const n = kmPaces.length;
	if (n < 4) return null;
	const slow = kmPaces.map((p, i) => p > plannedPaceAtKm(i) * (1 + RV.fadeSlowerFraction));
	const first = Math.ceil(n * RV.fadeMinFraction);
	for (let k = first; k < n - 1; k++) {
		if (!slow[k]) continue;
		let fast = 0;
		for (let j = k; j < n; j++) if (!slow[j]) fast++;
		// Needs at least two slow kms and only the allowed number of exceptions.
		if (fast <= RV.fadeExceptions && n - k - fast >= 2) return k + 1;
	}
	return null;
}

/** Compare the plan with what was raced and write the verdict. Works with a free prediction too. */
export function reviewRace(plan: Prediction | RacePlan, actual: ActualRace): RaceReview {
	const a = actual.legs;
	const legPairs: [LegKey, number, number | null][] = [
		['swim', plan.swimS, a.swimS],
		['t1', plan.t1S, a.t1S],
		['bike', plan.bikeS, a.bikeS],
		['t2', plan.t2S, a.t2S],
		['run', plan.runS, a.runS]
	];
	const legs: LegCompare[] = legPairs.map(([leg, plannedS, actualS]) => ({
		leg,
		plannedS,
		actualS,
		deltaS: actualS === null ? null : actualS - plannedS
	}));
	const known = legs.every((l) => l.actualS !== null);
	const actualS = known ? legs.reduce((s, l) => s + (l.actualS as number), 0) : null;

	const bikeSections: BikeSectionCompare[] = [];
	const runBlocks: RunBlockCompare[] = [];
	let climbsOverCap: number | null = null;
	let fadeKm: number | null = null;
	let bikeOverPlan: number | null = null;

	if (isFull(plan)) {
		const byIndex = new Map(actual.bike.sections.map((s) => [s.sectionIndex, s]));
		let capWeighted = 0;
		let capTime = 0;
		for (const s of plan.bike.sections) {
			const act = byIndex.get(s.sectionIndex);
			const plannedW = s.mode === 'cap' ? s.capW : s.targetW;
			const overCap = s.capW && act?.avgW != null && act.avgW > 0 ? act.avgW / s.capW - 1 : null;
			if (overCap !== null && act) {
				capWeighted += overCap * act.durationS;
				capTime += act.durationS;
			}
			bikeSections.push({
				sectionIndex: s.sectionIndex,
				label: s.label,
				loop: s.loop,
				kind: s.kind,
				plannedW,
				capW: s.capW,
				actualW: act?.avgW ?? null,
				actualNpW: act?.npW ?? null,
				plannedS: s.durationS,
				actualS: act?.durationS ?? null,
				deltaS: act ? act.durationS - s.durationS : null,
				overCap
			});
		}
		if (capTime > 0) climbsOverCap = capWeighted / capTime;
		if (plan.bike.avgW && actual.bike.avgW) bikeOverPlan = actual.bike.avgW / plan.bike.avgW - 1;

		const blocks = plan.run.blocks;
		const actBlocks = new Map(actual.run.blocks.map((b) => [b.index, b]));
		blocks.forEach((b, i) => {
			const act = actBlocks.get(i);
			runBlocks.push({
				index: i,
				label: b.label,
				startM: b.startM,
				endM: b.endM,
				plannedPaceSPerKm: b.paceSPerKm,
				actualPaceSPerKm: act?.paceSPerKm ?? null,
				deltaSPerKm: act ? act.paceSPerKm - b.paceSPerKm : null
			});
		});
		const paceAt = (km: number) => {
			const m = (km + 0.5) * 1000;
			return (blocks.find((b) => m >= b.startM && m < b.endM) ?? blocks[blocks.length - 1])
				.paceSPerKm;
		};
		if (blocks.length) fadeKm = runFadeFromKm(actual.run.kmPaces, paceAt);
	}

	// ---- Verdict ----
	const leg = (k: LegKey) => legs.find((l) => l.leg === k) as LegCompare;
	let bikePart = '';
	const bike = leg('bike');
	if (climbsOverCap !== null && climbsOverCap > RV.climbOverCapTolerance) {
		bikePart = `Bike: rode climbs ${Math.round(climbsOverCap * 100)}% over cap`;
	} else if (bikeOverPlan !== null && bikeOverPlan > RV.bikeOverPlanTolerance) {
		bikePart = `Bike: rode ${Math.round(bikeOverPlan * 100)}% above planned power`;
	} else if (climbsOverCap !== null || bikeOverPlan !== null) {
		bikePart = 'Bike: paced to plan';
	} else if (bike.deltaS !== null) {
		bikePart =
			Math.abs(bike.deltaS) < RV.legDeltaMinS
				? 'Bike: on plan'
				: `Bike: ${minutes(bike.deltaS)} ${bike.deltaS > 0 ? 'slower' : 'faster'} than plan`;
	}

	let runPart = '';
	const run = leg('run');
	if (run.deltaS !== null) {
		if (run.deltaS >= RV.legDeltaMinS) runPart = `lost ${minutes(run.deltaS)} on the run`;
		else if (run.deltaS <= -RV.legDeltaMinS) runPart = `gained ${minutes(run.deltaS)} on the run`;
		else runPart = 'run on plan';
	}
	const parts = [bikePart, runPart].filter(Boolean);
	let headline = parts.join(', ');
	if (!bikePart && runPart) headline = `Run: ${runPart.replace(/ on the run$/, '')}`;
	if (!headline) headline = 'Not enough data for a verdict';

	const details: string[] = [];
	const swim = leg('swim');
	if (swim.deltaS !== null && Math.abs(swim.deltaS) >= 15) {
		details.push(`Swim ${clock(swim.deltaS)} ${swim.deltaS > 0 ? 'slower' : 'faster'} than plan.`);
	}
	const t1 = leg('t1');
	const t2 = leg('t2');
	if (t1.deltaS !== null && t2.deltaS !== null && t1.deltaS + t2.deltaS > RV.transitionsDeltaMinS) {
		details.push(`Transitions took ${clock(t1.deltaS + t2.deltaS)} longer than planned.`);
	}
	if (
		bike.deltaS !== null &&
		bikePart &&
		!bikePart.includes('than plan') &&
		bikePart !== 'Bike: on plan'
	) {
		if (Math.abs(bike.deltaS) >= RV.legDeltaMinS)
			details.push(
				`Bike split ${clock(bike.deltaS)} ${bike.deltaS > 0 ? 'slower' : 'faster'} than plan.`
			);
	}
	if (fadeKm !== null) details.push(`Run pace faded from km ${fadeKm}.`);
	const f = actual.fuel;
	if (f) {
		if (f.carbs === 'half' || f.carbs === 'little')
			details.push(
				'Fuel: you took in clearly less than planned; practise the plan in long sessions.'
			);
		if (f.stomach === 'bad' || f.stomach === 'mild')
			details.push(
				f.stomach === 'bad'
					? 'Stomach trouble: try a lower carb rate or other products in training.'
					: 'Mild stomach issues: test the same products in a long brick.'
			);
		if (f.fluid === 'less') details.push('You drank less than planned.');
	}

	return {
		plannedS: plan.totalS,
		actualS,
		deltaS: actualS === null ? null : actualS - plan.totalS,
		legs,
		bikeSections,
		runBlocks,
		climbsOverCap,
		runFadeFromKm: fadeKm,
		headline: headline.charAt(0).toUpperCase() + headline.slice(1),
		details
	};
}

/**
 * Suggested athlete-input changes from one race. Each moves `blend` of the way from the current
 * value to the value that would have reproduced the race, bounded by the max step:
 * - swim: actual / planned swim time scales the open-water pace;
 * - bike: effective CdA factor that makes the physics reproduce the actual section times at the
 *   actual section powers (needs power on most of the bike);
 * - run: actual / planned run time scales the threshold pace (slower is ignored when the bike was
 *   over-paced, since the fade then says more about pacing than fitness).
 */
export function calibrate(
	bikeCourse: Course,
	setup: RaceSetup,
	athlete: AthleteInputs,
	plan: Prediction | RacePlan,
	actual: ActualRace
): Calibration {
	const suggestions: CalibrationSuggestion[] = [];
	const notes: string[] = [];
	const review = reviewRace(plan, actual);
	const a = actual.legs;

	// Swim
	if (a.swimS !== null && plan.swimS > 0 && setup.swimM > 0) {
		const add = config.swim.paceAddSPer100m;
		const plannedPace = athlete.swimPaceSPer100m + add;
		const actualPace = plannedPace * (a.swimS / plan.swimS);
		const implied = actualPace - add;
		const [lo, hi] = CB.swimPaceBounds;
		if (actualPace < lo || actualPace > hi) {
			notes.push('Swim: the time does not fit the swim distance, so swim pace was left as is.');
		} else {
			const step = clamp(
				CB.blend * (implied - athlete.swimPaceSPer100m),
				-CB.swimMaxStepS,
				CB.swimMaxStepS
			);
			const to = Math.round(athlete.swimPaceSPer100m + step);
			if (Math.abs(to - athlete.swimPaceSPer100m) >= CB.swimMinChangeS) {
				suggestions.push({
					key: 'swim',
					field: 'swimPaceSPer100m',
					from: athlete.swimPaceSPer100m,
					to,
					implied: Math.round(implied * 10) / 10,
					reason: `You swam ${clock(a.swimS - plan.swimS)} ${a.swimS > plan.swimS ? 'slower' : 'faster'} than planned.`
				});
			}
		}
	}

	// Bike
	const current = athlete.cdaFactor ?? 1;
	const sections = actual.bike.sections;
	const totalT = sections.reduce((s, x) => s + x.durationS, 0);
	const withPower = sections.filter((s) => s.avgW !== null && s.avgW > 0 && s.durationS > 0);
	const powerT = withPower.reduce((s, x) => s + x.durationS, 0);
	if (!sections.length || totalT <= 0) {
		notes.push('Bike: no section data (upload a .FIT file with distance) to calibrate aero.');
	} else if (powerT / totalT < CB.bikeMinPowerCoverage) {
		notes.push('Bike: not enough power data to calibrate your aero drag.');
	} else {
		const cond = setup.conditions ?? config.conditions.default;
		const geo = new Map(bikeCourse.sections.map((s) => [s.index, s]));
		const used = withPower.filter((s) => geo.has(s.sectionIndex));
		const target = used.reduce((s, x) => s + x.durationS, 0);
		const simulate = (k: number) =>
			used.reduce((sum, x) => {
				const g = geo.get(x.sectionIndex)!;
				return (
					sum + sectionTimeAtPower(bikeCourse, athlete, cond, g.startM, g.endM, x.avgW as number, k)
				);
			}, 0);
		if (target > 0) {
			let lo = CB.solveLo;
			let hi = CB.solveHi;
			let implied: number;
			if (simulate(lo) >= target) implied = lo;
			else if (simulate(hi) <= target) implied = hi;
			else {
				for (let i = 0; i < CB.solveIterations; i++) {
					const mid = (lo + hi) / 2;
					if (simulate(mid) > target) hi = mid;
					else lo = mid;
				}
				implied = (lo + hi) / 2;
			}
			const step = clamp(CB.blend * (implied - current), -CB.cdaMaxStep, CB.cdaMaxStep);
			const to = Math.round(clamp(current + step, CB.cdaMin, CB.cdaMax) * 100) / 100;
			if (Math.abs(to - current) >= CB.cdaMinChange - 1e-9) {
				suggestions.push({
					key: 'bike',
					field: 'cdaFactor',
					from: current,
					to,
					implied: Math.round(implied * 1000) / 1000,
					reason:
						implied < current
							? 'At the power you rode, you were faster than the model expected: your setup is more aero.'
							: 'At the power you rode, you were slower than the model expected: more drag (position, wind, road) than assumed.'
				});
			}
		}
	}

	// Run
	if (a.runS !== null && plan.runS > 0) {
		const implied = athlete.runThresholdSPerKm * (a.runS / plan.runS);
		const overpaced =
			review.climbsOverCap !== null && review.climbsOverCap > RV.climbOverCapTolerance;
		const maxStep = athlete.runThresholdSPerKm * CB.runMaxStepFraction;
		const step = clamp(CB.blend * (implied - athlete.runThresholdSPerKm), -maxStep, maxStep);
		const to = Math.round(athlete.runThresholdSPerKm + step);
		if (step > 0 && overpaced && CB.runOverpacedGuard) {
			notes.push(
				'Run: slower than planned after over-paced climbs, so your run threshold stays the same.'
			);
		} else if (Math.abs(to - athlete.runThresholdSPerKm) >= CB.runMinChangeS) {
			suggestions.push({
				key: 'run',
				field: 'runThresholdSPerKm',
				from: athlete.runThresholdSPerKm,
				to,
				implied: Math.round(implied),
				reason: `You ran ${clock(a.runS - plan.runS)} ${a.runS > plan.runS ? 'slower' : 'faster'} than planned.`
			});
		}
	}

	return { suggestions, notes };
}
