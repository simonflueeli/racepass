/**
 * Calibration gate: the mockup example (IRONMAN 70.3 Rapperswil-Jona style course, FTP 280 W,
 * swim 1:50/100 m, run threshold 4:25/km) must reproduce the mockup numbers.
 */
import { describe, expect, it } from 'vitest';
import { ENGINE_VERSION, buildPlan, predict } from './index';
import { mockupAthlete, mockupCourse, mockupSetup } from './__fixtures__/helpers';

const hms = (h: number, m: number, s = 0) => h * 3600 + m * 60 + s;

describe('calibration gate (mockup example)', () => {
	const course = mockupCourse();
	const plan = buildPlan(course, mockupSetup, mockupAthlete);

	it('uses engine 1.0.0', () => {
		expect(plan.engineVersion).toBe('1.0.0');
		expect(ENGINE_VERSION).toBe('1.0.0');
	});

	it('total 4:56:00 ± 2 min, range around it', () => {
		expect(Math.abs(plan.totalS - hms(4, 56))).toBeLessThanOrEqual(120);
		expect(plan.rangeS[0]).toBeLessThan(plan.totalS);
		expect(plan.rangeS[1]).toBeGreaterThan(plan.totalS);
		expect(plan.totalS).toBe(plan.swimS + plan.t1S + plan.bikeS + plan.t2S + plan.runS);
	});

	it('legs: swim 0:35 ± 1 min, T1 4:00, bike 2:32 ± 4 min, T2 2:30, run 1:42:20 ± 2 min', () => {
		expect(Math.abs(plan.swimS - hms(0, 35))).toBeLessThanOrEqual(60);
		expect(plan.t1S).toBe(240);
		expect(Math.abs(plan.bikeS - hms(2, 32))).toBeLessThanOrEqual(240);
		expect(plan.t2S).toBe(150);
		expect(Math.abs(plan.runS - hms(1, 42, 20))).toBeLessThanOrEqual(120);
		expect(plan.swim.paceSPer100m).toBe(111);
	});

	it('bike: avg 205 W ± 8, IF 0.76 ± 0.03, climb caps 250 W ± 10', () => {
		expect(Math.abs(plan.bike.avgW! - 205)).toBeLessThanOrEqual(8);
		expect(Math.abs(plan.bike.intensityFactor! - 0.76)).toBeLessThanOrEqual(0.03 + 1e-9);
		const caps = plan.bike.sections.filter((s) => s.kind === 'climb').map((s) => s.capW!);
		expect(caps.length).toBe(4);
		for (const c of caps) expect(Math.abs(c - 250)).toBeLessThanOrEqual(10);
		const flat = plan.bike.sections.find((s) => s.label === 'Flat')!;
		expect(Math.abs(flat.targetW! - 210)).toBeLessThanOrEqual(5);
	});

	it('run blocks 4:58 / 4:50 / 4:42 per km ± 5 s at km 5 and 16', () => {
		const [a, b, c] = plan.run.blocks;
		expect([a.label, b.label, c.label]).toEqual(['hold back', 'lock in', 'empty it']);
		expect([a.endM, b.endM, c.endM]).toEqual([5000, 16000, 21100]);
		expect(Math.abs(a.paceSPerKm - 298)).toBeLessThanOrEqual(5);
		expect(Math.abs(b.paceSPerKm - 290)).toBeLessThanOrEqual(5);
		expect(Math.abs(c.paceSPerKm - 282)).toBeLessThanOrEqual(5);
		expect(Math.abs(plan.run.avgPaceSPerKm - 291)).toBeLessThanOrEqual(3);
	});

	it('fuel: 80 g carbs, 700 ml fluid, 700 mg sodium per hour', () => {
		expect(plan.fuel.carbsGPerH).toBe(80);
		expect(plan.fuel.fluidMlPerH).toBe(700);
		expect(plan.fuel.sodiumMgPerH).toBe(700);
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
