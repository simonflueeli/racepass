import { describe, expect, it } from 'vitest';
import { buildCheerIcs, escapeIcsText, foldLine } from './cheer-ics';
import { describeRace, describeTarget, formatLongDate } from './cheer-format';

const input = {
	slug: 'simon-ab12',
	displayName: 'Simon',
	raceName: 'IRONMAN 70.3, Rapperswil; Jona',
	date: '2027-06-14',
	spots: [
		{ label: 'Swim exit', note: 'By the lake, near transition', clockTime: '08:41' },
		{ label: 'Finish line', note: 'Be there by 12:50', clockTime: '13:02' }
	],
	now: new Date('2027-01-02T03:04:05Z')
};

describe('ics with a timezone', () => {
	const out = buildCheerIcs({ ...input, timezone: 'Europe/Zurich' });
	const lines = out.split('\r\n');
	it('emits TZID times, still without Z', () => {
		expect(lines).toContain('DTSTART;TZID=Europe/Zurich:20270614T084100');
		expect(lines).toContain('DTEND;TZID=Europe/Zurich:20270614T085600');
		expect(lines).toContain('X-WR-TIMEZONE:Europe/Zurich');
		expect(lines.some((l) => /^DTSTART:/.test(l))).toBe(false);
	});
	it('ignores a malformed zone and stays floating', () => {
		expect(buildCheerIcs({ ...input, timezone: 'bad zone;x' })).toContain(
			'DTSTART:20270614T084100'
		);
	});
});

describe('ics', () => {
	const ics = buildCheerIcs(input);
	const lines = ics.split('\r\n');

	it('uses CRLF everywhere and ends with a newline', () => {
		expect(ics.endsWith('\r\n')).toBe(true);
		expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
	});
	it('has a valid calendar structure with one VEVENT per spot', () => {
		expect(lines[0]).toBe('BEGIN:VCALENDAR');
		expect(lines).toContain('VERSION:2.0');
		expect(lines.filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(2);
		expect(lines.filter((l) => l === 'END:VEVENT')).toHaveLength(2);
		expect(lines[lines.length - 2]).toBe('END:VCALENDAR');
		const uids = lines.filter((l) => l.startsWith('UID:'));
		expect(new Set(uids).size).toBe(2);
		expect(lines).toContain('DTSTAMP:20270102T030405Z');
	});
	it('writes floating local times with no TZID or Z', () => {
		expect(lines).toContain('DTSTART:20270614T084100');
		expect(lines).toContain('DTEND:20270614T085600');
		expect(lines).toContain('DTSTART:20270614T130200');
		expect(ics).not.toContain('TZID');
	});
	it('escapes commas and semicolons and folds at 75 octets', () => {
		expect(escapeIcsText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
		for (const l of lines) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
		const unfolded = ics.replace(/\r\n /g, '');
		expect(unfolded).toContain('IRONMAN 70.3\\, Rapperswil\\; Jona');
	});
	it('folding never splits a multibyte character and round-trips', () => {
		const long = 'SUMMARY:' + 'é'.repeat(80);
		const folded = foldLine(long);
		for (const l of folded.split('\r\n'))
			expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
		expect(folded.replace(/\r\n /g, '')).toBe(long);
	});
	it('rolls over midnight', () => {
		const out = buildCheerIcs({
			...input,
			spots: [
				{ label: 'a', note: 'n', clockTime: '23:30' },
				{ label: 'b', note: 'n', clockTime: '00:20' }
			]
		});
		expect(out).toContain('DTSTART:20270615T002000');
	});
	it('needs a date', () => {
		expect(() => buildCheerIcs({ ...input, date: '' })).toThrow();
	});
});

describe('cheer copy', () => {
	it('formats dates and descriptions', () => {
		expect(formatLongDate('2027-06-14')).toBe('Monday 14 June');
		expect(formatLongDate('2027-06-14', true)).toBe('Monday 14 June 2027');
		expect(formatLongDate(null)).toBe('');
		expect(describeTarget(18000)).toBe('5 hours');
		expect(describeTarget(17100)).toBe('4:45');
		const d = { swimM: 1900, bikeM: 90000, runM: 21097 };
		expect(describeRace('Simon', d, 18000)).toBe(
			"1.9 km swim, 90 km bike, 21.1 km run. Simon is aiming to finish under 5 hours. Here's where and when to catch Simon."
		);
		expect(describeRace('Simon', d, null)).not.toContain('aiming');
	});
});
