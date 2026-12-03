/**
 * Display formatting and parsing for the UI edge. The engine itself works in SI units.
 * Numbers and dates follow the current locale (`#lib/i18n`): "1,234.5" / "1.234,5",
 * "14 Jun 2027" / "14. Juni 2027". Clock-style times ("4:56:00", paces "4:25") are the same in
 * every locale. Pass `locale` to format for someone else (emails).
 */
import { currentLocale, intlTag, m, type Locale } from '#lib/i18n/index.ts';

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * Format seconds as `h:mm:ss` (style 'hms', default) or `m:ss` (style 'ms', minutes may exceed 59).
 * Rounds to whole seconds. Invalid or negative input gives an en dash.
 */
export function formatDuration(totalS: number, style: 'hms' | 'ms' = 'hms'): string {
	if (!Number.isFinite(totalS) || totalS < 0) return '–';
	const t = Math.round(totalS);
	const s = t % 60;
	if (style === 'ms') return `${Math.floor(t / 60)}:${pad2(s)}`;
	return `${Math.floor(t / 3600)}:${pad2(Math.floor((t % 3600) / 60))}:${pad2(s)}`;
}

/** `h:mm`, rounded to the nearest minute (used for ranges and target times). */
export function formatHM(totalS: number): string {
	if (!Number.isFinite(totalS) || totalS < 0) return '–';
	const m = Math.round(totalS / 60);
	return `${Math.floor(m / 60)}:${pad2(m % 60)}`;
}

/**
 * Parse "h:mm:ss" or a two-part value. Two parts are minutes:seconds by default ("1:50" = 110 s) or
 * hours:minutes with `twoPart: 'hm'` ("5:00" = 5 h). Returns seconds or null when invalid.
 */
export function parseDuration(input: string, opts: { twoPart?: 'ms' | 'hm' } = {}): number | null {
	const text = input.trim();
	let m = /^(\d{1,3}):([0-5]\d):([0-5]\d)$/.exec(text);
	if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
	m = /^(\d{1,3}):([0-5]\d)$/.exec(text);
	if (!m) return null;
	return opts.twoPart === 'hm'
		? Number(m[1]) * 3600 + Number(m[2]) * 60
		: Number(m[1]) * 60 + Number(m[2]);
}

/** Pace in seconds per unit as `m:ss` (e.g. 265 -> "4:25"). */
export function formatPace(sPerUnit: number): string {
	return formatDuration(sPerUnit, 'ms');
}

/** Parse a decimal number, accepting a comma as the decimal separator. */
export function parseNumber(input: string): number | null {
	const text = input.trim().replace(',', '.');
	if (!/^\d+(\.\d+)?$/.test(text)) return null;
	return Number(text);
}

/** A number with exactly `digits` decimals in the locale ("0.80" / "0,80"), grouped. */
export function formatDecimal(n: number, digits = 1, locale?: Locale): string {
	return n.toLocaleString(intlTag(locale), {
		minimumFractionDigits: digits,
		maximumFractionDigits: digits
	});
}

/** A number as short as possible, no grouping ("21.1", "90" / "21,1", "90"). */
export function formatPlain(n: number, maxDigits = 3, locale?: Locale): string {
	return n.toLocaleString(intlTag(locale), {
		maximumFractionDigits: maxDigits,
		useGrouping: false
	});
}

/** A whole number with thousands grouping ("1,082" / "1.082"). */
export function formatInt(n: number, locale?: Locale): string {
	return Math.round(n).toLocaleString(intlTag(locale), { maximumFractionDigits: 0 });
}

/** Metres as kilometres with `digits` decimals ("90.2" / "90,2"). Thousands are grouped. */
export function formatKm(m: number, digits = 1, locale?: Locale): string {
	return formatDecimal(m / 1000, digits, locale);
}

/** Whole metres with thousands grouping ("1,082" / "1.082"). */
export function formatMeters(m: number, locale?: Locale): string {
	return formatInt(m, locale);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Parts of an ISO date ("2027-06-14"), or null when invalid. */
export function isoParts(
	iso: string | null | undefined
): { y: number; m: number; d: number } | null {
	const r = iso ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null;
	if (!r) return null;
	const [y, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
	if (m < 1 || m > 12 || d < 1 || d > 31) return null;
	return { y, m, d };
}

/**
 * "2027-06-14" -> "14 Jun 2027" / "14. Juni 2027" (without the year with `withYear: false`).
 * Empty string if invalid.
 */
export function formatDate(iso: string, withYear = true, locale: Locale = currentLocale()): string {
	const p = isoParts(iso);
	if (!p) return '';
	if (locale === 'en') {
		const base = `${p.d} ${MONTHS[p.m - 1]}`;
		return withYear ? `${base} ${p.y}` : base;
	}
	return new Date(Date.UTC(p.y, p.m - 1, p.d)).toLocaleDateString(intlTag(locale), {
		timeZone: 'UTC',
		day: 'numeric',
		month: 'long',
		...(withYear ? { year: 'numeric' } : {})
	});
}

/** "70.3", "full", "custom distance" (en) / "70.3", "Langdistanz", "eigene Distanz" (de). */
export function distanceTypeLabel(t: string): string {
	if (t === 'sprint') return m.distance_sprint();
	if (t === 'olympic') return m.distance_olympic();
	if (t === 'full') return m.distance_full();
	if (t === 'custom') return m.distance_custom();
	return t;
}
