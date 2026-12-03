/**
 * Copy helpers for the public cheer page (shared by the page, OG tags, .ics and tests). They use
 * the current locale (`#lib/i18n`), which the cheer page sets to the athlete's language.
 */
import { currentLocale, intlTag, m } from '#lib/i18n/index.ts';
import { formatPlain } from '#lib/format.ts';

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
	const locale = currentLocale();
	if (locale !== 'en') {
		// "Montag, 14. Juni" (2027)
		return d.toLocaleDateString(intlTag(locale), {
			timeZone: 'UTC',
			weekday: 'long',
			day: 'numeric',
			month: 'long',
			...(withYear ? { year: 'numeric' } : {})
		});
	}
	const base = `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
	return withYear ? `${base} ${d.getUTCFullYear()}` : base;
}

const km = (meters: number) => formatPlain(Number((meters / 1000).toFixed(1)));

/** "1.9 km swim, 90 km bike, 21.1 km run." */
export function describeDistances(d: { swimM: number; bikeM: number; runM: number }): string {
	return m.cheer_distances({ swim: km(d.swimM), bike: km(d.bikeM), run: km(d.runM) });
}

/** "5 hours" for a whole number of hours, else "4:45". */
export function describeTarget(targetS: number): string {
	const min = Math.round(targetS / 60);
	const h = Math.floor(min / 60);
	const mm = min % 60;
	if (mm === 0) return h === 1 ? m.cheer_hour({ h }) : m.cheer_hours({ h });
	return `${h}:${String(mm).padStart(2, '0')}`;
}

/** The one-line race description; the goal sentence appears only when a target was set. */
export function describeRace(
	name: string,
	d: { swimM: number; bikeM: number; runM: number },
	targetS: number | null
): string {
	const parts = [describeDistances(d)];
	if (targetS) parts.push(m.cheer_aiming({ name, target: describeTarget(targetS) }));
	parts.push(m.cheer_catch({ name }));
	return parts.join(' ');
}

/** What the owner's pages need to show the cheer controls. */
export interface CheerView {
	link: { slug: string; enabled: boolean; displayName: string; url: string } | null;
	/** First name suggested before the first enable. */
	defaultName: string;
}
