/** Aid-station rules shared by the editor (client) and the PATCH API (server). */
import type { AidStation } from '#lib/engine-client.ts';
import { formatPlain } from '#lib/format.ts';
import { m } from '#lib/i18n/index.ts';

export const MAX_AID_STATIONS = 100;
export const MAX_AID_LABEL = 80;

/** Returns the first problem with the list, or null when it is valid for a course of `lengthM`. */
export function validateAidStations(list: AidStation[], lengthM: number): string | null {
	const km = (meters: number) => formatPlain(Math.round(meters / 10) / 100);
	if (list.length > MAX_AID_STATIONS) return m.aid_err_max({ max: MAX_AID_STATIONS });
	let prev = -Infinity;
	for (const a of list) {
		if (!Number.isFinite(a.atM) || a.atM < 0 || a.atM > lengthM) {
			return m.aid_err_range({ km: km(lengthM) });
		}
		if (!a.label.trim()) return m.aid_err_name();
		if (a.atM < prev) return m.aid_err_sorted();
		if (a.atM === prev) return m.aid_err_duplicate({ km: km(a.atM) });
		prev = a.atM;
	}
	return null;
}

/** Whole metres, trimmed names, sorted by distance (what the editor sends). */
export function normalizeAidStations(list: AidStation[]): AidStation[] {
	return list
		.map((a) => ({ ...a, atM: Math.round(a.atM), label: a.label.trim() }))
		.sort((a, b) => a.atM - b.atM);
}

export function sameAidStations(a: AidStation[], b: AidStation[]): boolean {
	return (
		a.length === b.length &&
		a.every((x, i) => x.atM === b[i].atM && x.label === b[i].label && x.source === b[i].source)
	);
}
