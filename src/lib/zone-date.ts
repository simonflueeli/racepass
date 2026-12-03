/** Date helpers for an IANA zone. Kept apart from the lookup so client code does not bundle its polygon data. */

/** True when the runtime knows this IANA zone. */
export function isValidTimezone(zone: string | null | undefined): zone is string {
	if (!zone) return false;
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: zone });
		return true;
	} catch {
		return false;
	}
}

/** Calendar date "YYYY-MM-DD" of `now` in the given zone (the runtime's local date when null). */
export function todayIn(zone: string | null | undefined, now: Date = new Date()): string {
	if (!isValidTimezone(zone)) {
		return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
	}
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone: zone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).formatToParts(now);
	const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
	return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Offset of `zone` from UTC at the instant `utcMs`, in ms (positive east of Greenwich). */
export function zoneOffsetMs(zone: string, utcMs: number): number {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone: zone,
		hourCycle: 'h23',
		year: 'numeric',
		month: 'numeric',
		day: 'numeric',
		hour: 'numeric',
		minute: 'numeric',
		second: 'numeric'
	}).formatToParts(new Date(utcMs));
	const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
	const asUtc = Date.UTC(
		get('year'),
		get('month') - 1,
		get('day'),
		get('hour'),
		get('minute'),
		get('second')
	);
	return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/**
 * UTC instant (ms) of a local wall-clock time "YYYY-MM-DD" + "HH:MM" in an IANA zone, DST-aware.
 * A time skipped by a spring-forward gap resolves to the instant one hour later on the wall clock
 * (as most calendars do); an ambiguous autumn time resolves to its first occurrence. Without a
 * valid zone the time is read as UTC. Null when the date or time is malformed.
 */
export function zonedTimeToUtc(
	date: string,
	time: string,
	zone: string | null | undefined
): number | null {
	const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
	const t = /^(\d{1,2}):(\d{2})$/.exec(time);
	if (!d || !t) return null;
	const wall = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));
	if (!Number.isFinite(wall)) return null;
	if (!isValidTimezone(zone)) return wall;
	// The offsets a day before and after cover both sides of any DST change that day.
	const day = 24 * 3600 * 1000;
	const before = zoneOffsetMs(zone, wall - day);
	const after = zoneOffsetMs(zone, wall + day);
	const candidates = [wall - before, wall - after].filter(
		(c) => c + zoneOffsetMs(zone, c) === wall
	);
	// Both fit in the repeated autumn hour: take the first occurrence.
	if (candidates.length) return Math.min(...candidates);
	// Spring-forward gap: no instant shows this wall time; use the pre-transition offset.
	return wall - before;
}
