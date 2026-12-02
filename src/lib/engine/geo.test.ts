import { describe, expect, it } from 'vitest';
import { bearing, destination, haversine } from './geo';

describe('geo', () => {
	it('haversine: one degree of latitude is ~111.2 km', () => {
		expect(haversine(0, 0, 1, 0)).toBeCloseTo(111195, -1);
	});

	it('haversine: known city pair (Zurich – Rapperswil ≈ 26 km)', () => {
		const d = haversine(47.3769, 8.5417, 47.2267, 8.8184);
		expect(d).toBeGreaterThan(26000);
		expect(d).toBeLessThan(27000);
	});

	it('haversine is symmetric and zero for identical points', () => {
		expect(haversine(47.2, 8.8, 47.2, 8.8)).toBe(0);
		expect(haversine(47.2, 8.8, 47.3, 8.9)).toBeCloseTo(haversine(47.3, 8.9, 47.2, 8.8), 6);
	});

	it('bearing and destination round-trip', () => {
		expect(bearing(47, 8, 48, 8)).toBeCloseTo(0, 5);
		expect(bearing(47, 8, 47, 9)).toBeGreaterThan(89);
		const p = destination(47.23, 8.82, 135, 5000);
		expect(haversine(47.23, 8.82, p.lat, p.lon)).toBeCloseTo(5000, 3);
		expect(bearing(47.23, 8.82, p.lat, p.lon)).toBeCloseTo(135, 3);
	});
});
