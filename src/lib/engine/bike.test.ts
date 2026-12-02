import { describe, expect, it } from 'vitest';
import { airDensity, normalizedPower, solveSpeed } from './bike';
import { config } from './config';
import { buildPlan } from './index';
import { mockupAthlete, mockupCourse, setupFor } from './__fixtures__/helpers';

const base = {
	powerW: 210,
	grade: 0,
	massKg: 83,
	cdaM2: config.bike.cdaM2.tt,
	rho: 1.16,
	headwindMS: 0
};
const kmh = (v: number) => v * 3.6;

describe('bike physics', () => {
	it('flat speed at 210 W in TT position is a plausible 36–41 km/h', () => {
		const v = kmh(solveSpeed(base));
		expect(v).toBeGreaterThan(36);
		expect(v).toBeLessThan(41);
	});

	it('more power → faster', () => {
		expect(solveSpeed({ ...base, powerW: 250 })).toBeGreaterThan(solveSpeed(base));
		expect(solveSpeed({ ...base, powerW: 150 })).toBeLessThan(solveSpeed(base));
	});

	it('climbs are slower, descents faster', () => {
		const climb = kmh(solveSpeed({ ...base, powerW: 250, grade: 0.06 }));
		expect(climb).toBeGreaterThan(14);
		expect(climb).toBeLessThan(19);
		expect(solveSpeed({ ...base, grade: -0.03 })).toBeGreaterThan(solveSpeed(base));
	});

	it('headwind slower, tailwind faster', () => {
		expect(solveSpeed({ ...base, headwindMS: 4 })).toBeLessThan(solveSpeed(base));
		expect(solveSpeed({ ...base, headwindMS: -4 })).toBeGreaterThan(solveSpeed(base));
	});

	it('road position slower than TT', () => {
		expect(solveSpeed({ ...base, cdaM2: config.bike.cdaM2.road })).toBeLessThan(solveSpeed(base));
	});

	it('heavier rider is slower uphill', () => {
		const g = { ...base, grade: 0.05 };
		expect(solveSpeed({ ...g, massKg: 95 })).toBeLessThan(solveSpeed(g));
	});

	it('speed is clamped on steep descents', () => {
		expect(solveSpeed({ ...base, grade: -0.15 })).toBeLessThanOrEqual(config.bike.maxSpeedMS);
	});

	it('air is thinner up high and in heat', () => {
		expect(airDensity(0, 15)).toBeCloseTo(1.225, 2);
		expect(airDensity(1500, 15)).toBeLessThan(airDensity(0, 15));
		expect(airDensity(0, 35)).toBeLessThan(airDensity(0, 15));
	});

	it('normalized power equals power when steady and exceeds average when variable', () => {
		expect(
			normalizedPower(Float64Array.from([200, 200]), Float64Array.from([600, 600]))
		).toBeCloseTo(200, 6);
		const np = normalizedPower(Float64Array.from([300, 100]), Float64Array.from([600, 600]));
		expect(np).toBeGreaterThan(200);
	});
});

describe('bike plan on the mockup course', () => {
	const course = mockupCourse();
	const plan = (
		over: Partial<typeof mockupAthlete> = {},
		cond?: { tempC: number; windMS: number; windFromDeg: number }
	) =>
		buildPlan(course, setupFor('70.3', cond ? { conditions: cond } : {}), {
			...mockupAthlete,
			...over
		});

	it('caps climbs, spins descents, steady elsewhere', () => {
		const p = plan();
		for (const s of p.bike.sections) {
			if (s.kind === 'climb') {
				expect(s.mode).toBe('cap');
				expect(s.capW).not.toBeNull();
				expect(s.targetW).toBeNull();
			} else if (s.kind === 'descent') {
				expect(s.mode).toBe('spin');
				expect(s.targetW).toBeNull();
			} else {
				expect(s.mode).toBe('steady');
				expect(s.targetW).not.toBeNull();
			}
			expect(s.cue.length).toBeGreaterThan(3);
		}
		const flat = p.bike.sections.find((s) => s.kind === 'flat')!;
		const climb = p.bike.sections.find((s) => s.kind === 'climb')!;
		const desc = p.bike.sections.find((s) => s.kind === 'descent')!;
		expect(climb.speedKmh).toBeLessThan(flat.speedKmh);
		expect(desc.speedKmh).toBeGreaterThan(flat.speedKmh);
		// Variable pacing: average below flat target, NP above average.
		expect(p.bike.avgW!).toBeLessThan(flat.targetW! + 5);
		expect(p.bike.npW!).toBeGreaterThan(p.bike.avgW!);
	});

	it('more FTP → faster; road slower than TT; headwind and heat slower', () => {
		const ref = plan().bikeS;
		expect(plan({ ftpW: 320 }).bikeS).toBeLessThan(ref);
		expect(plan({ position: 'road' }).bikeS).toBeGreaterThan(ref);
		expect(plan({}, { tempC: 20, windMS: 6, windFromDeg: 270 }).bikeS).toBeGreaterThan(ref);
	});

	it('finish_strong rides easier than the default target pacing', () => {
		const strong = buildPlan(course, setupFor('70.3'), mockupAthlete);
		const target = buildPlan(
			course,
			setupFor('70.3', { goal: { type: 'target', timeS: 4.5 * 3600 } }),
			mockupAthlete
		);
		expect(target.bikeS).toBeLessThan(strong.bikeS);
		expect(target.bike.avgW!).toBeGreaterThan(strong.bike.avgW!);
		// Safe limits: never above the configured upper end.
		const hiFlat = Math.round((280 * config.bike.intensity['70.3'][2]) / 5) * 5;
		const flatT = target.bike.sections.find((s) => s.kind === 'flat')!.targetW!;
		expect(flatT).toBeLessThanOrEqual(hiFlat);
	});

	it('without FTP: speed targets only, estimated power, said in the cues', () => {
		const p = plan({ ftpW: null });
		expect(p.bike.avgW).toBeNull();
		expect(p.bike.npW).toBeNull();
		expect(p.bike.intensityFactor).toBeNull();
		for (const s of p.bike.sections) {
			expect(s.targetW).toBeNull();
			expect(s.capW).toBeNull();
			expect(s.speedKmh).toBeGreaterThan(5);
			if (s.kind !== 'descent') expect(s.cue).toMatch(/No power meter: hold about \d+ km\/h/);
		}
		expect(p.bikeS).toBeGreaterThan(plan().bikeS); // conservative estimate
		expect(Number.isFinite(p.totalS)).toBe(true);
	});
});
