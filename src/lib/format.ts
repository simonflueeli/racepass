/** Display formatting and parsing for the UI edge. The engine itself works in SI units. */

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

/** Metres as kilometres with `digits` decimals ("90.2"). Thousands are grouped ("1,234.5"). */
export function formatKm(m: number, digits = 1): string {
	return (m / 1000).toLocaleString('en-US', {
		minimumFractionDigits: digits,
		maximumFractionDigits: digits
	});
}

/** Whole metres with thousands grouping ("1,082"). */
export function formatMeters(m: number): string {
	return Math.round(m).toLocaleString('en-US', { maximumFractionDigits: 0 });
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2027-06-14" -> "14 Jun 2027" (or "14 Jun" with `withYear: false`). Empty string if invalid. */
export function formatDate(iso: string, withYear = true): string {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
	if (!m) return '';
	const month = MONTHS[Number(m[2]) - 1];
	if (!month) return '';
	const base = `${Number(m[3])} ${month}`;
	return withYear ? `${base} ${m[1]}` : base;
}
