import { describe, expect, it } from 'vitest';
import { clockAdd } from './cheer';
import { analyzeCourse, buildPlan, parseGpx } from './index';
import {
	mockupAthlete,
	mockupCourse,
	mockupSetup,
	setupFor,
	simpleCourse
} from './__fixtures__/helpers';
import { makeLoopGpx } from './__fixtures__/synthetic';

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

describe('clockAdd', () => {
	it('adds race seconds to a start time and wraps past midnight', () => {
		expect(clockAdd('08:00', 0)).toBe('08:00');
		expect(clockAdd('08:00', 2109)).toBe('08:35');
		expect(clockAdd('07:30', 5 * 3600 + 59)).toBe('12:30');
		expect(clockAdd('22:15', 3 * 3600)).toBe('01:15');
		expect(clockAdd('6:05', 60)).toBe('06:06');
	});
});

describe('cheer spots (mockup)', () => {
	const plan = buildPlan(mockupCourse(), mockupSetup, mockupAthlete);
	const spots = plan.cheer;

	it('has the expected spots in order', () => {
		expect(spots.map((s) => s.label)).toEqual([
			'Swim exit',
			'Bike, end of loop 1',
			'Back in transition',
			'Run, lap 1',
			'Run, lap 2',
			'Finish line'
		]);
		for (let i = 1; i < spots.length; i++)
			expect(spots[i].raceS).toBeGreaterThan(spots[i - 1].raceS);
	});

	it('clock times are start time + race seconds', () => {
		for (const s of spots) expect(toMin(s.clockTime)).toBe(8 * 60 + Math.floor(s.raceS / 60));
		expect(spots[0].raceS).toBe(plan.swimS);
		expect(spots[2].raceS).toBe(plan.swimS + plan.t1S + plan.bikeS);
		expect(spots[5].raceS).toBe(plan.totalS);
	});

	it('bike loop 1 ends about halfway through the bike', () => {
		const t = spots[1].raceS - plan.swimS - plan.t1S;
		expect(t / plan.bikeS).toBeGreaterThan(0.45);
		expect(t / plan.bikeS).toBeLessThan(0.55);
	});

	it('finish note says to be there 12 min early', () => {
		const fin = spots[5];
		const m = /Be there by (\d\d:\d\d)/.exec(fin.note)!;
		expect(toMin(fin.clockTime) - toMin(m[1])).toBeGreaterThanOrEqual(11);
		expect(toMin(fin.clockTime) - toMin(m[1])).toBeLessThanOrEqual(13);
		expect(fin.clockTime).toMatch(/^1[23]:\d\d$/);
	});
});

describe('cheer spots (other shapes)', () => {
	it('one-loop olympic: no loop spot, a halfway run spot', () => {
		const p = buildPlan(simpleCourse(40), setupFor('olympic'), mockupAthlete);
		expect(p.cheer.map((s) => s.label)).toEqual([
			'Swim exit',
			'Back in transition',
			'Run, halfway',
			'Finish line'
		]);
	});

	it('uses run course laps when a run course is given', () => {
		const run = analyzeCourse(
			parseGpx(makeLoopGpx({ name: 'Run', loopKm: 7.033, loops: 3, eleAt: () => 410 }))
		);
		expect(run.loops).toBe(3);
		const p = buildPlan(mockupCourse(), mockupSetup, mockupAthlete, run);
		const labels = p.cheer.map((s) => s.label);
		expect(labels).toContain('Run, end of lap 1');
		expect(labels).toContain('Run, end of lap 2');
		expect(labels).not.toContain('Run, end of lap 3');
	});
});
