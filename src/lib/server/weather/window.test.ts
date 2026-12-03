import { describe, expect, it } from 'vitest';
import { zonedTimeToUtc } from '#lib/zone-date.ts';
import type { Forecast, ForecastPoint } from '#lib/weather.ts';
import { compass, conditionsLine, formatSignedDuration } from '#lib/weather.ts';
import { deriveRaceWeather, toConditions, windowPoints } from './window.ts';

const H = 3600 * 1000;
const iso = (s: string) => Date.parse(s);

describe('zonedTimeToUtc (race start in the race zone)', () => {
	it('summer and winter time in Zurich', () => {
		expect(zonedTimeToUtc('2027-06-14', '07:00', 'Europe/Zurich')).toBe(
			iso('2027-06-14T05:00:00Z')
		);
		expect(zonedTimeToUtc('2027-01-10', '07:00', 'Europe/Zurich')).toBe(
			iso('2027-01-10T06:00:00Z')
		);
	});

	it('race on the DST change days (Europe: 28 Mar and 31 Oct 2027)', () => {
		// Spring forward at 02:00 → 03:00: a 07:00 start is already CEST (UTC+2).
		expect(zonedTimeToUtc('2027-03-28', '07:00', 'Europe/Zurich')).toBe(
			iso('2027-03-28T05:00:00Z')
		);
		// Fall back at 03:00 → 02:00: a 07:00 start is CET (UTC+1).
		expect(zonedTimeToUtc('2027-10-31', '07:00', 'Europe/Zurich')).toBe(
			iso('2027-10-31T06:00:00Z')
		);
		// Skipped wall time 02:30 resolves one hour later (03:30 CEST).
		expect(zonedTimeToUtc('2027-03-28', '02:30', 'Europe/Zurich')).toBe(
			iso('2027-03-28T01:30:00Z')
		);
		// Ambiguous 02:30 takes the first occurrence (CEST).
		expect(zonedTimeToUtc('2027-10-31', '02:30', 'Europe/Zurich')).toBe(
			iso('2027-10-31T00:30:00Z')
		);
	});

	it('western and southern hemisphere zones', () => {
		// Kona, no DST (UTC−10).
		expect(zonedTimeToUtc('2027-10-09', '06:25', 'Pacific/Honolulu')).toBe(
			iso('2027-10-09T16:25:00Z')
		);
		// New York on its spring-forward day (14 Mar 2027): EDT, UTC−4.
		expect(zonedTimeToUtc('2027-03-14', '07:00', 'America/New_York')).toBe(
			iso('2027-03-14T11:00:00Z')
		);
		// Sydney in January is AEDT (UTC+11): the start is the previous UTC day.
		expect(zonedTimeToUtc('2027-01-17', '06:00', 'Australia/Sydney')).toBe(
			iso('2027-01-16T19:00:00Z')
		);
	});

	it('falls back to UTC without a zone; null on bad input', () => {
		expect(zonedTimeToUtc('2027-06-14', '07:00', null)).toBe(iso('2027-06-14T07:00:00Z'));
		expect(zonedTimeToUtc('2027-06-14', '07:00', 'Not/AZone')).toBe(iso('2027-06-14T07:00:00Z'));
		expect(zonedTimeToUtc('14.06.2027', '07:00', 'Europe/Zurich')).toBeNull();
		expect(zonedTimeToUtc('2027-06-14', '7', 'Europe/Zurich')).toBeNull();
	});
});

function point(
	t: number,
	tempC: number,
	windMS = 0,
	windFromDeg = 0,
	extra: Partial<ForecastPoint> = {}
) {
	return {
		t,
		tempC,
		windMS,
		windFromDeg,
		precipMm: null,
		precipHours: null,
		precipProbability: null,
		symbol: null,
		...extra
	} satisfies ForecastPoint;
}

const start = iso('2027-06-14T05:00:00Z');
// 70.3-ish: swim 35 min, T1 4, bike 2:30, T2 2:30, run 1:45.
const legs = { swimS: 2100, t1S: 240, bikeS: 9000, t2S: 150, runS: 6300 };

function hourly(from: number, hours: number, f: (h: number) => Partial<ForecastPoint>): Forecast {
	const points: ForecastPoint[] = [];
	for (let h = 0; h <= hours; h++) {
		points.push({ ...point(from + h * H, 20), precipMm: 0, precipHours: 1, ...f(h) });
	}
	return { lat: 47, lon: 8, updatedAt: '2027-06-10T00:00:00Z', points };
}

describe('deriveRaceWeather', () => {
	it('averages temperature per leg with linear interpolation', () => {
		// Temperature rises 1 °C per hour from 15 °C at 04:00Z.
		const f = hourly(start - H, 12, (h) => ({ tempC: 15 + h }));
		const w = deriveRaceWeather(f, start, legs)!;
		// Swim 05:00–05:35 → 16 to 16.58, mean ≈ 16.3.
		expect(w.swim.tempC).toBeCloseTo(16.3, 1);
		// Bike 05:39–08:09 → mean at ~06:54 → 17.9.
		expect(w.bike.tempC).toBeCloseTo(17.9, 1);
		// Run 08:12–09:57 → mean at ~09:04.5 → 20.1.
		expect(w.run.tempC).toBeCloseTo(20.1, 1);
		expect(w.maxTempC).toBeCloseTo(21, 0);
		expect(w.finishMs).toBe(start + (2100 + 240 + 9000 + 150 + 6300) * 1000);
		expect(toConditions(w)).toEqual({
			tempC: w.bike.tempC,
			windMS: w.bike.windMS,
			windFromDeg: w.bike.windFromDeg,
			runTempC: w.run.tempC
		});
	});

	it('wind: mean speed, vector direction (350° and 10° average to north, not south)', () => {
		const f = hourly(start - H, 12, (h) => ({ windMS: 6, windFromDeg: h % 2 ? 350 : 10 }));
		const w = deriveRaceWeather(f, start, legs)!;
		expect(w.bike.windMS).toBeCloseTo(6, 0);
		expect(compass(w.bike.windFromDeg)).toBe('N');
	});

	it('works across 6-hourly steps and sums precipitation without double counting', () => {
		// 6-hourly with 3 mm per 6 h, plus probability (as in the `complete` product).
		const points = [0, 6, 12, 18].map((h) =>
			point(start - 2 * H + h * H, 25, 4, 225, {
				precipMm: 3,
				precipHours: 6,
				precipProbability: 20 + h
			})
		);
		const w = deriveRaceWeather({ lat: 0, lon: 0, updatedAt: null, points }, start, legs)!;
		const raceH = (2100 + 240 + 9000 + 150 + 6300) / 3600;
		expect(w.precipMm).toBeCloseTo((3 / 6) * raceH, 1);
		expect(w.precipProbability).toBe(26);
		expect(conditionsLine(w)).toBe('25 °C, 14 km/h from SW');
	});

	it('is null until the forecast covers the whole race', () => {
		const f = hourly(start - H, 3, () => ({}));
		expect(deriveRaceWeather(f, start, legs)).toBeNull();
		expect(
			deriveRaceWeather(
				hourly(start + H, 24, () => ({})),
				start,
				legs
			)
		).toBeNull();
	});

	it('windowPoints keeps the points around the race only', () => {
		const f = hourly(start - 10 * H, 30, () => ({}));
		const w = deriveRaceWeather(f, start, legs)!;
		const pts = windowPoints(f, w);
		expect(pts[0].t).toBeLessThan(start - H);
		expect(pts.at(-1)!.t).toBeGreaterThan(w.finishMs + H);
		expect(pts.length).toBeLessThan(f.points.length);
	});
});

describe('display helpers', () => {
	it('compass and signed durations', () => {
		expect(compass(225)).toBe('SW');
		expect(compass(-10)).toBe('N');
		expect(formatSignedDuration(250)).toBe('+4:10');
		expect(formatSignedDuration(-45)).toBe('−0:45');
		expect(formatSignedDuration(0)).toBe('±0:00');
	});
});
