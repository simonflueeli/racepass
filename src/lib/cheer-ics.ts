/**
 * iCalendar (RFC 5545) builder for the public cheer link. Pure TypeScript.
 *
 * With a known race timezone, times are emitted as `DTSTART;TZID=<IANA zone>:local` (the wall clock
 * at the venue, so a viewer in another country sees the right moment). We deliberately do NOT
 * embed a VTIMEZONE block: Apple Calendar, Google Calendar and Outlook all resolve IANA TZIDs, and
 * an embedded block would need DST rules we do not ship. `X-WR-TIMEZONE` is added for Google.
 * Without a timezone, times are FLOATING local times (no TZID, no "Z").
 */
export interface IcsSpot {
	label: string;
	note: string;
	/** Local clock time "HH:MM". */
	clockTime: string;
}

export interface IcsInput {
	slug: string;
	displayName: string;
	raceName: string;
	/** Race date "YYYY-MM-DD". */
	date: string;
	/** IANA zone of the race; null/undefined emits floating times. */
	timezone?: string | null;
	spots: IcsSpot[];
	/** DTSTAMP, injectable for tests. */
	now?: Date;
	/** Event length in minutes. */
	durationMin?: number;
}

const enc = new TextEncoder();
const p2 = (n: number) => String(n).padStart(2, '0');

/** TEXT value escaping: backslash, semicolon, comma, newline. */
export function escapeIcsText(s: string): string {
	return s
		.replace(/\\/g, '\\\\')
		.replace(/;/g, '\\;')
		.replace(/,/g, '\\,')
		.replace(/\r\n|\r|\n/g, '\\n');
}

/** Folds a content line so no line exceeds 75 octets (continuations start with one space). */
export function foldLine(line: string): string {
	if (enc.encode(line).length <= 75) return line;
	const out: string[] = [];
	let cur = '';
	let curBytes = 0;
	for (const ch of line) {
		const b = enc.encode(ch).length;
		if (curBytes + b > 75) {
			out.push(cur);
			cur = ' ';
			curBytes = 1;
		}
		cur += ch;
		curBytes += b;
	}
	out.push(cur);
	return out.join('\r\n');
}

const stamp = (d: Date) =>
	`${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}T${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}${p2(d.getUTCSeconds())}Z`;

/** Floating local date-time (the Date is only used as a calendar calculator in UTC). */
const floating = (d: Date) =>
	`${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}T${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}00`;

export function buildCheerIcs(i: IcsInput): string {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(i.date);
	if (!m) throw new Error('A race date is required for a calendar file');
	const base = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
	const dur = (i.durationMin ?? 15) * 60_000;
	const dtstamp = stamp(i.now ?? new Date());
	const tz = i.timezone && /^[A-Za-z0-9_+\-/]+$/.test(i.timezone) ? i.timezone : null;
	const dtProp = (name: 'DTSTART' | 'DTEND', d: Date) =>
		`${name}${tz ? `;TZID=${tz}` : ''}:${floating(d)}`;

	const lines: string[] = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//Pacecard//Cheer link//EN',
		'CALSCALE:GREGORIAN',
		'METHOD:PUBLISH',
		`X-WR-CALNAME:${escapeIcsText(`Cheer for ${i.displayName} · ${i.raceName}`)}`
	];
	if (tz) lines.push(`X-WR-TIMEZONE:${tz}`);
	let dayOffset = 0;
	let prevMin = -1;
	i.spots.forEach((s, idx) => {
		const t = /^(\d{1,2}):(\d{2})/.exec(s.clockTime);
		if (!t) return;
		const min = Number(t[1]) * 60 + Number(t[2]);
		if (min < prevMin) dayOffset++; // the race ran past midnight
		prevMin = min;
		const start = new Date(base + dayOffset * 86_400_000 + min * 60_000);
		const end = new Date(start.getTime() + dur);
		lines.push(
			'BEGIN:VEVENT',
			`UID:${i.slug}-${idx + 1}@pacecard.app`,
			`DTSTAMP:${dtstamp}`,
			dtProp('DTSTART', start),
			dtProp('DTEND', end),
			`SUMMARY:${escapeIcsText(`Cheer for ${i.displayName}: ${s.label}`)}`,
			`DESCRIPTION:${escapeIcsText(`${s.note}. ${i.raceName}. Planned time from ${i.displayName}'s race plan, not live tracking.`)}`,
			'END:VEVENT'
		);
	});
	lines.push('END:VCALENDAR');
	return lines.map(foldLine).join('\r\n') + '\r\n';
}
