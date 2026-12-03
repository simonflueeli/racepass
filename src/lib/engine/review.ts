/**
 * Post-race review (M7): plan vs actual, a short verdict, and personal calibration.
 * Pure and deterministic like the rest of the engine; constants in config.review / config.calibration.
 */
import { config } from './config';
import { bikeCategory, sectionTimeAtPower } from './bike';
import { carbsFactorOf, fluidFactorOf, runHoldBackOf } from './factors';
import { fluidRateMlPerH } from './fuel';
import type {
	ActualRace,
	AthleteInputs,
	BikeSectionCompare,
	Calibration,
	CalibrationNoteKey,
	CalibrationReasonKey,
	CalibrationSuggestion,
	Conditions,
	EngineText,
	Course,
	LegCompare,
	LegKey,
	Prediction,
	RacePlan,
	RaceReview,
	RaceSetup,
	ReviewDetailKey,
	ReviewHeadlineKey,
	RunBlockCompare
} from './types';

type Params = Record<string, string | number>;
type Key<K extends string> = EngineText<K>;
const key = <K extends string>(k: K, params?: Params): Key<K> =>
	params ? { key: k, params } : { key: k };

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

function wholeMinutes(s: number): number {
	return Math.max(1, Math.round(Math.abs(s) / 60));
}

function minutes(s: number): string {
	return `~${wholeMinutes(s)} min`;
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
				...(s.labelKey ? { labelKey: s.labelKey } : {}),
				...(s.labelN ? { labelN: s.labelN } : {}),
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
	let bikeKey: Key<ReviewHeadlineKey> | null = null;
	const bike = leg('bike');
	if (climbsOverCap !== null && climbsOverCap > RV.climbOverCapTolerance) {
		const pct = Math.round(climbsOverCap * 100);
		bikePart = `Bike: rode climbs ${pct}% over cap`;
		bikeKey = key('bikeClimbsOverCap', { pct });
	} else if (bikeOverPlan !== null && bikeOverPlan > RV.bikeOverPlanTolerance) {
		const pct = Math.round(bikeOverPlan * 100);
		bikePart = `Bike: rode ${pct}% above planned power`;
		bikeKey = key('bikeAbovePower', { pct });
	} else if (climbsOverCap !== null || bikeOverPlan !== null) {
		bikePart = 'Bike: paced to plan';
		bikeKey = key('bikePaced');
	} else if (bike.deltaS !== null) {
		if (Math.abs(bike.deltaS) < RV.legDeltaMinS) {
			bikePart = 'Bike: on plan';
			bikeKey = key('bikeOnPlan');
		} else {
			bikePart = `Bike: ${minutes(bike.deltaS)} ${bike.deltaS > 0 ? 'slower' : 'faster'} than plan`;
			bikeKey = key(bike.deltaS > 0 ? 'bikeSlower' : 'bikeFaster', {
				min: wholeMinutes(bike.deltaS)
			});
		}
	}

	let runPart = '';
	let runKey: ReviewHeadlineKey | null = null;
	const run = leg('run');
	if (run.deltaS !== null) {
		if (run.deltaS >= RV.legDeltaMinS) {
			runPart = `lost ${minutes(run.deltaS)} on the run`;
			runKey = 'runLost';
		} else if (run.deltaS <= -RV.legDeltaMinS) {
			runPart = `gained ${minutes(run.deltaS)} on the run`;
			runKey = 'runGained';
		} else {
			runPart = 'run on plan';
			runKey = 'runOnPlan';
		}
	}
	const parts = [bikePart, runPart].filter(Boolean);
	let headline = parts.join(', ');
	const headlineKeys: Key<ReviewHeadlineKey>[] = [];
	const runMin: Params | undefined =
		run.deltaS === null ? undefined : { min: wholeMinutes(run.deltaS) };
	if (bikeKey) headlineKeys.push(bikeKey);
	if (bikeKey && runKey)
		headlineKeys.push(key(runKey, runKey === 'runOnPlan' ? undefined : runMin));
	if (!bikePart && runPart) {
		headline = `Run: ${runPart.replace(/ on the run$/, '')}`;
		const only = {
			runLost: 'runOnlyLost',
			runGained: 'runOnlyGained',
			runOnPlan: 'runOnlyOnPlan'
		} as const;
		headlineKeys.push(key(only[runKey!], runKey === 'runOnPlan' ? undefined : runMin));
	}
	if (!headline) {
		headline = 'Not enough data for a verdict';
		headlineKeys.push(key('noVerdict'));
	}

	const details: string[] = [];
	const detailKeys: Key<ReviewDetailKey>[] = [];
	const detail = (text: string, k: ReviewDetailKey, params?: Params) => {
		details.push(text);
		detailKeys.push(key(k, params));
	};
	const swim = leg('swim');
	if (swim.deltaS !== null && Math.abs(swim.deltaS) >= 15) {
		detail(
			`Swim ${clock(swim.deltaS)} ${swim.deltaS > 0 ? 'slower' : 'faster'} than plan.`,
			swim.deltaS > 0 ? 'swimSlower' : 'swimFaster',
			{ time: clock(swim.deltaS) }
		);
	}
	const t1 = leg('t1');
	const t2 = leg('t2');
	if (t1.deltaS !== null && t2.deltaS !== null && t1.deltaS + t2.deltaS > RV.transitionsDeltaMinS) {
		detail(
			`Transitions took ${clock(t1.deltaS + t2.deltaS)} longer than planned.`,
			'transitionsLonger',
			{ time: clock(t1.deltaS + t2.deltaS) }
		);
	}
	if (
		bike.deltaS !== null &&
		bikePart &&
		!bikePart.includes('than plan') &&
		bikePart !== 'Bike: on plan'
	) {
		if (Math.abs(bike.deltaS) >= RV.legDeltaMinS)
			detail(
				`Bike split ${clock(bike.deltaS)} ${bike.deltaS > 0 ? 'slower' : 'faster'} than plan.`,
				bike.deltaS > 0 ? 'bikeSplitSlower' : 'bikeSplitFaster',
				{ time: clock(bike.deltaS) }
			);
	}
	if (fadeKm !== null) detail(`Run pace faded from km ${fadeKm}.`, 'runFaded', { km: fadeKm });
	const f = actual.fuel;
	if (f) {
		if (f.carbs === 'half' || f.carbs === 'little')
			detail(
				'Fuel: you took in clearly less than planned; practise the plan in long sessions.',
				'fuelTookLess'
			);
		if (f.stomach === 'bad')
			detail('Stomach trouble: try a lower carb rate or other products in training.', 'stomachBad');
		else if (f.stomach === 'mild')
			detail('Mild stomach issues: test the same products in a long brick.', 'stomachMild');
		if (f.fluid === 'less') detail('You drank less than planned.', 'drankLess');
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
		details,
		headlineKeys,
		detailKeys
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
	const notes: Notes = { text: [], keys: [] };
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
			note(
				notes,
				'Swim: the time does not fit the swim distance, so swim pace was left as is.',
				'swimMismatch'
			);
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
					reason: `You swam ${clock(a.swimS - plan.swimS)} ${a.swimS > plan.swimS ? 'slower' : 'faster'} than planned.`,
					reasonKey: key(a.swimS > plan.swimS ? 'swimSlower' : 'swimFaster', {
						time: clock(a.swimS - plan.swimS)
					})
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
		note(
			notes,
			'Bike: no section data (upload a .FIT file with distance) to calibrate aero.',
			'bikeNoSections'
		);
	} else if (powerT / totalT < CB.bikeMinPowerCoverage) {
		note(notes, 'Bike: not enough power data to calibrate your aero drag.', 'bikeNoPower');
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
							: 'At the power you rode, you were slower than the model expected: more drag (position, wind, road) than assumed.',
					reasonKey: key(implied < current ? 'bikeMoreAero' : 'bikeMoreDrag')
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
			note(
				notes,
				'Run: slower than planned after over-paced climbs, so your run threshold stays the same.',
				'runOverpaced'
			);
		} else if (Math.abs(to - athlete.runThresholdSPerKm) >= CB.runMinChangeS) {
			suggestions.push({
				key: 'run',
				field: 'runThresholdSPerKm',
				from: athlete.runThresholdSPerKm,
				to,
				implied: Math.round(implied),
				reason: `You ran ${clock(a.runS - plan.runS)} ${a.runS > plan.runS ? 'slower' : 'faster'} than planned.`,
				reasonKey: key(a.runS > plan.runS ? 'runSlower' : 'runFaster', {
					time: clock(a.runS - plan.runS)
				})
			});
		}
	}

	fuelSuggestions(setup, athlete, actual, suggestions, notes);
	runSplitSuggestion(plan, athlete, actual, review, suggestions, notes);
	ftpSuggestion(bikeCourse, setup, athlete, actual, powerT, totalT, suggestions, notes);

	return { suggestions, notes: notes.text, noteKeys: notes.keys };
}

/** Calibration notes as English text plus keys (kept in step). */
interface Notes {
	text: string[];
	keys: Key<CalibrationNoteKey>[];
}

function note(n: Notes, text: string, k: CalibrationNoteKey): void {
	n.text.push(text);
	n.keys.push(key(k));
}

const pctN = (v: number) => Math.round(Math.abs(v) * 100);

const round3 = (v: number) => Math.round(v * 1000) / 1000;
const pct = (v: number) => `${Math.round(Math.abs(v) * 100)}%`;

/**
 * Fuel self-report → carb and fluid multipliers for the next fuel plan:
 * - stomach trouble after taking in all or most of the plan: carbs −10% (bad) / −5% (mild);
 * - a clean race with everything taken in moves a lowered carb factor back towards the default;
 * - drank more than planned in a hot race (hottest leg ≥ 25 °C): fluid +10%, only when that
 *   actually raises the rate (it never exceeds the sweat rate or 800 ml/h);
 * - drank less than planned in a mild race with a raised fluid factor: back towards the default.
 */
function fuelSuggestions(
	setup: RaceSetup,
	athlete: AthleteInputs,
	actual: ActualRace,
	suggestions: CalibrationSuggestion[],
	notes: Notes
): void {
	const f = actual.fuel;
	if (!f) return;

	const carbs = carbsFactorOf(athlete);
	const trouble = f.stomach === 'bad' || f.stomach === 'mild';
	const highIntake = f.carbs === 'all' || f.carbs === 'most';
	let carbsTo = carbs;
	let carbsReason = '';
	let carbsKey: Key<CalibrationReasonKey> | undefined;
	if (trouble && highIntake) {
		const step = f.stomach === 'bad' ? CB.carbsStepBad : CB.carbsStepMild;
		carbsTo = round3(clamp(carbs - step, CB.carbsFactorMin, CB.carbsFactorMax));
		carbsReason = `Stomach trouble after taking in ${f.carbs === 'all' ? 'all' : 'most'} of the plan: ${pct(carbsTo - carbs)} fewer carbs per hour. Train your gut: practise race fuelling in long rides and build back up.`;
		carbsKey = key('carbsDown', {
			intake: f.carbs === 'all' ? 'all' : 'most',
			pct: pctN(carbsTo - carbs)
		});
		if (carbsTo === carbs)
			note(
				notes,
				'Fuel: your carb rate is already at the lowest step; train your gut or try other products.',
				'carbsAtLowest'
			);
	} else if (trouble) {
		note(
			notes,
			'Fuel: stomach trouble with little taken in, so the carb rate stays; test other products in training.',
			'stomachLittleTaken'
		);
	} else if (f.stomach === 'none' && f.carbs === 'all' && carbs < 1) {
		carbsTo = round3(clamp(carbs + CB.carbsStepUp, CB.carbsFactorMin, CB.carbsFactorMax));
		carbsReason = `No stomach trouble with the full plan: carbs per hour ${pct(carbsTo - carbs)} back up.`;
		carbsKey = key('carbsUp', { pct: pctN(carbsTo - carbs) });
	}
	if (carbsTo !== carbs) {
		suggestions.push({
			key: 'carbs',
			field: 'carbsFactor',
			from: carbs,
			to: carbsTo,
			implied: carbsTo,
			reason: carbsReason,
			...(carbsKey ? { reasonKey: carbsKey } : {})
		});
	}

	const fluid = fluidFactorOf(athlete);
	const cond: Conditions = setup.conditions ?? config.conditions.default;
	const hottest = Math.max(cond.tempC, cond.runTempC ?? cond.tempC);
	const hot = hottest >= CB.fluidHotC;
	let fluidTo = fluid;
	let fluidReason = '';
	let fluidKey: Key<CalibrationReasonKey> | undefined;
	if (f.fluid === 'more' && hot) {
		fluidTo = round3(clamp(fluid + CB.fluidStep, CB.fluidFactorMin, CB.fluidFactorMax));
		if (
			fluidRateMlPerH(athlete.sweatLPerH, hottest, fluidTo) <=
			fluidRateMlPerH(athlete.sweatLPerH, hottest, fluid)
		) {
			fluidTo = fluid;
			note(
				notes,
				'Fuel: you drank more than planned in the heat, but your plan already drinks your full sweat rate (or 800 ml/h); measure your sweat rate in the heat.',
				'fluidAtMax'
			);
		} else {
			fluidReason = `You drank more than planned at ${Math.round(hottest)} °C: ${pct(fluidTo - fluid)} more fluid per hour in the heat (never above your sweat rate).`;
			fluidKey = key('fluidUp', { tempC: Math.round(hottest), pct: pctN(fluidTo - fluid) });
		}
	} else if (f.fluid === 'more') {
		note(
			notes,
			'Fuel: you drank more than planned in mild weather, so fluid stays as planned.',
			'fluidMild'
		);
	} else if (f.fluid === 'less' && !hot && fluid > 1) {
		fluidTo = round3(Math.max(1, fluid - CB.fluidStep));
		fluidReason = `You drank less than planned in mild weather: fluid per hour ${pct(fluidTo - fluid)} back down.`;
		fluidKey = key('fluidDown', { pct: pctN(fluidTo - fluid) });
	}
	if (fluidTo !== fluid) {
		suggestions.push({
			key: 'fluid',
			field: 'fluidFactor',
			from: fluid,
			to: fluidTo,
			implied: fluidTo,
			reason: fluidReason,
			...(fluidKey ? { reasonKey: fluidKey } : {})
		});
	}
}

/**
 * Per-km run pace → extra hold back for the next run (`runHoldBack`). A fade after over-paced
 * climbs, after a too-fast first block, or a strong fade (≥ 6% slower than planned after the fade
 * km) adds one step; a milder fade half a step. A run without a fade whose last block was on or
 * faster than plan relaxes an earlier hold back. Needs the per-km paces of a full plan.
 */
function runSplitSuggestion(
	plan: Prediction | RacePlan,
	athlete: AthleteInputs,
	actual: ActualRace,
	review: RaceReview,
	suggestions: CalibrationSuggestion[],
	notes: Notes
): void {
	if (!isFull(plan) || !plan.run.blocks.length) return;
	const kmPaces = actual.run.kmPaces;
	if (kmPaces.length < 4) return;
	const blocks = plan.run.blocks;
	const plannedAt = (km: number) => {
		const m = (km + 0.5) * 1000;
		return (blocks.find((b) => m >= b.startM && m < b.endM) ?? blocks[blocks.length - 1])
			.paceSPerKm;
	};
	const current = runHoldBackOf(athlete);
	const fadeKm = review.runFadeFromKm;
	let to = current;
	let reason = '';
	let reasonKey: Key<CalibrationReasonKey> | undefined;
	if (fadeKm !== null) {
		let ratio = 0;
		for (let k = fadeKm - 1; k < kmPaces.length; k++) ratio += kmPaces[k] / plannedAt(k);
		const fade = ratio / (kmPaces.length - fadeKm + 1) - 1;
		const overpaced =
			review.climbsOverCap !== null && review.climbsOverCap > RV.climbOverCapTolerance;
		const first = review.runBlocks[0];
		const fastStart =
			first?.actualPaceSPerKm != null &&
			first.actualPaceSPerKm < first.plannedPaceSPerKm * (1 - CB.fastStartFraction);
		const strong = fade >= CB.fadeStrongFraction;
		const step = strong || overpaced || fastStart ? CB.holdBackStep : CB.holdBackMildStep;
		to = round3(clamp(current + step, 0, CB.holdBackMax));
		const cause = overpaced
			? 'after climbs over the cap'
			: fastStart
				? 'after a fast first block'
				: '';
		reason = `Your run faded from km ${fadeKm}${cause ? ` ${cause}` : ''} (${pct(fade)} slower than planned): hold back longer and easier early on.`;
		reasonKey = key('runFaded', {
			km: fadeKm,
			cause: overpaced ? 'climbs' : fastStart ? 'fastStart' : 'none',
			pct: pctN(fade)
		});
		if (to === current)
			note(
				notes,
				'Run: you faded again, but the hold back is already at its most conservative.',
				'holdBackAtMax'
			);
	} else if (current > 0) {
		const last = review.runBlocks[review.runBlocks.length - 1];
		if (last?.deltaSPerKm != null && last.deltaSPerKm <= 0) {
			to = round3(Math.max(0, current - CB.holdBackRelaxStep));
			reason = 'No fade and a strong finish: a little less hold back early on.';
			reasonKey = key('holdBackLess');
		}
	}
	if (to !== current) {
		suggestions.push({
			key: 'runSplit',
			field: 'runHoldBack',
			from: current,
			to,
			implied: to,
			reason,
			...(reasonKey ? { reasonKey } : {})
		});
	}
}

/**
 * FTP estimate for an athlete without an FTP whose race file has power: NP / an assumed race IF
 * (upper end for the distance, so the estimate errs low). Heart rate and speed alone are not
 * enough for a reliable FTP, so without power this is skipped with a note.
 */
function ftpSuggestion(
	bikeCourse: Course,
	setup: RaceSetup,
	athlete: AthleteInputs,
	actual: ActualRace,
	powerT: number,
	totalT: number,
	suggestions: CalibrationSuggestion[],
	notes: Notes
): void {
	if (athlete.ftpW !== null && athlete.ftpW > 0) return;
	const np = actual.bike.npW;
	const bikeS = actual.legs.bikeS ?? totalT;
	const coverage = totalT > 0 ? powerT / totalT : 0;
	if (!np || np <= 0 || coverage < CB.bikeMinPowerCoverage || bikeS < CB.ftpMinBikeS) {
		note(
			notes,
			'FTP: needs a race file with power; heart rate and speed alone cannot estimate it reliably.',
			'ftpNeedsPower'
		);
		return;
	}
	const cat = bikeCategory(setup.distanceType, setup.bikeM || bikeCourse.distanceM);
	const assumedIf = CB.ftpAssumedIf[cat];
	const implied = np / assumedIf;
	const [lo, hi] = CB.ftpEstimateBounds;
	const to = Math.round(clamp(implied, lo, hi) / 5) * 5;
	suggestions.push({
		key: 'ftp',
		field: 'ftpW',
		from: null,
		to,
		implied: Math.round(implied),
		reason: `Estimate: NP ${Math.round(np)} W at an assumed race intensity of ${assumedIf.toFixed(2)} × FTP. Confirm it with an FTP test.`,
		reasonKey: key('ftpEstimate', { np: Math.round(np), if: assumedIf })
	});
}
