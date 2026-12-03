/** Display helpers for the review page (UI edge; the engine works in SI units). */
import type { CalibrationSuggestion, LegKey } from '#lib/engine-client.ts';
import { formatDecimal, formatDuration, formatPace } from '#lib/format.ts';
import { currentLocale, m } from '#lib/i18n/index.ts';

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

/** Leg names in the current locale ("Swim", "T1", ...). */
export function legLabel(leg: LegKey): string {
	if (leg === 'swim') return m.leg_swim();
	if (leg === 'bike') return m.leg_bike();
	if (leg === 'run') return m.leg_run();
	return leg.toUpperCase();
}

export interface SuggestionText {
	label: string;
	from: string;
	to: string;
}

/** Multiplier as a change vs. the default: "default", "−10%", "+5%". */
function vsDefault(f: number): string {
	const pct = Math.round((f - 1) * 100);
	return pct === 0 ? m.rv_default() : m.rv_pct({ d: `${pct > 0 ? '+' : '−'}${Math.abs(pct)}` });
}

/**
 * "Swim pace 1:50 → 1:46 /100 m", "Bike drag ×1.00 → ×1.05", "Run threshold 4:25 → 4:31 /km",
 * "Carbs per hour default → −10% (vs. default)", "Run hold back default → +1.0% (…)", "FTP (estimate) none → 255 W".
 */
export function suggestionText(s: CalibrationSuggestion): SuggestionText {
	const from = s.from ?? 0;
	if (s.field === 'swimPaceSPer100m') {
		return {
			label: m.athlete_swim_pace(),
			from: formatPace(from),
			to: `${formatPace(s.to)} /100 m`
		};
	}
	if (s.field === 'runThresholdSPerKm') {
		return {
			label: m.athlete_run_threshold(),
			from: formatPace(from),
			to: `${formatPace(s.to)} /km`
		};
	}
	if (s.field === 'carbsFactor' || s.field === 'fluidFactor') {
		return {
			label: s.field === 'carbsFactor' ? m.rv_carbs_per_hour() : m.rv_fluid_heat(),
			from: vsDefault(from),
			to: `${vsDefault(s.to)}${s.to === 1 ? '' : ` (${m.rv_vs_default()})`}`
		};
	}
	if (s.field === 'runHoldBack') {
		const p = (v: number) =>
			v === 0 ? m.rv_default() : m.rv_pct({ d: `+${formatDecimal(v * 100, 1)}` });
		return {
			label: m.rv_run_hold_back(),
			from: p(from),
			to: `${p(s.to)}${s.to > 0 ? ` (${m.rv_easier_first()})` : ''}`
		};
	}
	if (s.field === 'ftpW') {
		return {
			label: m.rv_ftp_estimate(),
			from: s.from === null ? m.rv_none() : `${s.from} W`,
			to: `${s.to} W`
		};
	}
	const pct = Math.round((s.to - 1) * 100);
	const rel =
		pct === 0
			? m.rv_model_default()
			: m.rv_pct_vs_default({ d: `${pct > 0 ? '+' : '−'}${Math.abs(pct)}` });
	return {
		label: m.rv_bike_drag(),
		from: `×${formatDecimal(from, 2)}`,
		to: `×${formatDecimal(s.to, 2)} (${rel})`
	};
}

/** Short "you'll start from" line for the verdict card. */
export function nextPlanLine(list: CalibrationSuggestion[]): string {
	if (!list.length) return m.rv_next_none();
	const parts = list.map((s) => {
		const t = suggestionText(s);
		// English lower-cases the label mid-sentence; German nouns keep their capital.
		const label =
			t.label.startsWith('FTP') || currentLocale() !== 'en' ? t.label : t.label.toLowerCase();
		return `${label} ${t.to.replace(/ \(.*\)$/, '')}`;
	});
	return m.rv_next({ list: parts.join(', ') });
}
