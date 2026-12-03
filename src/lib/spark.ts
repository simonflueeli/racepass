/** Elevation sparkline helpers. */
import { todayIn } from '#lib/zone-date.ts';

/** Downsample a profile to at most `n` elevations (metres). */
export function sampleElevation(profile: { ele: number }[], n = 80): number[] {
	if (profile.length === 0) return [];
	if (profile.length <= n) return profile.map((p) => p.ele);
	return Array.from(
		{ length: n },
		(_, i) => profile[Math.round((i * (profile.length - 1)) / (n - 1))].ele
	);
}

/** SVG path for elevations scaled into a w x h box (flat course draws a mid-height line). */
export function sparkPath(ele: number[], w: number, h: number, pad = 4): string {
	if (ele.length < 2) return '';
	const min = Math.min(...ele);
	const span = Math.max(...ele) - min;
	return ele
		.map((e, i) => {
			const x = (i / (ele.length - 1)) * w;
			const y = span < 1 ? h / 2 : h - pad - ((e - min) / span) * (h - 2 * pad);
			return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
		})
		.join(' ');
}

/**
 * Whole days from today to an ISO date; null for missing/invalid dates. "Today" is the calendar
 * date in the race's IANA zone when given, else the runtime's local date.
 */
export function daysUntil(
	iso: string | null,
	today: Date = new Date(),
	timeZone?: string | null
): number | null {
	if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
	const [ty, tm, td] = todayIn(timeZone, today).split('-').map(Number);
	const t0 = Date.UTC(ty, tm - 1, td);
	const [y, m, d] = iso.split('-').map(Number);
	return Math.round((Date.UTC(y, m - 1, d) - t0) / 86_400_000);
}

export function initials(name: string, email: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
	const base = parts[0] || email.split('@')[0] || '?';
	return base.slice(0, 2).toUpperCase();
}
