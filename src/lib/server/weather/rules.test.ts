import { describe, expect, it } from 'vitest';
import type { Prediction, RacePlan } from '#lib/engine-client.ts';
import {
	WEATHER,
	conditionsChanged,
	inApplyWindow,
	inLookahead,
	isMaterialChange,
	planDelta
} from './rules.ts';

const DAY = 24 * 3600 * 1000;

describe('windows', () => {
	it('looks 10 days ahead and applies from 7 days out', () => {
		const now = 0;
		expect(inLookahead(5 * DAY, now)).toBe(true);
		expect(inLookahead(10 * DAY, now)).toBe(true);
		expect(inLookahead(10 * DAY + 1, now)).toBe(false);
		expect(inLookahead(-1, now)).toBe(false);
		expect(inApplyWindow(7 * DAY, now)).toBe(true);
		expect(inApplyWindow(8 * DAY, now)).toBe(false);
	});
});

describe('conditionsChanged', () => {
	const base = { tempC: 24, windMS: 4, windFromDeg: 225, runTempC: 27 };
	it('defaults (no conditions yet) always count as changed', () => {
		expect(conditionsChanged(undefined, base)).toBe(true);
	});
	it('ignores forecast noise below the thresholds', () => {
		expect(conditionsChanged(base, { ...base, tempC: 24.6, windMS: 4.5, windFromDeg: 240 })).toBe(
			false
		);
	});
	it('reacts to temperature, run temperature, wind speed and direction', () => {
		expect(conditionsChanged(base, { ...base, tempC: 25 })).toBe(true);
		expect(conditionsChanged(base, { ...base, runTempC: 29 })).toBe(true);
		expect(conditionsChanged(base, { ...base, windMS: 5.2 })).toBe(true);
		expect(conditionsChanged(base, { ...base, windFromDeg: 270 })).toBe(true);
		// Direction across north: 350° vs 10° is only 20° apart.
		expect(conditionsChanged({ ...base, windFromDeg: 350 }, { ...base, windFromDeg: 10 })).toBe(
			false
		);
		// Direction is irrelevant in calm air.
		const calm = { ...base, windMS: 0.3 };
		expect(conditionsChanged(calm, { ...calm, windFromDeg: 90 })).toBe(false);
	});
});

const pred = (totalS: number): Prediction => ({
	engineVersion: 'x',
	totalS,
	rangeS: [totalS, totalS],
	swimS: 0,
	t1S: 0,
	bikeS: 0,
	t2S: 0,
	runS: 0
});
const plan = (totalS: number, fluid: number, carbs = 80) =>
	({
		...pred(totalS),
		bike: { avgW: 1, npW: 1, intensityFactor: 1, avgKmh: 1, sections: [] },
		run: { avgPaceSPerKm: 1, blocks: [] },
		swim: { paceSPer100m: 1 },
		fuel: { carbsGPerH: carbs, fluidMlPerH: fluid, sodiumMgPerH: 700, items: [] },
		cheer: []
	}) satisfies RacePlan;

describe('planDelta and the entitlement split', () => {
	it('paid: finish, fluid and carbs', () => {
		expect(planDelta(plan(18000, 700), plan(18250, 800, 85), true)).toEqual({
			finishS: 250,
			fluidMlPerH: 100,
			carbsGPerH: 5
		});
	});
	it('free: finish only, even if full plans were passed', () => {
		expect(planDelta(plan(18000, 700), plan(18250, 800), false)).toEqual({
			finishS: 250,
			fluidMlPerH: null,
			carbsGPerH: null
		});
		expect(planDelta(pred(18000), pred(17900), false).finishS).toBe(-100);
	});
	it('paid with a prediction on one side: finish only', () => {
		expect(planDelta(pred(18000), plan(18100, 800), true).fluidMlPerH).toBeNull();
	});
});

describe('isMaterialChange', () => {
	it('finish ≥ 3 min either way', () => {
		const d = { fluidMlPerH: null, carbsGPerH: null };
		expect(isMaterialChange({ ...d, finishS: WEATHER.materialFinishS })).toBe(true);
		expect(isMaterialChange({ ...d, finishS: -200 })).toBe(true);
		expect(isMaterialChange({ ...d, finishS: 179 })).toBe(false);
	});
	it('fluid ≥ 100 ml/h (paid only: free deltas carry no fluid)', () => {
		expect(isMaterialChange({ finishS: 30, fluidMlPerH: 100, carbsGPerH: 0 })).toBe(true);
		expect(isMaterialChange({ finishS: 30, fluidMlPerH: 50, carbsGPerH: 10 })).toBe(false);
		expect(isMaterialChange({ finishS: 30, fluidMlPerH: null, carbsGPerH: null })).toBe(false);
	});
});
