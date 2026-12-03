/**
 * M7 follow-ups: fuel learning (carbs/fluid factors), run hold back from a fade, FTP estimate.
 * Inputs are optional and bounded; absent (or default) values leave every output unchanged.
 */
import { describe, expect, it } from 'vitest';
import { buildPlan, calibrate, predict } from './index';
import { config } from './config';
import { mockupAthlete, mockupCourse, mockupSetup } from './__fixtures__/helpers';
import type { ActualRace, AthleteInputs, FuelReport, RacePlan, RaceSetup } from './types';

const course = mockupCourse();
const plan = buildPlan(course, mockupSetup, mockupAthlete);

function plannedKmPaces(p: RacePlan): number[] {
	const n = Math.floor(mockupSetup.runM / 1000);
	return Array.from({ length: n }, (_, i) => {
		const m = (i + 0.5) * 1000;
		return (p.run.blocks.find((b) => m >= b.startM && m < b.endM) ?? p.run.blocks.at(-1)!)
			.paceSPerKm;
	});
}

/** The race exactly as planned, with optional overrides. */
function asPlanned(
	p: RacePlan,
	o: {
		fuel?: FuelReport;
		kmPaces?: number[];
		blockPaces?: number[];
		w?: (s: RacePlan['bike']['sections'][number]) => number | null;
		npW?: number | null;
	} = {}
): ActualRace {
	const w = o.w ?? ((s) => (s.mode === 'cap' ? s.capW : s.targetW));
	return {
		source: 'fit',
		legs: { swimS: p.swimS, t1S: p.t1S, bikeS: p.bikeS, t2S: p.t2S, runS: p.runS },
		bike: {
			avgW: p.bike.avgW,
			npW: o.npW !== undefined ? o.npW : p.bike.npW,
			sections: p.bike.sections.map((s) => ({
				sectionIndex: s.sectionIndex,
				durationS: s.durationS,
				avgW: w(s),
				npW: w(s),
				speedKmh: s.speedKmh
			}))
		},
		run: {
			blocks: p.run.blocks.map((b, index) => {
				const pace = o.blockPaces?.[index] ?? b.paceSPerKm;
				return { index, paceSPerKm: pace, durationS: ((b.endM - b.startM) / 1000) * pace };
			}),
			kmPaces: o.kmPaces ?? plannedKmPaces(p)
		},
		hr: { swim: null, bike: null, run: null },
		fuel: o.fuel ?? null
	};
}

const fuel = (f: Partial<FuelReport>): FuelReport => ({
	carbs: null,
	fluid: null,
	stomach: null,
	...f
});
const find = (c: ReturnType<typeof calibrate>, key: string) =>
	c.suggestions.find((s) => s.key === key);

describe('optional learned inputs leave the default plan unchanged', () => {
	it('carbsFactor 1, fluidFactor 1, runHoldBack 0 give identical outputs', () => {
		const same = buildPlan(course, mockupSetup, {
			...mockupAthlete,
			carbsFactor: 1,
			fluidFactor: 1,
			runHoldBack: 0
		});
		expect(same).toEqual(plan);
	});

	it('non-finite values fall back to the defaults', () => {
		const odd = buildPlan(course, mockupSetup, {
			...mockupAthlete,
			carbsFactor: Number.NaN,
			fluidFactor: Number.POSITIVE_INFINITY,
			runHoldBack: Number.NaN
		});
		expect(odd).toEqual(plan);
	});
});

describe('engine: carbsFactor and fluidFactor', () => {
	it('carbsFactor scales the carb rate (rounded to 5 g) and the planned bike carbs', () => {
		const lower = buildPlan(course, mockupSetup, { ...mockupAthlete, carbsFactor: 0.9 });
		expect(plan.fuel.carbsGPerH).toBe(80);
		// (80 g + the IF step of the 5 h target goal) × 0.9 ≈ 75
		expect(lower.fuel.carbsGPerH).toBe(75);
		const bikeCarbs = (p: RacePlan) =>
			p.fuel.items.filter((i) => i.leg === 'bike').reduce((s, i) => s + i.carbsG, 0);
		expect(bikeCarbs(lower)).toBeLessThan(bikeCarbs(plan));
		// Times never depend on fuel.
		expect(lower.totalS).toBe(plan.totalS);
	});

	it('carbsFactor is clamped to its bounds (0.75–1)', () => {
		const tiny = buildPlan(course, mockupSetup, { ...mockupAthlete, carbsFactor: 0.2 });
		expect(tiny.fuel.carbsGPerH).toBe(60); // 80 × 0.75
		const big = buildPlan(course, mockupSetup, { ...mockupAthlete, carbsFactor: 1.5 });
		expect(big.fuel.carbsGPerH).toBe(80);
	});

	it('fluidFactor raises fluid but never above the sweat rate or 800 ml/h', () => {
		expect(plan.fuel.fluidMlPerH).toBe(700);
		const more = buildPlan(course, mockupSetup, { ...mockupAthlete, fluidFactor: 1.1 });
		expect(more.fuel.fluidMlPerH).toBe(800); // 900 × 0.8 × 1.1 = 792 → 800
		const max = buildPlan(course, mockupSetup, { ...mockupAthlete, fluidFactor: 9 });
		expect(max.fuel.fluidMlPerH).toBe(800);
		const lightSweater = { ...mockupAthlete, sweatLPerH: 0.6, fluidFactor: 1.25 };
		expect(buildPlan(course, mockupSetup, lightSweater).fuel.fluidMlPerH).toBe(600);
	});
});

describe('engine: runHoldBack', () => {
	it('slows and lengthens the hold-back block, other blocks keep their pace', () => {
		const held = buildPlan(course, mockupSetup, { ...mockupAthlete, runHoldBack: 0.03 });
		const [b0, b1, b2] = held.run.blocks;
		expect(plan.run.blocks[0].endM).toBe(5000);
		expect(b0.endM).toBe(6500); // 30% longer
		expect(b0.paceSPerKm).toBeGreaterThan(plan.run.blocks[0].paceSPerKm);
		// Same base pace; the block now starts later on the course, so grade shifts it by ≤ 2 s.
		expect(Math.abs(b1.paceSPerKm - plan.run.blocks[1].paceSPerKm)).toBeLessThanOrEqual(2);
		expect(b2).toEqual(plan.run.blocks[2]);
		expect(held.runS).toBeGreaterThan(plan.runS);
		expect(held.runS - plan.runS).toBeLessThan(120);
		// predict() and buildPlan() stay in step.
		expect(predict(course, mockupSetup, { ...mockupAthlete, runHoldBack: 0.03 }).totalS).toBe(
			held.totalS
		);
	});

	it('is clamped to 0–0.03', () => {
		const wild = predict(course, mockupSetup, { ...mockupAthlete, runHoldBack: 0.5 });
		const max = predict(course, mockupSetup, { ...mockupAthlete, runHoldBack: 0.03 });
		expect(wild.runS).toBe(max.runS);
		const neg = predict(course, mockupSetup, { ...mockupAthlete, runHoldBack: -1 });
		expect(neg.runS).toBe(plan.runS);
	});
});

describe('calibrate: fuel self-report', () => {
	it('bad stomach after taking in everything: carbs −10% with a gut-training note', () => {
		const c = calibrate(
			course,
			mockupSetup,
			mockupAthlete,
			plan,
			asPlanned(plan, { fuel: fuel({ carbs: 'all', stomach: 'bad' }) })
		);
		const s = find(c, 'carbs')!;
		expect(s).toMatchObject({ field: 'carbsFactor', from: 1, to: 0.9 });
		expect(s.reason).toMatch(/Train your gut/);
	});

	it('mild trouble after most of the plan: −5%; bounded at the minimum', () => {
		const mild = calibrate(
			course,
			mockupSetup,
			mockupAthlete,
			plan,
			asPlanned(plan, { fuel: fuel({ carbs: 'most', stomach: 'mild' }) })
		);
		expect(find(mild, 'carbs')?.to).toBe(0.95);
		const athlete = { ...mockupAthlete, carbsFactor: 0.8 };
		const p = buildPlan(course, mockupSetup, athlete);
		const low = calibrate(
			course,
			mockupSetup,
			athlete,
			p,
			asPlanned(p, { fuel: fuel({ carbs: 'all', stomach: 'bad' }) })
		);
		expect(find(low, 'carbs')?.to).toBe(config.calibration.carbsFactorMin);
		const floor = { ...mockupAthlete, carbsFactor: 0.75 };
		const pf = buildPlan(course, mockupSetup, floor);
		const atMin = calibrate(
			course,
			mockupSetup,
			floor,
			pf,
			asPlanned(pf, { fuel: fuel({ carbs: 'all', stomach: 'bad' }) })
		);
		expect(find(atMin, 'carbs')).toBeUndefined();
		expect(atMin.notes.join(' ')).toMatch(/lowest step/);
	});

	it('stomach trouble with little taken in: no change, a note', () => {
		const c = calibrate(
			course,
			mockupSetup,
			mockupAthlete,
			plan,
			asPlanned(plan, { fuel: fuel({ carbs: 'little', stomach: 'bad' }) })
		);
		expect(find(c, 'carbs')).toBeUndefined();
		expect(c.notes.join(' ')).toMatch(/carb rate stays/);
	});

	it('clean race with everything taken in moves a lowered factor back up, never above 1', () => {
		const athlete = { ...mockupAthlete, carbsFactor: 0.9 };
		const p = buildPlan(course, mockupSetup, athlete);
		const report = fuel({ carbs: 'all', stomach: 'none' });
		const c = calibrate(course, mockupSetup, athlete, p, asPlanned(p, { fuel: report }));
		expect(find(c, 'carbs')).toMatchObject({ from: 0.9, to: 0.95 });
		const def = calibrate(
			course,
			mockupSetup,
			mockupAthlete,
			plan,
			asPlanned(plan, { fuel: report })
		);
		expect(find(def, 'carbs')).toBeUndefined();
	});

	it('drank more in a hot race: fluid +10% when it raises the rate', () => {
		const hot: RaceSetup = {
			...mockupSetup,
			conditions: { tempC: 24, windMS: 0, windFromDeg: 0, runTempC: 25 }
		};
		const athlete: AthleteInputs = { ...mockupAthlete, sweatLPerH: 0.6 };
		const p = buildPlan(course, hot, athlete);
		const c = calibrate(course, hot, athlete, p, asPlanned(p, { fuel: fuel({ fluid: 'more' }) }));
		const s = find(c, 'fluid')!;
		expect(s).toMatchObject({ field: 'fluidFactor', from: 1, to: 1.1 });
		expect(s.reason).toMatch(/25 °C/);
		const next = buildPlan(course, hot, { ...athlete, fluidFactor: s.to });
		expect(next.fuel.fluidMlPerH).toBeGreaterThan(p.fuel.fluidMlPerH);
		expect(next.fuel.fluidMlPerH).toBeLessThanOrEqual(600);
	});

	it('drank more in the heat while already at the cap, or in mild weather: notes only', () => {
		const hot: RaceSetup = { ...mockupSetup, conditions: { tempC: 30, windMS: 0, windFromDeg: 0 } };
		const p = buildPlan(course, hot, mockupAthlete);
		const capped = calibrate(
			course,
			hot,
			mockupAthlete,
			p,
			asPlanned(p, { fuel: fuel({ fluid: 'more' }) })
		);
		expect(find(capped, 'fluid')).toBeUndefined();
		expect(capped.notes.join(' ')).toMatch(/sweat rate/);
		const mild = calibrate(
			course,
			mockupSetup,
			mockupAthlete,
			plan,
			asPlanned(plan, { fuel: fuel({ fluid: 'more' }) })
		);
		expect(find(mild, 'fluid')).toBeUndefined();
		expect(mild.notes.join(' ')).toMatch(/mild weather/);
	});

	it('no self-report: no fuel suggestions', () => {
		const c = calibrate(course, mockupSetup, mockupAthlete, plan, asPlanned(plan));
		expect(find(c, 'carbs')).toBeUndefined();
		expect(find(c, 'fluid')).toBeUndefined();
	});
});

describe('calibrate: run fade → hold back', () => {
	const planned = plannedKmPaces(plan);
	const fading = (factor: number) => planned.map((p, i) => (i >= 13 ? Math.round(p * factor) : p));

	it('as planned: no change', () => {
		const c = calibrate(course, mockupSetup, mockupAthlete, plan, asPlanned(plan));
		expect(find(c, 'runSplit')).toBeUndefined();
	});

	it('strong fade: one full step', () => {
		const c = calibrate(
			course,
			mockupSetup,
			mockupAthlete,
			plan,
			asPlanned(plan, { kmPaces: fading(1.1) })
		);
		const s = find(c, 'runSplit')!;
		expect(s).toMatchObject({ field: 'runHoldBack', from: 0, to: 0.01 });
		expect(s.reason).toMatch(/faded from km 14/);
	});

	it('mild fade: half a step; after over-paced climbs: a full step', () => {
		const mild = calibrate(
			course,
			mockupSetup,
			mockupAthlete,
			plan,
			asPlanned(plan, { kmPaces: fading(1.05) })
		);
		expect(find(mild, 'runSplit')?.to).toBe(0.005);
		const over = calibrate(
			course,
			mockupSetup,
			mockupAthlete,
			plan,
			asPlanned(plan, {
				kmPaces: fading(1.05),
				w: (s) => (s.mode === 'cap' ? (s.capW as number) * 1.08 : s.targetW)
			})
		);
		const s = find(over, 'runSplit')!;
		expect(s.to).toBe(0.01);
		expect(s.reason).toMatch(/climbs over the cap/);
	});

	it('mild fade after a fast first block: a full step', () => {
		const first = plan.run.blocks[0].paceSPerKm;
		const c = calibrate(
			course,
			mockupSetup,
			mockupAthlete,
			plan,
			asPlanned(plan, { kmPaces: fading(1.05), blockPaces: [Math.round(first * 0.95)] })
		);
		expect(find(c, 'runSplit')?.to).toBe(0.01);
	});

	it('bounded: at the maximum a further fade only adds a note', () => {
		const athlete = { ...mockupAthlete, runHoldBack: 0.03 };
		const p = buildPlan(course, mockupSetup, athlete);
		const pk = plannedKmPaces(p).map((x, i) => (i >= 13 ? Math.round(x * 1.1) : x));
		const c = calibrate(course, mockupSetup, athlete, p, asPlanned(p, { kmPaces: pk }));
		expect(find(c, 'runSplit')).toBeUndefined();
		expect(c.notes.join(' ')).toMatch(/most conservative/);
	});

	it('no fade and a strong finish relaxes an earlier hold back', () => {
		const athlete = { ...mockupAthlete, runHoldBack: 0.02 };
		const p = buildPlan(course, mockupSetup, athlete);
		const c = calibrate(course, mockupSetup, athlete, p, asPlanned(p));
		expect(find(c, 'runSplit')).toMatchObject({ from: 0.02, to: 0.015 });
	});

	it('free prediction or no per-km paces: skipped', () => {
		const c = calibrate(course, mockupSetup, mockupAthlete, plan, asPlanned(plan, { kmPaces: [] }));
		expect(find(c, 'runSplit')).toBeUndefined();
	});
});

describe('calibrate: FTP estimate without a power meter profile', () => {
	const noFtp: AthleteInputs = { ...mockupAthlete, ftpW: null };
	const p = buildPlan(course, mockupSetup, noFtp);

	it('power in the file but no FTP: NP / assumed IF, rounded to 5 W, labelled estimate', () => {
		const actual = asPlanned(p, { w: () => 195, npW: 203 });
		const c = calibrate(course, mockupSetup, noFtp, p, actual);
		const s = find(c, 'ftp')!;
		// 203 / 0.80 = 253.75 → 255
		expect(s).toMatchObject({ field: 'ftpW', from: null, to: 255, implied: 254 });
		expect(s.reason).toMatch(/^Estimate: NP 203 W/);
	});

	it('bounded to 100–450 W', () => {
		const c = calibrate(course, mockupSetup, noFtp, p, asPlanned(p, { w: () => 600, npW: 600 }));
		expect(find(c, 'ftp')?.to).toBe(450);
	});

	it('no power (heart rate and speed only): skipped with a note', () => {
		const c = calibrate(course, mockupSetup, noFtp, p, asPlanned(p, { w: () => null, npW: null }));
		expect(find(c, 'ftp')).toBeUndefined();
		expect(c.notes.join(' ')).toMatch(/FTP: needs a race file with power/);
	});

	it('athletes with an FTP get no estimate', () => {
		const c = calibrate(course, mockupSetup, mockupAthlete, plan, asPlanned(plan));
		expect(find(c, 'ftp')).toBeUndefined();
		expect(c.notes.join(' ')).not.toMatch(/FTP:/);
	});

	it('is deterministic', () => {
		const actual = asPlanned(p, {
			w: () => 195,
			npW: 203,
			fuel: fuel({ carbs: 'all', stomach: 'bad' }),
			kmPaces: plannedKmPaces(p).map((x, i) => (i >= 13 ? x + 30 : x))
		});
		expect(calibrate(course, mockupSetup, noFtp, p, actual)).toEqual(
			calibrate(course, mockupSetup, noFtp, p, actual)
		);
	});
});
