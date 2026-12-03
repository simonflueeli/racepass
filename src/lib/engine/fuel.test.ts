import { describe, expect, it } from 'vitest';
import { buildPlan } from './index';
import type { AthleteInputs, Course, RacePlan, RaceSetup } from './types';
import {
	mockupAthlete,
	mockupCourse,
	mockupSetup,
	setupFor,
	simpleCourse
} from './__fixtures__/helpers';
import { fluidRateMlPerH } from './fuel';

interface Case {
	name: string;
	course: Course;
	setup: RaceSetup;
	athlete: AthleteInputs;
}

const cases: Case[] = [
	{ name: 'mockup 70.3', course: mockupCourse(), setup: mockupSetup, athlete: mockupAthlete },
	{ name: 'full', course: simpleCourse(180, 2), setup: setupFor('full'), athlete: mockupAthlete },
	{ name: 'olympic', course: simpleCourse(40), setup: setupFor('olympic'), athlete: mockupAthlete },
	{ name: 'sprint', course: simpleCourse(20), setup: setupFor('sprint'), athlete: mockupAthlete },
	{
		name: '70.3 no FTP, salty, heavy sweater',
		course: mockupCourse(),
		setup: mockupSetup,
		athlete: { ...mockupAthlete, ftpW: null, salty: true, sweatLPerH: 1.6 }
	}
];

const bikeStart = (p: RacePlan) => p.swimS + p.t1S;
const runStart = (p: RacePlan) => p.swimS + p.t1S + p.bikeS + p.t2S;

describe.each(cases)('fuel rules: $name', ({ course, setup, athlete }) => {
	const plan = buildPlan(course, setup, athlete);
	const items = plan.fuel.items;
	const bike = items.filter((i) => i.leg === 'bike');
	const run = items.filter((i) => i.leg === 'run');
	const bikeH = plan.bikeS / 3600;

	it('items are sorted, typed and finite', () => {
		for (let i = 1; i < items.length; i++)
			expect(items[i].atS).toBeGreaterThanOrEqual(items[i - 1].atS);
		for (const it of items) {
			expect(Number.isFinite(it.atS + it.carbsG + it.caffeineMg + it.fluidMl)).toBe(true);
			if (it.leg === 'pre') {
				expect(it.atS).toBeLessThan(0);
				expect(it.atM).toBeNull();
			} else expect(it.atM).not.toBeNull();
			if (it.leg === 'bike') {
				expect(it.atS).toBeGreaterThanOrEqual(bikeStart(plan));
				expect(it.atS).toBeLessThanOrEqual(bikeStart(plan) + plan.bikeS);
			}
			if (it.leg === 'run') expect(it.atS).toBeGreaterThanOrEqual(runStart(plan));
		}
		expect(items.some((i) => i.what === 'Breakfast')).toBe(true);
	});

	it('never schedules eating on a climb', () => {
		for (const it of bike) {
			if (it.carbsG === 0 || it.aidStation) continue;
			const sec = course.sections.find((s) => it.atM! >= s.startM && it.atM! < s.endM);
			expect(sec?.kind, `${it.what} at km ${it.atM! / 1000}`).not.toBe('climb');
		}
	});

	it('first 10 min of the bike are water only (bike legs of 30 min or more)', () => {
		expect(bike.length).toBeGreaterThan(0);
		if (plan.bikeS < 1800) return;
		for (const it of bike) if (it.atS - bikeStart(plan) < 600) expect(it.carbsG).toBe(0);
	});

	it('fluid never exceeds the sweat rate', () => {
		expect(plan.fuel.fluidMlPerH).toBeLessThanOrEqual(athlete.sweatLPerH * 1000);
		const bikeFluid = bike.reduce((a, i) => a + i.fluidMl, 0);
		expect(bikeFluid / bikeH).toBeLessThanOrEqual(athlete.sweatLPerH * 1000);
		const runFluid = run.reduce((a, i) => a + i.fluidMl, 0);
		expect(runFluid / (plan.runS / 3600)).toBeLessThanOrEqual(athlete.sweatLPerH * 1000);
	});

	it('caffeine only late (last third of the bike, second half of the run)', () => {
		expect(run.length).toBeGreaterThan(0);
		for (const it of bike)
			if (it.caffeineMg > 0)
				expect(it.atS - bikeStart(plan)).toBeGreaterThanOrEqual((2 / 3) * plan.bikeS - 1);
		for (const it of run)
			if (it.caffeineMg > 0)
				expect(it.atS - runStart(plan)).toBeGreaterThanOrEqual(0.5 * plan.runS - 1);
	});

	it('solid food only before 65% of the bike', () => {
		expect(plan.bikeS).toBeGreaterThan(0);
		for (const it of bike)
			if (/Bar/.test(it.what))
				expect(it.atS - bikeStart(plan)).toBeLessThanOrEqual(0.65 * plan.bikeS);
	});

	it('bike carbs per hour hit the target within ±10%', () => {
		const carbs = bike.reduce((a, i) => a + i.carbsG, 0);
		const perH = carbs / bikeH;
		expect(perH).toBeGreaterThanOrEqual(plan.fuel.carbsGPerH * 0.9);
		expect(perH).toBeLessThanOrEqual(plan.fuel.carbsGPerH * 1.1);
	});

	it('sodium follows the salty flag', () => {
		expect(plan.fuel.sodiumMgPerH).toBe(athlete.salty ? 1000 : 700);
	});
});

describe('fuel: details', () => {
	const plan = buildPlan(mockupCourse(), mockupSetup, mockupAthlete);

	it('race morning: breakfast at −3:00 and a gel at −0:20 for a 70.3', () => {
		const pre = plan.fuel.items.filter((i) => i.leg === 'pre');
		expect(pre.map((i) => i.atS)).toEqual([-3 * 3600, -20 * 60]);
		expect(pre[1].carbsG).toBe(25);
	});

	it('uses the aid station for a bottle swap and puts cola in the last 20% of the run', () => {
		const swap = plan.fuel.items.find((i) => i.leg === 'bike' && i.aidStation && i.carbsG === 60);
		expect(swap).toBeDefined();
		expect(Math.round(swap!.atM! / 1000)).toBe(40);
		const cola = plan.fuel.items.find((i) => /Cola/.test(i.what))!;
		expect(cola.atM!).toBeGreaterThanOrEqual(0.78 * 21100);
		expect(plan.fuel.items.some((i) => i.leg === 'run' && i.caffeineMg === 75)).toBe(true);
	});

	it('fluid rate: 80% of sweat, at most 800 ml/h, rounded to 50 ml', () => {
		expect(fluidRateMlPerH(0.9)).toBe(700);
		expect(fluidRateMlPerH(0.5)).toBe(400);
		expect(fluidRateMlPerH(2)).toBe(800);
		expect(fluidRateMlPerH(0)).toBe(0);
	});

	it('fluid rate in heat: +3% sweat per °C above 20 °C, never above the sweat rate (1.1.0)', () => {
		expect(fluidRateMlPerH(0.5, 20)).toBe(400);
		// 0.5 × 1.15 × 0.8 = 460 → 450
		expect(fluidRateMlPerH(0.5, 25)).toBe(450);
		// 0.5 × 1.45 × 0.8 = 580, but never more than the entered 500 ml/h
		expect(fluidRateMlPerH(0.5, 35)).toBe(500);
		expect(fluidRateMlPerH(0.9, 10)).toBe(700);
	});

	it('sprint: no pre-start gel, short breakfast window', () => {
		const p = buildPlan(simpleCourse(20), setupFor('sprint'), mockupAthlete);
		const pre = p.fuel.items.filter((i) => i.leg === 'pre');
		expect(pre).toHaveLength(1);
		expect(pre[0].atS).toBe(-2 * 3600);
		expect(p.fuel.carbsGPerH).toBe(30);
	});
});
