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

/** Multiplier as a change vs. the default: "default", "−10%", "+5%". */
function vsDefault(f: number): string {
	const pct = Math.round((f - 1) * 100);
	return pct === 0 ? 'default' : `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`;
}

/**
 * "Swim pace 1:50 → 1:46 /100 m", "Bike drag ×1.00 → ×1.05", "Run threshold 4:25 → 4:31 /km",
 * "Carbs per hour default → −10% (vs. default)", "Run hold back default → +1.0% (…)", "FTP (estimate) none → 255 W".
 */
export function suggestionText(s: CalibrationSuggestion): SuggestionText {
	const from = s.from ?? 0;
	if (s.field === 'swimPaceSPer100m') {
		return { label: 'Swim pace', from: formatPace(from), to: `${formatPace(s.to)} /100 m` };
	}
	if (s.field === 'runThresholdSPerKm') {
		return { label: 'Run threshold', from: formatPace(from), to: `${formatPace(s.to)} /km` };
	}
	if (s.field === 'carbsFactor' || s.field === 'fluidFactor') {
		return {
			label: s.field === 'carbsFactor' ? 'Carbs per hour' : 'Fluid in the heat',
			from: vsDefault(from),
			to: `${vsDefault(s.to)}${s.to === 1 ? '' : ' (vs. default)'}`
		};
	}
	if (s.field === 'runHoldBack') {
		const p = (v: number) => (v === 0 ? 'default' : `+${(v * 100).toFixed(1)}%`);
		return {
			label: 'Run hold back',
			from: p(from),
			to: `${p(s.to)}${s.to > 0 ? ' (easier, longer first block)' : ''}`
		};
	}
	if (s.field === 'ftpW') {
		return {
			label: 'FTP (estimate)',
			from: s.from === null ? 'none' : `${s.from} W`,
			to: `${s.to} W`
		};
	}
	const pct = Math.round((s.to - 1) * 100);
	const rel = pct === 0 ? 'model default' : `${pct > 0 ? '+' : '−'}${Math.abs(pct)}% vs. default`;
	return {
		label: 'Bike aero drag',
		from: `×${from.toFixed(2)}`,
		to: `×${s.to.toFixed(2)} (${rel})`
	};
}

/** Short "you'll start from" line for the verdict card. */
export function nextPlanLine(list: CalibrationSuggestion[]): string {
	if (!list.length) return 'Your numbers fit this race: no change needed for your next plan.';
	const parts = list.map((s) => {
		const t = suggestionText(s);
		const label = t.label.startsWith('FTP') ? t.label : t.label.toLowerCase();
		return `${label} ${t.to.replace(/ \(.*\)$/, '')}`;
	});
	return `Next time we'll start from ${parts.join(', ')}.`;
}
