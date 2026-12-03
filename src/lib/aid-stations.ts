/** Aid-station rules shared by the editor (client) and the PATCH API (server). */
import type { AidStation } from '#lib/engine-client.ts';

export const MAX_AID_STATIONS = 100;
export const MAX_AID_LABEL = 80;

/** Returns the first problem with the list, or null when it is valid for a course of `lengthM`. */
export function validateAidStations(list: AidStation[], lengthM: number): string | null {
	const km = (m: number) => Math.round(m / 10) / 100;
	if (list.length > MAX_AID_STATIONS) return `Use at most ${MAX_AID_STATIONS} aid stations.`;
	let prev = -Infinity;
	for (const a of list) {
		if (!Number.isFinite(a.atM) || a.atM < 0 || a.atM > lengthM) {
			return `Aid stations must be between 0 and ${km(lengthM)} km.`;
		}
		if (!a.label.trim()) return 'Every aid station needs a name.';
		if (a.atM < prev) return 'Aid stations must be sorted by distance.';
		if (a.atM === prev) return `Two aid stations are at km ${km(a.atM)}.`;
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
