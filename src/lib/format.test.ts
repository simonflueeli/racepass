import { describe, expect, it } from 'vitest';
import {
	formatDate,
	formatDuration,
	formatHM,
	formatKm,
	formatMeters,
	formatPace,
	parseDuration,
	parseNumber
} from './format';

describe('formatDuration', () => {
	it('formats h:mm:ss', () => {
		expect(formatDuration(17760)).toBe('4:56:00');
		expect(formatDuration(2100)).toBe('0:35:00');
		expect(formatDuration(3661)).toBe('1:01:01');
	});
	it('formats m:ss', () => {
		expect(formatDuration(110, 'ms')).toBe('1:50');
		expect(formatDuration(3725, 'ms')).toBe('62:05');
	});
	it('rounds and guards', () => {
		expect(formatDuration(59.6)).toBe('0:01:00');
		expect(formatDuration(-1)).toBe('–');
		expect(formatDuration(NaN)).toBe('–');
	});
});

describe('formatHM', () => {
	it('rounds to the minute', () => {
		expect(formatHM(17400)).toBe('4:50');
		expect(formatHM(18240)).toBe('5:04');
		expect(formatHM(17789)).toBe('4:56');
	});
});

describe('parseDuration', () => {
	it('parses m:ss by default', () => {
		expect(parseDuration('1:50')).toBe(110);
		expect(parseDuration(' 4:25 ')).toBe(265);
	});
	it('parses h:mm when asked', () => {
		expect(parseDuration('5:00', { twoPart: 'hm' })).toBe(18000);
	});
	it('parses h:mm:ss', () => {
		expect(parseDuration('4:56:00')).toBe(17760);
		expect(parseDuration('4:56:00', { twoPart: 'hm' })).toBe(17760);
	});
	it('rejects bad input', () => {
		for (const bad of ['', 'abc', '1:5', '1:60', '1:2:3', '12', '-1:00', '1:50:60']) {
			expect(parseDuration(bad)).toBeNull();
		}
	});
	it('round-trips with formatPace', () => {
		expect(formatPace(parseDuration('4:25')!)).toBe('4:25');
	});
});

describe('parseNumber', () => {
	it('accepts dot and comma decimals', () => {
		expect(parseNumber('0.9')).toBe(0.9);
		expect(parseNumber('0,9')).toBe(0.9);
		expect(parseNumber('74')).toBe(74);
	});
	it('rejects junk', () => {
		for (const bad of ['', 'x', '1e3', '-3', '1.2.3']) expect(parseNumber(bad)).toBeNull();
	});
});

describe('distance formatting', () => {
	it('formats km and metres', () => {
		expect(formatKm(90200)).toBe('90.2');
		expect(formatKm(21097.5, 2)).toBe('21.10');
		expect(formatMeters(1082.4)).toBe('1,082');
		expect(formatMeters(12)).toBe('12');
	});
});

describe('formatDate', () => {
	it('formats ISO dates', () => {
		expect(formatDate('2027-06-14')).toBe('14 Jun 2027');
		expect(formatDate('2027-06-14', false)).toBe('14 Jun');
		expect(formatDate('')).toBe('');
		expect(formatDate('2027-13-01')).toBe('');
	});
});
