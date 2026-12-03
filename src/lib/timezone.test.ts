import { describe, expect, it } from 'vitest';
import { timezoneFor } from './timezone';
import { isValidTimezone, todayIn } from './zone-date';

describe('timezoneFor', () => {
	it('finds the zone of known race venues', () => {
		expect(timezoneFor(47.2266, 8.8184)).toBe('Europe/Zurich'); // Rapperswil-Jona
		expect(timezoneFor(19.64, -155.99)).toBe('Pacific/Honolulu'); // Kona
		expect(timezoneFor(49.2, 11.09)).toBe('Europe/Berlin'); // Roth
		expect(timezoneFor(-33.87, 151.21)).toBe('Australia/Sydney');
	});
	it('returns null for invalid coordinates', () => {
		expect(timezoneFor(Number.NaN, 8)).toBeNull();
		expect(timezoneFor(95, 8)).toBeNull();
	});
});

describe('todayIn', () => {
	it('uses the date in the race zone, not the runtime zone', () => {
		const now = new Date('2027-01-01T20:00:00Z'); // already Jan 2 in Sydney, still Jan 1 in Zurich
		expect(todayIn('Australia/Sydney', now)).toBe('2027-01-02');
		expect(todayIn('Europe/Zurich', now)).toBe('2027-01-01');
		expect(todayIn('Pacific/Honolulu', now)).toBe('2027-01-01');
	});
	it('falls back to the local date for unknown zones', () => {
		expect(isValidTimezone('Nope/Zone')).toBe(false);
		expect(todayIn(null, new Date(2027, 0, 5, 12))).toBe('2027-01-05');
	});
});
