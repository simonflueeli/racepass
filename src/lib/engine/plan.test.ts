import { describe, expect, it } from 'vitest';
import { analyzeCourse, buildPlan, parseGpx, predict, standardDistances } from './index';
import type { DistanceType, RacePlan } from './types';
import {
	mockupAthlete,
	mockupCourse,
	mockupSetup,
	setupFor,
	simpleCourse
} from './__fixtures__/helpers';
import { makeLoopGpx } from './__fixtures__/synthetic';

function assertNoNaN(value: unknown, path = 'plan'): void {
	if (typeof value === 'number') {
		expect(Number.isFinite(value), path).toBe(true);
	} else if (Array.isArray(value)) {
		value.forEach((v, i) => assertNoNaN(v, `${path}[${i}]`));
	} else if (value && typeof value === 'object') {
		for (const [k, v] of Object.entries(value)) assertNoNaN(v, `${path}.${k}`);
	}
}

const bikeKm: Record<DistanceType, number> = {
	sprint: 20,
	olympic: 40,
	'70.3': 90,
	full: 180,
	custom: 60
};

describe('standardDistances', () => {
	it('returns official distances and null for custom', () => {
		expect(standardDistances('sprint')).toEqual({ swimM: 750, bikeM: 20000, runM: 5000 });
		expect(standardDistances('olympic')).toEqual({ swimM: 1500, bikeM: 40000, runM: 10000 });
		expect(standardDistances('70.3')).toEqual({ swimM: 1900, bikeM: 90000, runM: 21100 });
		expect(standardDistances('full')).toEqual({ swimM: 3800, bikeM: 180000, runM: 42200 });
		expect(standardDistances('custom')).toBeNull();
	});
});

describe.each(['sprint', 'olympic', '70.3', 'full', 'custom'] as DistanceType[])(
	'every distance: %s',
	(type) => {
		const course = simpleCourse(bikeKm[type], type === 'full' ? 2 : 1);
		const setups = [
			setupFor(type),
			setupFor(type, { goal: { type: 'target', timeS: 3600 } }),
			setupFor(type, { conditions: { tempC: 32, windMS: 7, windFromDeg: 200 }, t1S: 100, t2S: 60 })
		];
		for (const [i, setup] of setups.entries()) {
			it(`setup ${i}: plan without NaN, predict == plan`, () => {
				for (const athlete of [
					mockupAthlete,
					{ ...mockupAthlete, ftpW: null, position: 'road' as const }
				]) {
					const plan: RacePlan = buildPlan(course, setup, athlete);
					assertNoNaN(plan);
					const p = predict(course, setup, athlete);
					expect(p.totalS).toBe(plan.totalS);
					expect(p.rangeS).toEqual(plan.rangeS);
					expect([p.swimS, p.t1S, p.bikeS, p.t2S, p.runS]).toEqual([
						plan.swimS,
						plan.t1S,
						plan.bikeS,
						plan.t2S,
						plan.runS
					]);
					expect(plan.totalS).toBe(plan.swimS + plan.t1S + plan.bikeS + plan.t2S + plan.runS);
					expect(plan.bike.sections.length).toBe(course.sections.length);
					expect(plan.run.blocks).toHaveLength(3);
					expect(plan.cheer.length).toBeGreaterThanOrEqual(4);
					expect(plan.fuel.items.length).toBeGreaterThan(2);
					const sectionSum = plan.bike.sections.reduce((a, s) => a + s.durationS, 0);
					expect(Math.abs(sectionSum - plan.bikeS)).toBeLessThanOrEqual(plan.bike.sections.length);
				}
			});
		}
	}
);

describe('plan behaviour', () => {
	it('heat slows the run; set transitions override defaults', () => {
		const cool = buildPlan(mockupCourse(), mockupSetup, mockupAthlete);
		const hot = buildPlan(
			mockupCourse(),
			{ ...mockupSetup, conditions: { tempC: 30, windMS: 0, windFromDeg: 0 }, t1S: 180 },
			mockupAthlete
		);
		expect(hot.runS).toBeGreaterThan(cool.runS);
		expect(hot.t1S).toBe(180);
	});

	it('runTempC drives the run heat penalty; tempC alone covers the whole race (1.1.0)', () => {
		const cool = buildPlan(mockupCourse(), mockupSetup, mockupAthlete);
		const hotRun = buildPlan(
			mockupCourse(),
			{ ...mockupSetup, conditions: { tempC: 20, windMS: 0, windFromDeg: 0, runTempC: 30 } },
			mockupAthlete
		);
		const allHot = buildPlan(
			mockupCourse(),
			{ ...mockupSetup, conditions: { tempC: 30, windMS: 0, windFromDeg: 0 } },
			mockupAthlete
		);
		const bothHot = buildPlan(
			mockupCourse(),
			{ ...mockupSetup, conditions: { tempC: 30, windMS: 0, windFromDeg: 0, runTempC: 30 } },
			mockupAthlete
		);
		// 10 °C above the threshold: +4% run pace.
		expect(hotRun.runS / cool.runS).toBeCloseTo(1.04, 2);
		expect(hotRun.bikeS).toBe(cool.bikeS);
		expect(allHot.runS).toBe(hotRun.runS);
		expect(bothHot.runS).toBe(allHot.runS);
	});

	it('heat raises the fluid rate up to the sweat rate and the cap (1.1.0)', () => {
		const at = (tempC: number, runTempC?: number) =>
			buildPlan(
				mockupCourse(),
				{ ...mockupSetup, conditions: { tempC, windMS: 0, windFromDeg: 0, runTempC } },
				mockupAthlete
			).fuel.fluidMlPerH;
		expect(at(20)).toBe(700);
		expect(at(15)).toBe(700);
		// 0.9 L/h × 1.3 × 0.8 = 936 → capped at 800 ml/h.
		expect(at(30)).toBe(800);
		// The hotter leg counts.
		expect(at(18, 30)).toBe(800);
	});

	it('a hilly run course is slower than a flat one', () => {
		const flat = analyzeCourse(
			parseGpx(makeLoopGpx({ name: 'Flat run', loopKm: 10.55, loops: 2, eleAt: () => 400 }))
		);
		const hilly = analyzeCourse(
			parseGpx(
				makeLoopGpx({
					name: 'Hilly run',
					loopKm: 10.55,
					loops: 2,
					eleAt: (x) => 400 + 40 * Math.sin((2 * Math.PI * x) / 10.55)
				})
			)
		);
		const a = predict(mockupCourse(), mockupSetup, mockupAthlete, flat);
		const b = predict(mockupCourse(), mockupSetup, mockupAthlete, hilly);
		const none = predict(mockupCourse(), mockupSetup, mockupAthlete);
		expect(a.runS).toBe(none.runS);
		expect(b.runS).toBeGreaterThan(a.runS);
	});

	it('is deterministic', () => {
		const a = buildPlan(mockupCourse(), mockupSetup, mockupAthlete);
		const b = buildPlan(mockupCourse(), mockupSetup, mockupAthlete);
		expect(JSON.stringify(a)).toBe(JSON.stringify(b));
	});

	it('rejects nonsense inputs with clear errors', () => {
		expect(() =>
			predict(mockupCourse(), mockupSetup, { ...mockupAthlete, runThresholdSPerKm: 0 })
		).toThrow(/Run threshold/);
		expect(() =>
			predict(mockupCourse(), mockupSetup, { ...mockupAthlete, swimPaceSPer100m: NaN })
		).toThrow(/Swim pace/);
		expect(() => predict(mockupCourse(), mockupSetup, { ...mockupAthlete, weightKg: -1 })).toThrow(
			/Weight/
		);
	});
});

describe('performance', () => {
	it('analyzeCourse + buildPlan for a 180 km course with 20k points under 200 ms', () => {
		const xml = makeLoopGpx({
			name: 'Perf 180',
			loopKm: 90,
			loops: 2,
			stepM: 9,
			eleAt: (x) => 400 + 80 * Math.sin((2 * Math.PI * x) / 30) + 10 * Math.sin(x * 3),
			waypoints: [
				{ loopKm: 30, name: 'Aid 1' },
				{ loopKm: 60, name: 'Aid 2' }
			]
		});
		const gpx = parseGpx(xml);
		expect(gpx.points.length).toBeGreaterThanOrEqual(20000);
		const setup = setupFor('full', { goal: { type: 'target', timeS: 9 * 3600 } });
		// Warm-up run (JIT), then measure the best of three.
		buildPlan(analyzeCourse(gpx), setup, mockupAthlete);
		let best = Infinity;
		for (let i = 0; i < 3; i++) {
			const t0 = performance.now();
			const c = analyzeCourse(gpx);
			buildPlan(c, setup, mockupAthlete);
			best = Math.min(best, performance.now() - t0);
		}
		expect(best).toBeLessThan(200);
	});
});
