/** Copy helpers for the public cheer page (pure, shared by the page, OG tags and tests). */

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December'
];

/** "2027-06-14" -> "Monday 14 June" (with the year when `withYear`). Empty string if invalid. */
export function formatLongDate(iso: string | null, withYear = false): string {
	const m = iso ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null;
	if (!m) return '';
	const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
	if (Number.isNaN(d.getTime())) return '';
	const base = `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
	return withYear ? `${base} ${d.getUTCFullYear()}` : base;
}

const km = (m: number) => String(Number((m / 1000).toFixed(1)));

/** "1.9 km swim, 90 km bike, 21.1 km run." */
export function describeDistances(d: { swimM: number; bikeM: number; runM: number }): string {
	return `${km(d.swimM)} km swim, ${km(d.bikeM)} km bike, ${km(d.runM)} km run.`;
}

/** "5 hours" for a whole number of hours, else "4:45". */
export function describeTarget(targetS: number): string {
	const min = Math.round(targetS / 60);
	const h = Math.floor(min / 60);
	const m = min % 60;
	if (m === 0) return `${h} ${h === 1 ? 'hour' : 'hours'}`;
	return `${h}:${String(m).padStart(2, '0')}`;
}

/** The one-line race description; the goal sentence appears only when a target was set. */
export function describeRace(
	name: string,
	d: { swimM: number; bikeM: number; runM: number },
	targetS: number | null
): string {
	const parts = [describeDistances(d)];
	if (targetS) parts.push(`${name} is aiming to finish under ${describeTarget(targetS)}.`);
	parts.push(`Here's where and when to catch ${name}.`);
	return parts.join(' ');
}

/** What the owner's pages need to show the cheer controls. */
export interface CheerView {
	link: { slug: string; enabled: boolean; displayName: string; url: string } | null;
	/** First name suggested before the first enable. */
	defaultName: string;
}
