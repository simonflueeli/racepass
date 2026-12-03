import { describe, expect, it } from 'vitest';
import { daysUntil, initials, sampleElevation, sparkPath } from './spark';

describe('spark', () => {
	it('downsamples keeping first and last', () => {
		const p = Array.from({ length: 1000 }, (_, i) => ({ ele: i }));
		const s = sampleElevation(p, 10);
		expect(s).toHaveLength(10);
		expect(s[0]).toBe(0);
		expect(s[9]).toBe(999);
	});
	it('draws a flat line at mid height', () => {
		expect(sparkPath([5, 5, 5], 100, 20)).toBe('M0.0 10.0 L50.0 10.0 L100.0 10.0');
	});
	it('counts days', () => {
		expect(daysUntil('2027-01-10', new Date(2027, 0, 1))).toBe(9);
		expect(daysUntil('2026-12-31', new Date(2027, 0, 1))).toBe(-1);
		expect(daysUntil(null)).toBeNull();
	});
	it('counts days in the race timezone', () => {
		const now = new Date('2027-01-01T20:00:00Z'); // Jan 2 in Sydney, Jan 1 in Zurich
		expect(daysUntil('2027-01-10', now, 'Australia/Sydney')).toBe(8);
		expect(daysUntil('2027-01-10', now, 'Europe/Zurich')).toBe(9);
	});
	it('builds initials', () => {
		expect(initials('Sam Foster', 'x@y.z')).toBe('SF');
		expect(initials('', 'runner@y.z')).toBe('RU');
	});
});
