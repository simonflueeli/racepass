import { describe, expect, it } from 'vitest';
import {
	MAX_AID_STATIONS,
	normalizeAidStations,
	sameAidStations,
	validateAidStations
} from './aid-stations';

const a = (atM: number, label = 'Aid', source: 'gpx' | 'user' = 'user') => ({ atM, label, source });

describe('validateAidStations', () => {
	it('accepts an empty list and sorted stations inside the course, including both ends', () => {
		expect(validateAidStations([], 90_000)).toBeNull();
		expect(validateAidStations([a(0), a(20_000), a(90_000)], 90_000)).toBeNull();
	});

	it('rejects stations outside the course', () => {
		expect(validateAidStations([a(90_001)], 90_000)).toMatch(/between 0 and 90 km/);
		expect(validateAidStations([a(-1)], 90_000)).toMatch(/between 0 and/);
		expect(validateAidStations([a(Number.NaN)], 90_000)).toMatch(/between 0 and/);
	});

	it('rejects unsorted lists and duplicate positions', () => {
		expect(validateAidStations([a(30_000), a(10_000)], 90_000)).toMatch(/sorted/);
		expect(validateAidStations([a(10_000), a(10_000)], 90_000)).toMatch(/km 10/);
	});

	it('rejects blank names and too many stations', () => {
		expect(validateAidStations([a(1000, '  ')], 90_000)).toMatch(/name/);
		const many = Array.from({ length: MAX_AID_STATIONS + 1 }, (_, i) => a(i * 10));
		expect(validateAidStations(many, 90_000)).toMatch(/at most/);
		expect(validateAidStations(many.slice(0, MAX_AID_STATIONS), 90_000)).toBeNull();
	});
});

describe('normalizeAidStations / sameAidStations', () => {
	it('rounds to metres, trims and sorts', () => {
		const out = normalizeAidStations([a(5000.4, ' B '), a(1000.6, 'A')]);
		expect(out.map((s) => [s.atM, s.label])).toEqual([
			[1001, 'A'],
			[5000, 'B']
		]);
		expect(validateAidStations(out, 90_000)).toBeNull();
	});

	it('compares lists by value', () => {
		expect(sameAidStations([a(1)], [a(1)])).toBe(true);
		expect(sameAidStations([a(1)], [a(2)])).toBe(false);
		expect(sameAidStations([a(1)], [a(1), a(2)])).toBe(false);
	});
});
