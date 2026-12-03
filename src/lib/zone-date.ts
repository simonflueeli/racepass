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
