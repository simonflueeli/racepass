/**
 * Pure plan → export content helpers, shared by the sticker sheet, plan PDF, lock screen and the
 * preview on the export page. Input is the server-computed full plan; nothing here computes a plan.
 * Text is in the current locale (`#lib/i18n`); engine texts are translated from their keys, with the
 * English parsing kept for plans stored before engine 1.3.1.
 */
import type { BikeSectionPlan, FuelItem, RacePlan } from '#lib/engine-client.ts';
import type { FullPlanData } from '#lib/server/plans.ts';
import { formatHM, formatPlain } from '#lib/format.ts';
import { currentLocale, m } from '#lib/i18n/index.ts';
import { bikeCuePart, fuelWhat } from '#lib/i18n/engine-text.ts';
import { slugify } from './draw.ts';

export type ExportPlan = Pick<
	FullPlanData,
	'race' | 'plan' | 'athlete' | 'distances' | 'course' | 'planVersion'
> & {
	/** First name for the sticker sheet header; empty when unknown. */
	firstName: string;
};

export type ExportKind = 'stickers' | 'plan' | 'lockscreen';

export function exportFilename(race: { name: string }, kind: ExportKind): string {
	const ext = kind === 'lockscreen' ? 'png' : 'pdf';
	return `pacecard-${slugify(race.name)}-${kind}.${ext}`;
}

export const km = (m: number) => Math.round(m / 1000);

/** One decimal, trailing ".0" dropped ("21.1", "90" / "21,1"). */
export const km1 = (meters: number) => formatPlain(Math.round(meters / 100) / 10, 1);

export const hasPower = (p: RacePlan) => p.bike.avgW !== null;

export interface CellValue {
	text: string;
	/** Climbs (caps) are printed on accent orange. */
	accent: boolean;
}

/** Big number in a sticker cell: "215", "≤255", "SPIN", or a speed in km/h without power. */
export function cellValue(s: BikeSectionPlan): CellValue {
	if (s.mode === 'spin') return { text: m.export_spin(), accent: false };
	if (s.mode === 'cap' && s.capW !== null) return { text: `≤${Math.round(s.capW)}`, accent: true };
	if (s.targetW !== null) return { text: String(Math.round(s.targetW)), accent: false };
	return { text: String(Math.round(s.speedKmh)), accent: s.mode === 'cap' || s.kind === 'climb' };
}

/**
 * Short sticker cue from the engine's coaching cue: the aid station if the section has one,
 * otherwise the first clause ("Seated", "Smooth over the tops"), without the loop / no-power
 * boilerplate the plan screens show in full.
 */
export function shortCue(s: BikeSectionPlan): string {
	if (s.cueParts?.length) {
		const aidPart = s.cueParts.find((p) => p.key === 'aidAt');
		if (aidPart) {
			const label = String(aidPart.params?.label ?? '').replace(/^Aid station/i, m.export_aid());
			return m.export_aid_km({ label, km: Number(aidPart.params?.km ?? 0) });
		}
		const main = s.cueParts.find(
			(p) => !['loopRepeat', 'easyGear', 'noPowerHold', 'headwind'].includes(p.key)
		);
		const text = main ? bikeCuePart(main) : null;
		if (text !== null) return text.split(/[,.]/)[0].trim();
		if (main === undefined && s.cueParts.every((p) => bikeCuePart(p) !== null)) {
			// Only boilerplate (e.g. "Easy gear, breathe steady"): its first clause.
			return (bikeCuePart(s.cueParts[s.cueParts.length - 1]) ?? '').split(/[,.]/)[0].trim();
		}
	}
	const aid = /Aid station (\d+) at km (\d+)/.exec(s.cue);
	if (aid) return `Aid ${aid[1]} km ${aid[2]}`;
	const core = s.cue
		.replace(/^Loop \d+: same targets, −5 W if HR drifts\.\s*/, '')
		.replace(/^Easy gear, breathe steady\.\s*/, '')
		.replace(/\.\s*No power meter: hold about \d+ km\/h$/, '');
	return core.split(/[,.]/)[0].trim();
}

/** True when every later loop repeats loop 1 (same kinds and targets within 5 W). */
export function loopsRepeat(sections: BikeSectionPlan[]): boolean {
	const loops = Math.max(1, ...sections.map((s) => s.loop));
	if (loops < 2) return false;
	const first = sections.filter((s) => s.loop === 1);
	const close = (a: number | null, b: number | null) =>
		a === null || b === null ? a === b : Math.abs(a - b) <= 5;
	for (let l = 2; l <= loops; l++) {
		const other = sections.filter((s) => s.loop === l);
		if (other.length !== first.length) return false;
		for (let i = 0; i < first.length; i++) {
			const a = first[i];
			const b = other[i];
			if (a.kind !== b.kind || a.mode !== b.mode) return false;
			if (!close(a.targetW, b.targetW) || !close(a.capW, b.capW)) return false;
		}
	}
	return true;
}

export interface StickerCell {
	km: string;
	kind: BikeSectionPlan['kind'];
	value: CellValue;
	cue: string;
	/** Relative width (section length). */
	weight: number;
}

export interface BikeSticker {
	cells: StickerCell[];
	/** Number of loops collapsed into "LOOP 2 SAME" (0 when every section is printed). */
	repeatLoops: number;
	loops: number;
	/** Big number in the header cell and its unit. */
	headline: { value: string; unit: string };
	carbsLine: string;
}

export function bikeSticker(d: ExportPlan): BikeSticker {
	const all = d.plan.bike.sections;
	const loops = Math.max(1, d.course.loops, ...all.map((s) => s.loop));
	const repeat = loopsRepeat(all);
	const shown = repeat ? all.filter((s) => s.loop === 1) : all;
	const cells = shown.map((s, i) => ({
		km: `${i === 0 ? 'KM ' : ''}${km(s.startM)}–${km(s.endM)}`,
		kind: s.kind,
		value: cellValue(s),
		cue: shortCue(s),
		weight: Math.max(1, s.endM - s.startM)
	}));
	const power = hasPower(d.plan);
	return {
		cells,
		repeatLoops: repeat ? loops - 1 : 0,
		loops,
		headline: power
			? { value: String(Math.round(d.plan.bike.avgW ?? 0)), unit: 'W' }
			: { value: String(Math.round(d.plan.bike.avgKmh)), unit: 'km/h' },
		carbsLine: m.export_carbs_line({ g: Math.round(d.plan.fuel.carbsGPerH) })
	};
}

export interface FuelChip {
	km: string;
	text: string;
	aid: boolean;
}

/** "Cola from here to the finish" → km "17+", "Cola"; "Aid station 1: …" → "Aid 1: …". */
export function fuelChip(item: FuelItem): FuelChip {
	let k = String(km(item.atM ?? 0));
	if (item.whatKey?.key === 'colaToFinish') {
		return { km: m.export_km_caps({ km: `${k}+` }), text: m.export_cola(), aid: item.aidStation };
	}
	let text = fuelWhat(item).replace(/^Aid station/i, m.export_aid());
	const from = item.whatKey ? null : /^(.*?)\s+from here\b/i.exec(text);
	if (from) {
		text = from[1];
		k += '+';
	}
	return { km: m.export_km_caps({ km: k }), text, aid: item.aidStation };
}

export function fuelChips(items: FuelItem[], leg: 'bike' | 'run'): FuelChip[] {
	return items
		.filter((i) => i.leg === leg)
		.sort((a, b) => a.atS - b.atS)
		.map(fuelChip);
}

export interface Legs {
	swim: string;
	bike: string;
	run: string;
	total: string;
}

export const legTimes = (p: RacePlan): Legs => ({
	swim: formatHM(p.swimS),
	bike: formatHM(p.bikeS),
	run: formatHM(p.runS),
	total: formatHM(p.totalS)
});

/** Highest climb cap in watts, or null. */
export function maxCap(p: RacePlan): number | null {
	const caps = p.bike.sections.map((s) => s.capW).filter((c): c is number => c !== null);
	return caps.length ? Math.round(Math.max(...caps)) : null;
}

/** Local clock "HH:MM" at race time `raceS` for a start "HH:MM" (wraps past midnight). */
export function clockAt(startTime: string, raceS: number): string {
	const m = /^(\d{1,2}):(\d{2})$/.exec(startTime);
	const start = m ? Number(m[1]) * 60 + Number(m[2]) : 0;
	const total = (((start + Math.round(raceS / 60)) % 1440) + 1440) % 1440;
	return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** Lock-screen row "80 g carbs / h · aid km 40, 85". */
export function bikeFuelLine(d: ExportPlan): string {
	const aids = d.course.aidStations.map((a) => km(a.atM));
	const base = m.export_carbs_line({ g: Math.round(d.plan.fuel.carbsGPerH) });
	return aids.length ? `${base} · ${m.export_aid_km_list({ list: aids.join(', ') })}` : base;
}

/** Lock-screen row "gel km 6 · caffeine gel km 12 · cola from km 17". */
export function runFuelLine(d: ExportPlan): string {
	const parts = d.plan.fuel.items
		.filter((i) => i.leg === 'run' && (i.carbsG > 0 || i.caffeineMg > 0))
		.sort((a, b) => a.atS - b.atS)
		.map((i) => {
			const at = km(i.atM ?? 0);
			if (i.whatKey?.key === 'colaToFinish') return m.export_cola_from_km({ km: at });
			const text = fuelWhat(i);
			const from = i.whatKey ? null : /^(.*?)\s+from here\b/i.exec(text);
			// English writes these in lower case ("gel km 6"); German nouns keep their capital.
			const lower = (s: string) => (currentLocale() === 'en' ? s.toLowerCase() : s);
			return from
				? m.export_from_km({ what: lower(from[1]), km: at })
				: m.export_what_km({ what: lower(text), km: at });
		});
	return parts.length ? parts.join(' · ') : m.export_water_every_aid();
}

/** Lock-screen bike subtitle: "209 W · climbs ≤255" or "34 km/h average". */
export function bikeSubtitle(p: RacePlan): string {
	if (!hasPower(p)) return m.export_kmh_average({ kmh: Math.round(p.bike.avgKmh) });
	const cap = maxCap(p);
	const avg = `${Math.round(p.bike.avgW ?? 0)} W`;
	return cap !== null ? `${avg} · ${m.export_climbs_cap({ w: cap })}` : avg;
}
