/** Display helpers for the full race plan and fuel plan screens. */
import type { BikeSectionPlan, FuelItem, Prediction } from '#lib/engine-client.ts';
import { formatHM } from '#lib/format.ts';
import { m } from '#lib/i18n/index.ts';
import { sectionLabel, sectionLabelShort as labelShort } from '#lib/i18n/engine-text.ts';

/** Race clock (s) at which the bike leg starts. Fuel items carry race-clock times. */
export const bikeStartS = (p: Pick<Prediction, 'swimS' | 't1S'>) => p.swimS + p.t1S;

/**
 * Time column of the fuel timeline: race morning as "−h:mm" before the start, the bike as time
 * since bike start "h:mm", the run as "km N".
 */
export function fuelTimeLabel(item: FuelItem, bikeStart: number): string {
	if (item.leg === 'run') return `km ${Math.round((item.atM ?? 0) / 1000)}`;
	if (item.leg === 'bike') return formatHM(item.atS - bikeStart);
	return `−${formatHM(-item.atS)}`;
}

/** "km 17–21" for a section. */
export function sectionKm(s: Pick<BikeSectionPlan, 'startM' | 'endM'>): string {
	return `km ${Math.round(s.startM / 1000)}–${Math.round(s.endM / 1000)}`;
}

export interface SectionTarget {
	text: string;
	kind: 'cap' | 'spin' | 'steady';
}

/** Target column: "cap 250 W", "spin", "210 W", or a speed when there is no power data. */
export function sectionTarget(s: BikeSectionPlan): SectionTarget {
	if (s.mode === 'spin') return { text: m.plan_spin(), kind: 'spin' };
	if (s.mode === 'cap' && s.capW !== null)
		return { text: m.plan_cap({ w: Math.round(s.capW) }), kind: 'cap' };
	if (s.targetW !== null) return { text: `${Math.round(s.targetW)} W`, kind: 'steady' };
	return { text: `${Math.round(s.speedKmh)} km/h`, kind: s.mode === 'cap' ? 'cap' : 'steady' };
}

/** Same as sectionTarget but "≤250 W" for the desktop table. */
export function sectionTargetShort(s: BikeSectionPlan): SectionTarget {
	const t = sectionTarget(s);
	return t.kind === 'cap' && s.capW !== null ? { ...t, text: `≤${Math.round(s.capW)} W` } : t;
}

/** Terrain column: "Climb 1 · 6%" for climbs (grade is a fraction), the plain label otherwise. */
export function sectionTerrain(
	s: Pick<BikeSectionPlan, 'label' | 'labelKey' | 'labelN' | 'kind' | 'avgGrade'>
): string {
	const label = sectionLabel(s);
	if (s.kind !== 'climb' || typeof s.avgGrade !== 'number') return label;
	const pct = Math.round(s.avgGrade * 100);
	return pct >= 1 ? `${label} · ${pct}%` : label;
}

/** Short chart-strip label for narrow sections: "Climb 2" -> "C2", "Descent" -> "↓", "Rolling" -> "Roll". */
export function sectionLabelShort(
	s: Pick<BikeSectionPlan, 'label' | 'labelKey' | 'labelN' | 'kind'>
): string {
	return labelShort(s);
}

/** Target without the unit, for narrow sections: "≤255", "210", "spin". */
export function sectionTargetCompact(s: BikeSectionPlan): string {
	return sectionTargetShort(s).text.replace(/ (W|km\/h)$/, '');
}

export interface FuelTotals {
	carbsG: number;
	fluidMl: number;
	caffeineMg: number;
}

/** Sums per phase (race morning, bike, run) and overall. */
export function fuelTotals(items: FuelItem[]): Record<'pre' | 'bike' | 'run' | 'all', FuelTotals> {
	const zero = (): FuelTotals => ({ carbsG: 0, fluidMl: 0, caffeineMg: 0 });
	const out = { pre: zero(), bike: zero(), run: zero(), all: zero() };
	for (const i of items) {
		for (const t of [out[i.leg], out.all]) {
			t.carbsG += i.carbsG;
			t.fluidMl += i.fluidMl;
			t.caffeineMg += i.caffeineMg;
		}
	}
	return out;
}
