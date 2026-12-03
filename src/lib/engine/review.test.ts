import { describe, expect, it } from 'vitest';
import { buildPlan, calibrate, predict, reviewRace } from './index';
import { sectionTimeAtPower } from './bike';
import { runFadeFromKm } from './review';
import { config } from './config';
import { mockupAthlete, mockupCourse, mockupSetup } from './__fixtures__/helpers';
import type { ActualRace, RacePlan } from './types';

const course = mockupCourse();
const plan = buildPlan(course, mockupSetup, mockupAthlete);
const cond = config.conditions.default;

/** Actual race where every section was ridden at `w(section)` with drag factor `k`. */
function actualFrom(
	p: RacePlan,
	opts: {
		k?: number;
		w?: (s: RacePlan['bike']['sections'][number]) => number | null;
		legs?: Partial<ActualRace['legs']>;
		kmPaces?: number[];
	} = {}
): ActualRace {
	const k = opts.k ?? 1;
	const w = opts.w ?? ((s) => (s.mode === 'cap' ? s.capW : s.mode === 'spin' ? 100 : s.targetW));
	const sections = p.bike.sections.map((s) => {
		const avgW = w(s);
		const durationS =
			avgW === null
				? s.durationS
				: sectionTimeAtPower(course, mockupAthlete, cond, s.startM, s.endM, avgW, k);
		return {
			sectionIndex: s.sectionIndex,
			durationS,
			avgW,
			npW: avgW,
			speedKmh: ((s.endM - s.startM) / durationS) * 3.6
		};
	});
	const bikeS = Math.round(sections.reduce((a, s) => a + s.durationS, 0));
	return {
		source: 'fit',
		legs: {
			swimS: p.swimS,
			t1S: p.t1S,
			bikeS,
			t2S: p.t2S,
			runS: p.runS,
			...opts.legs
		},
		bike: { avgW: p.bike.avgW, npW: p.bike.npW, sections },
		run: {
			blocks: p.run.blocks.map((b, index) => ({
				index,
				paceSPerKm: b.paceSPerKm,
				durationS: ((b.endM - b.startM) / 1000) * b.paceSPerKm
			})),
			kmPaces: opts.kmPaces ?? []
		},
		hr: { swim: null, bike: 140, run: 150 }
	};
}

describe('effective CdA factor (AthleteInputs.cdaFactor)', () => {
	it('omitted or 1 leaves the plan unchanged; > 1 slows the bike', () => {
		const one = buildPlan(course, mockupSetup, { ...mockupAthlete, cdaFactor: 1 });
		expect(one).toEqual(plan);
		const draggy = predict(course, mockupSetup, { ...mockupAthlete, cdaFactor: 1.1 });
		expect(draggy.bikeS).toBeGreaterThan(plan.bikeS + 60);
	});

	it('is clamped to the calibration bounds', () => {
		const wild = predict(course, mockupSetup, { ...mockupAthlete, cdaFactor: 5 });
		const max = predict(course, mockupSetup, {
			...mockupAthlete,
			cdaFactor: config.calibration.cdaMax
		});
		expect(wild.bikeS).toBe(max.bikeS);
	});
});

describe('calibrate: bike (implied CdA factor)', () => {
	it('recovers the drag factor of a synthetic ride and steps half way, bounded', () => {
		const actual = actualFrom(plan, { k: 1.1 });
		const c = calibrate(course, mockupSetup, mockupAthlete, plan, actual);
		const bike = c.suggestions.find((s) => s.key === 'bike')!;
		expect(bike.field).toBe('cdaFactor');
		expect(bike.implied).toBeCloseTo(1.1, 2);
		expect(bike.from).toBe(1);
		expect(bike.to).toBe(1.05);
		expect(bike.reason).toMatch(/slower than the model expected/);
	});

	it('large gaps are capped at the max step (0.06)', () => {
		const c = calibrate(course, mockupSetup, mockupAthlete, plan, actualFrom(plan, { k: 0.8 }));
		const bike = c.suggestions.find((s) => s.key === 'bike')!;
		expect(bike.implied).toBeCloseTo(0.8, 2);
		expect(bike.to).toBe(0.94);
	});

	it('starts from the current factor', () => {
		const athlete = { ...mockupAthlete, cdaFactor: 0.9 };
		const p = buildPlan(course, mockupSetup, athlete);
		const c = calibrate(course, mockupSetup, athlete, p, actualFrom(p, { k: 0.9 }));
		expect(c.suggestions.find((s) => s.key === 'bike')).toBeUndefined();
	});

	it('no suggestion without enough power data', () => {
		const actual = actualFrom(plan, { w: () => null });
		const c = calibrate(course, mockupSetup, mockupAthlete, plan, actual);
		expect(c.suggestions.find((s) => s.key === 'bike')).toBeUndefined();
		expect(c.notes.join(' ')).toMatch(/not enough power data/);
	});

	it('manual splits (no sections) give a note, not a suggestion', () => {
		const actual = { ...actualFrom(plan), bike: { avgW: null, npW: null, sections: [] } };
		const c = calibrate(course, mockupSetup, mockupAthlete, plan, actual);
		expect(c.notes.join(' ')).toMatch(/no section data/);
	});
});

describe('calibrate: swim and run', () => {
	it('swim 3 min faster than planned → pace down by at most 5 s/100 m', () => {
		const actual = actualFrom(plan, { legs: { swimS: plan.swimS - 180 } });
		const swim = calibrate(course, mockupSetup, mockupAthlete, plan, actual).suggestions.find(
			(s) => s.key === 'swim'
		)!;
		expect(swim.from).toBe(110);
		// implied: 111 × (2109 − 180) / 2109 − 1 ≈ 100.5 → half way ≈ 105.3 → 105
		expect(swim.to).toBe(105);
		expect(swim.reason).toBe('You swam 3:00 faster than planned.');
	});

	it('swim time that cannot fit the distance is ignored', () => {
		const actual = actualFrom(plan, { legs: { swimS: 300 } });
		const c = calibrate(course, mockupSetup, mockupAthlete, plan, actual);
		expect(c.suggestions.find((s) => s.key === 'swim')).toBeUndefined();
		expect(c.notes[0]).toMatch(/^Swim:/);
	});

	it('run faster than planned → threshold faster, capped at 3%', () => {
		const actual = actualFrom(plan, { legs: { runS: plan.runS - 600 } });
		const run = calibrate(course, mockupSetup, mockupAthlete, plan, actual).suggestions.find(
			(s) => s.key === 'run'
		)!;
		expect(run.from).toBe(265);
		expect(run.to).toBe(Math.round(265 - 265 * 0.03));
	});

	it('run slower after over-paced climbs: threshold kept, with a note', () => {
		const actual = actualFrom(plan, {
			w: (s) => (s.mode === 'cap' ? (s.capW as number) * 1.08 : (s.targetW ?? 100)),
			legs: { runS: plan.runS + 300 }
		});
		const c = calibrate(course, mockupSetup, mockupAthlete, plan, actual);
		expect(c.suggestions.find((s) => s.key === 'run')).toBeUndefined();
		expect(c.notes.join(' ')).toMatch(/over-paced climbs/);
	});

	it('run slower with even pacing → threshold slower', () => {
		const actual = actualFrom(plan, { legs: { runS: plan.runS + 300 } });
		const run = calibrate(course, mockupSetup, mockupAthlete, plan, actual).suggestions.find(
			(s) => s.key === 'run'
		)!;
		expect(run.to).toBeGreaterThan(265);
	});

	it('is deterministic', () => {
		const actual = actualFrom(plan, { k: 1.07, legs: { swimS: plan.swimS + 40 } });
		expect(calibrate(course, mockupSetup, mockupAthlete, plan, actual)).toEqual(
			calibrate(course, mockupSetup, mockupAthlete, plan, actual)
		);
	});
});

describe('reviewRace', () => {
	it('plan vs actual per leg; total only when every leg is known', () => {
		const actual = actualFrom(plan, { legs: { swimS: plan.swimS - 48, runS: plan.runS + 250 } });
		const r = reviewRace(plan, actual);
		expect(r.legs.map((l) => l.leg)).toEqual(['swim', 't1', 'bike', 't2', 'run']);
		expect(r.legs[0].deltaS).toBe(-48);
		expect(r.legs[4].deltaS).toBe(250);
		expect(r.actualS).toBe(r.legs.reduce((s, l) => s + (l.actualS as number), 0));
		expect(r.deltaS).toBe((r.actualS as number) - plan.totalS);
		const partial = reviewRace(plan, { ...actual, legs: { ...actual.legs, t1S: null } });
		expect(partial.actualS).toBeNull();
	});

	it('verdict: climbs over cap and minutes lost on the run', () => {
		const actual = actualFrom(plan, {
			w: (s) => (s.mode === 'cap' ? (s.capW as number) * 1.08 : (s.targetW ?? 100)),
			legs: { runS: plan.runS + 130 }
		});
		const r = reviewRace(plan, actual);
		expect(r.climbsOverCap).toBeCloseTo(0.08, 5);
		expect(r.headline).toBe('Bike: rode climbs 8% over cap, lost ~2 min on the run');
		const climb = r.bikeSections.find((s) => s.capW !== null)!;
		expect(climb.overCap).toBeCloseTo(0.08, 5);
		expect(climb.plannedW).toBe(climb.capW);
	});

	it('verdict: paced to plan, run on plan; swim and transitions lines', () => {
		const actual = actualFrom(plan, {
			legs: { swimS: plan.swimS - 48, t1S: plan.t1S + 41, t2S: plan.t2S + 14 }
		});
		const r = reviewRace(plan, actual);
		expect(r.headline).toBe('Bike: paced to plan, run on plan');
		expect(r.details).toContain('Swim 0:48 faster than plan.');
		expect(r.details).toContain('Transitions took 0:55 longer than planned.');
	});

	it('works with a free prediction and manual splits', () => {
		const pred = predict(course, mockupSetup, mockupAthlete);
		const actual: ActualRace = {
			source: 'manual',
			legs: { swimS: 2000, t1S: 250, bikeS: pred.bikeS + 200, t2S: 150, runS: pred.runS - 90 },
			bike: { avgW: null, npW: null, sections: [] },
			run: { blocks: [], kmPaces: [] },
			hr: { swim: null, bike: null, run: null }
		};
		const r = reviewRace(pred, actual);
		expect(r.bikeSections).toEqual([]);
		expect(r.headline).toBe('Bike: ~3 min slower than plan, gained ~2 min on the run');
	});

	it('fuel self-report adds advice lines', () => {
		const actual = {
			...actualFrom(plan),
			fuel: { carbs: 'half', fluid: 'less', stomach: 'bad' } as const
		};
		const r = reviewRace(plan, actual);
		expect(r.details.join(' ')).toMatch(/less than planned/);
		expect(r.details.join(' ')).toMatch(/Stomach trouble/);
	});

	it('run fade: from the first km that stays slower than planned', () => {
		const paces: number[] = Array.from({ length: 21 }, (_, i) => (i < 13 ? 290 : 320));
		expect(runFadeFromKm(paces, () => 291)).toBe(14);
		// One quick km inside the fade is allowed.
		paces[16] = 285;
		expect(runFadeFromKm(paces, () => 291)).toBe(14);
		expect(
			runFadeFromKm(
				paces.map(() => 290),
				() => 291
			)
		).toBeNull();
		const r = reviewRace(plan, actualFrom(plan, { kmPaces: paces.map((p) => p + 1) }));
		expect(r.runFadeFromKm).not.toBeNull();
		expect(r.details.join(' ')).toMatch(/faded from km/);
	});
});
