/**
 * Calibration gate for the mockup example (70.3 on a Rapperswil-like 2-loop course, FTP 280 W,
 * 74 kg, TT bike, swim 1:50/100 m, run threshold 4:25/km, goal: under 5 hours).
 *
 * The mockup was illustrative. Its bike numbers are not physically consistent: 17.8 km/h on a 6%
 * climb at 250 W needs about 280 W for an 83 kg rider + bike, and its section splits do not add up
 * to its 2:32:10 bike time (the 6 km run-in would be ~78 km/h). Product decision (M1 review):
 * real-world accuracy wins. So this gate checks what the product promises (power targets, run and
 * swim pacing, fuel rates) against the mockup, while the bike time comes from physics with typical
 * age-group values (CdA 0.24 m², Crr 0.004) and the total only has to be in a plausibility band.
 */
import { describe, expect, it } from 'vitest';
import { ENGINE_VERSION, buildPlan, predict } from './index';
import { mockupAthlete, mockupCourse, mockupSetup, setupFor } from './__fixtures__/helpers';

const hms = (h: number, m: number, s = 0) => h * 3600 + m * 60 + s;

describe('calibration gate (mockup example, physics-based bike)', () => {
	const course = mockupCourse();
	const plan = buildPlan(course, mockupSetup, mockupAthlete);

	it('uses engine 1.0.1', () => {
		expect(plan.engineVersion).toBe('1.0.1');
		expect(ENGINE_VERSION).toBe('1.0.1');
	});

	it('total is plausible: 4:54:00 – 5:06:00, legs add up, range around it', () => {
		expect(plan.totalS).toBeGreaterThanOrEqual(hms(4, 54));
		expect(plan.totalS).toBeLessThanOrEqual(hms(5, 6));
		expect(plan.totalS).toBe(plan.swimS + plan.t1S + plan.bikeS + plan.t2S + plan.runS);
		expect(plan.rangeS[0]).toBeLessThan(plan.totalS);
		expect(plan.rangeS[1]).toBeGreaterThan(plan.totalS);
	});

	it('swim 0:35 ± 1 min at 1:51/100 m; transitions 4:00 / 2:30', () => {
		expect(Math.abs(plan.swimS - hms(0, 35))).toBeLessThanOrEqual(60);
		expect(plan.swim.paceSPer100m).toBe(111);
		expect(plan.t1S).toBe(240);
		expect(plan.t2S).toBe(150);
	});

	it('bike power: avg 205 W ± 8, flat target 210 ± 10, climb caps 250 ± 10, IF 0.73–0.79', () => {
		expect(Math.abs(plan.bike.avgW! - 205)).toBeLessThanOrEqual(8);
		const flat = plan.bike.sections.find((s) => s.label === 'Flat')!;
		expect(Math.abs(flat.targetW! - 210)).toBeLessThanOrEqual(10);
		const caps = plan.bike.sections.filter((s) => s.kind === 'climb').map((s) => s.capW!);
		expect(caps.length).toBe(4);
		for (const c of caps) expect(Math.abs(c - 250)).toBeLessThanOrEqual(10);
		expect(plan.bike.intensityFactor!).toBeGreaterThanOrEqual(0.73);
		expect(plan.bike.intensityFactor!).toBeLessThanOrEqual(0.79);
		expect(plan.bike.npW!).toBeGreaterThan(plan.bike.avgW!);
	});

	it('bike time is physics-derived and plausible for ~1,080 m of climbing (2:30–2:45)', () => {
		expect(plan.bikeS).toBeGreaterThanOrEqual(hms(2, 30));
		expect(plan.bikeS).toBeLessThanOrEqual(hms(2, 45));
	});

	it('run 1:42:20 ± 2 min; blocks 4:58 / 4:50 / 4:42 per km ± 5 s at km 5 and 16', () => {
		expect(Math.abs(plan.runS - hms(1, 42, 20))).toBeLessThanOrEqual(120);
		const [a, b, c] = plan.run.blocks;
		expect([a.label, b.label, c.label]).toEqual(['hold back', 'lock in', 'empty it']);
		expect([a.endM, b.endM, c.endM]).toEqual([5000, 16000, 21100]);
		expect(Math.abs(a.paceSPerKm - 298)).toBeLessThanOrEqual(5);
		expect(Math.abs(b.paceSPerKm - 290)).toBeLessThanOrEqual(5);
		expect(Math.abs(c.paceSPerKm - 282)).toBeLessThanOrEqual(5);
	});

	it('fuel per hour exactly 80 g carbs, 700 ml fluid, 700 mg sodium', () => {
		expect(plan.fuel.carbsGPerH).toBe(80);
		expect(plan.fuel.fluidMlPerH).toBe(700);
		expect(plan.fuel.sodiumMgPerH).toBe(700);
	});

	it('the sub-5 goal pushes the flats within safe limits; climb caps stay fixed', () => {
		const relaxed = buildPlan(
			course,
			setupFor('70.3', { goal: { type: 'target', timeS: hms(6, 0) } }),
			mockupAthlete
		);
		const flatOf = (p: typeof plan) => p.bike.sections.find((s) => s.label === 'Flat')!.targetW!;
		expect(flatOf(relaxed)).toBe(210);
		expect(flatOf(plan)).toBeGreaterThanOrEqual(flatOf(relaxed));
		expect(flatOf(plan)).toBeLessThanOrEqual(215);
		expect(plan.bike.sections.filter((s) => s.kind === 'climb').map((s) => s.capW)).toEqual(
			relaxed.bike.sections.filter((s) => s.kind === 'climb').map((s) => s.capW)
		);
		expect(plan.bikeS).toBeLessThanOrEqual(relaxed.bikeS);
	});

	it('predict() returns exactly the plan totals', () => {
		const p = predict(course, mockupSetup, mockupAthlete);
		expect(p).toEqual({
			engineVersion: plan.engineVersion,
			totalS: plan.totalS,
			rangeS: plan.rangeS,
			swimS: plan.swimS,
			t1S: plan.t1S,
			bikeS: plan.bikeS,
			t2S: plan.t2S,
			runS: plan.runS
		});
	});
});
