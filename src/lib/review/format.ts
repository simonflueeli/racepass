/** Display helpers for the review page (UI edge; the engine works in SI units). */
import type { CalibrationSuggestion, LegKey } from '#lib/engine-client.ts';
import { formatDuration, formatPace } from '#lib/format.ts';

/** Leg time: "34:12" under an hour, "2:30:05" from an hour. */
export function formatLeg(s: number | null): string {
	if (s === null) return '–';
	return s < 3600 ? formatDuration(s, 'ms') : formatDuration(s);
}

/** Signed delta: "+0:41", "−2:05" (minus sign), "0:00". */
export function formatDelta(s: number | null): string {
	if (s === null) return '–';
	const r = Math.round(s);
	if (r === 0) return '0:00';
	return `${r > 0 ? '+' : '−'}${formatLeg(Math.abs(r))}`;
}

export const LEG_LABEL: Record<LegKey, string> = {
	swim: 'Swim',
	t1: 'T1',
	bike: 'Bike',
	t2: 'T2',
	run: 'Run'
};

export interface SuggestionText {
	label: string;
	from: string;
	to: string;
}

/** "Swim pace 1:50 → 1:46 /100 m", "Bike drag ×1.00 → ×1.05", "Run threshold 4:25 → 4:31 /km". */
export function suggestionText(s: CalibrationSuggestion): SuggestionText {
	if (s.field === 'swimPaceSPer100m') {
		return { label: 'Swim pace', from: formatPace(s.from), to: `${formatPace(s.to)} /100 m` };
	}
	if (s.field === 'runThresholdSPerKm') {
		return { label: 'Run threshold', from: formatPace(s.from), to: `${formatPace(s.to)} /km` };
	}
	const pct = Math.round((s.to - 1) * 100);
	const rel = pct === 0 ? 'model default' : `${pct > 0 ? '+' : '−'}${Math.abs(pct)}% vs. default`;
	return {
		label: 'Bike aero drag',
		from: `×${s.from.toFixed(2)}`,
		to: `×${s.to.toFixed(2)} (${rel})`
	};
}

/** Short "you'll start from" line for the verdict card. */
export function nextPlanLine(list: CalibrationSuggestion[]): string {
	if (!list.length) return 'Your numbers fit this race: no change needed for your next plan.';
	const parts = list.map((s) => {
		const t = suggestionText(s);
		return `${t.label.toLowerCase()} ${t.to.replace(/ \(.*\)$/, '')}`;
	});
	return `Next time we'll start from ${parts.join(', ')}.`;
}
