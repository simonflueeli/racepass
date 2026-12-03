/**
 * Turns decoded .FIT activity data into the compact review summary (`ActualRace`) that is sent to
 * the server. Pure TypeScript (no FIT SDK import): `fit-decode.ts` does the decoding and is loaded
 * lazily in the browser. The raw records never leave the device.
 */
import type { ActualBikeSection, ActualRace, ActualRunBlock } from '#lib/engine-client.ts';
import { m as i18n } from '#lib/i18n/index.ts';

/** One session (or lap) of the activity. */
export interface FitSession {
	/** FIT sport string: 'swimming', 'cycling', 'running', 'transition', ... */
	sport: string;
	startMs: number;
	elapsedS: number;
	distanceM: number | null;
	avgHr: number | null;
}

export interface FitRecord {
	tMs: number;
	/** Cumulative distance from the file, m. */
	distM: number | null;
	powerW: number | null;
	hr: number | null;
	speedMS: number | null;
}

export interface FitActivity {
	sessions: FitSession[];
	laps: FitSession[];
	records: FitRecord[];
}

export type LegKind = 'swim' | 'bike' | 'run';

export interface FoundLeg {
	kind: LegKind;
	startMs: number;
	endMs: number;
	distanceM: number | null;
	avgHr: number | null;
}

export interface FoundLegs {
	swim: FoundLeg | null;
	t1S: number | null;
	bike: FoundLeg | null;
	t2S: number | null;
	run: FoundLeg | null;
}

/** Planned geometry the summary is mapped onto (from the stored full plan). */
export interface PlanShape {
	bikeSections: { sectionIndex: number; startM: number; endM: number }[];
	runBlocks: { startM: number; endM: number }[];
	runM: number;
}

/** s. Records further apart than this mean the athlete stopped: power and speed count as 0. */
const STOP_GAP_S = 10;
/** s. Without a transition session, a gap shorter than this means "no transition data". */
const MIN_TRANSITION_GAP_S = 5;
/** s. A gap longer than this between two files is not a transition (different activities). */
const MAX_TRANSITION_GAP_S = 3600;
/** s. Rolling window for Normalized Power. */
const NP_WINDOW_S = 30;
/** m. A last partial run km shorter than this is dropped from the per-km paces. */
const MIN_PARTIAL_KM_M = 300;

export class FitSummaryError extends Error {}

function kindOf(sport: string): LegKind | 'transition' | null {
	const s = sport.toLowerCase();
	if (s === 'swimming' || s === 'swim' || s === 'open_water' || s === 'openwater') return 'swim';
	if (s === 'cycling' || s === 'bike' || s === 'biking') return 'bike';
	if (s === 'running' || s === 'run') return 'run';
	if (s === 'transition') return 'transition';
	return null;
}

/**
 * Sport of one decoded file, for the label of a kept original: 'multi' when it holds more than one
 * of swim/bike/run (a triathlon file), null when none is found.
 */
export function activitySport(a: FitActivity): LegKind | 'multi' | null {
	const parts = a.sessions.length ? a.sessions : a.laps;
	const kinds = new Set(
		parts.map((p) => kindOf(p.sport)).filter((k): k is LegKind => k !== null && k !== 'transition')
	);
	if (kinds.size > 1) return 'multi';
	return kinds.size === 1 ? [...kinds][0] : null;
}

/** Start time of a decoded file (ms), to order several files as raced. */
export function activityStartMs(a: FitActivity): number {
	return a.sessions[0]?.startMs ?? a.laps[0]?.startMs ?? a.records[0]?.tMs ?? 0;
}

/** Combine several decoded files (separate swim/bike/run) into one activity, sorted by time. */
export function mergeActivities(list: FitActivity[]): FitActivity {
	const by = <T extends { startMs: number }>(a: T, b: T) => a.startMs - b.startMs;
	return {
		sessions: list.flatMap((a) => a.sessions).sort(by),
		laps: list.flatMap((a) => a.laps).sort(by),
		records: list.flatMap((a) => a.records).sort((a, b) => a.tMs - b.tMs)
	};
}

function legsFrom(parts: FitSession[]): FoundLegs | null {
	const typed = parts
		.map((p) => ({ ...p, kind: kindOf(p.sport) }))
		.filter((p) => p.kind !== null && p.elapsedS > 0)
		.sort((a, b) => a.startMs - b.startMs);
	if (!typed.some((p) => p.kind !== 'transition')) return null;

	const toLeg = (p: (typeof typed)[number]): FoundLeg => ({
		kind: p.kind as LegKind,
		startMs: p.startMs,
		endMs: p.startMs + p.elapsedS * 1000,
		distanceM: p.distanceM,
		avgHr: p.avgHr
	});
	// Merge consecutive parts of the same sport (laps, or a paused and resumed session).
	const legs: FoundLeg[] = [];
	for (const p of typed) {
		if (p.kind === 'transition') continue;
		const last = legs[legs.length - 1];
		const between = typed.some(
			(q) => q.kind !== p.kind && last && q.startMs >= last.endMs - 500 && q.startMs < p.startMs
		);
		if (last && last.kind === p.kind && !between) {
			last.endMs = Math.max(last.endMs, p.startMs + p.elapsedS * 1000);
			last.distanceM =
				last.distanceM !== null && p.distanceM !== null ? last.distanceM + p.distanceM : null;
		} else legs.push(toLeg(p));
	}
	const swim = legs.find((l) => l.kind === 'swim') ?? null;
	const bike = legs.find((l) => l.kind === 'bike' && (!swim || l.startMs >= swim.startMs)) ?? null;
	const runAfter = bike ?? swim;
	const run =
		legs.find((l) => l.kind === 'run' && (!runAfter || l.startMs >= runAfter.startMs)) ?? null;

	const transition = (a: FoundLeg | null, b: FoundLeg | null): number | null => {
		if (!a || !b) return null;
		const t = typed.filter(
			(p) => p.kind === 'transition' && p.startMs >= a.endMs - 2000 && p.startMs < b.startMs
		);
		if (t.length) return Math.round(t.reduce((s, p) => s + p.elapsedS, 0));
		const gap = (b.startMs - a.endMs) / 1000;
		return gap >= MIN_TRANSITION_GAP_S && gap <= MAX_TRANSITION_GAP_S ? Math.round(gap) : null;
	};
	return { swim, t1S: transition(swim, bike), bike, t2S: transition(bike, run), run };
}

/** Find swim / T1 / bike / T2 / run from sessions, falling back to laps. */
export function findLegs(a: FitActivity): FoundLegs {
	const found = legsFrom(a.sessions) ?? legsFrom(a.laps);
	if (!found || (!found.swim && !found.bike && !found.run)) {
		throw new FitSummaryError(i18n.fit_no_legs());
	}
	return found;
}

/** 1 Hz streams of one leg: distance from the leg start (interpolated), power, heart rate. */
export interface LegStreams {
	d: Float64Array;
	/** Null when the leg has no power data at all. */
	p: Float64Array | null;
	hr: Float64Array | null;
}

export function legStreams(records: FitRecord[], leg: FoundLeg): LegStreams {
	const n = Math.max(0, Math.round((leg.endMs - leg.startMs) / 1000));
	const recs = records.filter((r) => r.tMs >= leg.startMs - 500 && r.tMs <= leg.endMs + 500);
	const d = new Float64Array(n + 1);
	const hasPower = recs.some((r) => r.powerW !== null);
	const hasHr = recs.some((r) => r.hr !== null);
	const p = hasPower ? new Float64Array(n + 1) : null;
	const hr = hasHr ? new Float64Array(n + 1).fill(NaN) : null;
	if (!recs.length || n === 0) return { d, p, hr };

	// Distance per record from the leg start: file distance, else integrated speed.
	const dist: number[] = [];
	const d0 = recs.find((r) => r.distM !== null)?.distM ?? null;
	let acc = 0;
	for (let i = 0; i < recs.length; i++) {
		const r = recs[i];
		if (d0 !== null && r.distM !== null) acc = Math.max(acc, r.distM - d0);
		else if (i > 0 && r.speedMS !== null) {
			const dt = Math.min(STOP_GAP_S, (r.tMs - recs[i - 1].tMs) / 1000);
			acc += r.speedMS * Math.max(0, dt);
		}
		dist.push(acc);
	}

	let j = 0;
	for (let s = 0; s <= n; s++) {
		const t = leg.startMs + s * 1000;
		while (j < recs.length - 1 && recs[j + 1].tMs <= t) j++;
		const a = recs[j];
		const b = recs[j + 1];
		if (t <= a.tMs) d[s] = dist[j];
		else if (b && b.tMs > a.tMs) {
			const f = Math.min(1, (t - a.tMs) / (b.tMs - a.tMs));
			d[s] = dist[j] + (dist[j + 1] - dist[j]) * f;
		} else d[s] = dist[j];
		// Records far apart (auto-pause, a stop): no power in between.
		const stopped = b !== undefined && (b.tMs - a.tMs) / 1000 > STOP_GAP_S && t > a.tMs;
		if (p) p[s] = stopped || t < a.tMs - 500 ? 0 : (a.powerW ?? 0);
		if (hr && a.hr !== null && t >= a.tMs - 500) hr[s] = a.hr;
	}
	return { d, p, hr };
}

function mean(a: Float64Array, from: number, to: number): number | null {
	let s = 0;
	let n = 0;
	for (let i = from; i < to; i++) {
		if (Number.isNaN(a[i])) continue;
		s += a[i];
		n++;
	}
	return n ? s / n : null;
}

/** Normalized Power of 1 Hz samples [from, to): 30 s rolling mean, 4th-power mean, 4th root. */
export function normalizedPower(p: Float64Array, from: number, to: number): number | null {
	const n = to - from;
	if (n <= 0) return null;
	if (n < NP_WINDOW_S) return mean(p, from, to);
	let sum = 0;
	let acc = 0;
	let count = 0;
	for (let i = from; i < to; i++) {
		sum += p[i];
		if (i - from >= NP_WINDOW_S) sum -= p[i - NP_WINDOW_S];
		if (i - from >= NP_WINDOW_S - 1) {
			acc += Math.pow(sum / NP_WINDOW_S, 4);
			count++;
		}
	}
	return Math.pow(acc / count, 0.25);
}

/** First second index at which the scaled distance reaches `m` (n when never). */
function indexAt(d: Float64Array, scale: number, m: number, from = 0): number {
	let i = from;
	while (i < d.length && d[i] * scale < m) i++;
	return i;
}

const r0 = (v: number) => Math.round(v);
const r1 = (v: number) => Math.round(v * 10) / 10;

/**
 * Splits a leg into planned ranges by distance along the leg. The file's distance is scaled to
 * the planned length (`plannedM`), so GPS distance error is spread evenly over the leg.
 */
export function splitByDistance(
	s: LegStreams,
	plannedM: number,
	ranges: { startM: number; endM: number }[]
): { from: number; to: number; durationS: number }[] | null {
	const legM = s.d[s.d.length - 1];
	if (!(legM > 0) || !(plannedM > 0)) return null;
	const scale = plannedM / legM;
	const out: { from: number; to: number; durationS: number }[] = [];
	let cursor = 0;
	ranges.forEach((r, k) => {
		const from = indexAt(s.d, scale, r.startM - 1e-6, cursor);
		const to = k === ranges.length - 1 ? s.d.length - 1 : indexAt(s.d, scale, r.endM - 1e-6, from);
		cursor = from;
		out.push({ from, to, durationS: Math.max(0, to - from) });
	});
	return out;
}

export function bikeSectionsFor(s: LegStreams, plan: PlanShape): ActualBikeSection[] {
	const secs = plan.bikeSections;
	if (!secs.length) return [];
	const plannedM = secs[secs.length - 1].endM;
	const parts = splitByDistance(s, plannedM, secs);
	if (!parts) return [];
	const out: ActualBikeSection[] = [];
	parts.forEach((part, k) => {
		if (part.durationS <= 0) return;
		const sec = secs[k];
		const avg = s.p ? mean(s.p, part.from, part.to) : null;
		const np = s.p ? normalizedPower(s.p, part.from, part.to) : null;
		out.push({
			sectionIndex: sec.sectionIndex,
			durationS: part.durationS,
			avgW: avg === null ? null : r0(avg),
			npW: np === null ? null : r0(np),
			speedKmh: r1(((sec.endM - sec.startM) / part.durationS) * 3.6)
		});
	});
	return out;
}

export function runBlocksFor(s: LegStreams, plan: PlanShape): ActualRunBlock[] {
	const parts = splitByDistance(s, plan.runM, plan.runBlocks);
	if (!parts) return [];
	const out: ActualRunBlock[] = [];
	parts.forEach((part, index) => {
		const b = plan.runBlocks[index];
		const km = (b.endM - b.startM) / 1000;
		if (part.durationS <= 0 || km <= 0) return;
		out.push({ index, durationS: part.durationS, paceSPerKm: r1(part.durationS / km) });
	});
	return out;
}

export function runKmPaces(s: LegStreams, runM: number): number[] {
	const ranges: { startM: number; endM: number }[] = [];
	for (let m = 0; m < runM; m += 1000) {
		const end = Math.min(runM, m + 1000);
		if (end - m < MIN_PARTIAL_KM_M && ranges.length) break;
		ranges.push({ startM: m, endM: end });
	}
	const parts = splitByDistance(s, runM, ranges);
	if (!parts) return [];
	return parts.map((p, i) => r1(p.durationS / ((ranges[i].endM - ranges[i].startM) / 1000)));
}

export interface SummaryInfo {
	legsFound: LegKind[];
	hasPower: boolean;
	hasDistance: boolean;
}

/** Decoded activity + planned geometry → the compact summary for `PUT /api/races/[id]/review`. */
export function summarizeActivity(
	a: FitActivity,
	plan: PlanShape
): { actual: ActualRace; info: SummaryInfo } {
	const legs = findLegs(a);
	const dur = (l: FoundLeg | null) => (l ? r0((l.endMs - l.startMs) / 1000) : null);
	const streams = (l: FoundLeg | null) => (l ? legStreams(a.records, l) : null);
	const bike = streams(legs.bike);
	const run = streams(legs.run);
	const swim = streams(legs.swim);
	const hrOf = (s: LegStreams | null, l: FoundLeg | null) => {
		const m = s?.hr ? mean(s.hr, 0, s.hr.length) : null;
		const v = m ?? l?.avgHr ?? null;
		return v === null ? null : r0(v);
	};
	const bikeAvg = bike?.p ? mean(bike.p, 0, bike.p.length - 1) : null;
	const bikeNp = bike?.p ? normalizedPower(bike.p, 0, bike.p.length - 1) : null;
	const actual: ActualRace = {
		source: 'fit',
		legs: {
			swimS: dur(legs.swim),
			t1S: legs.t1S,
			bikeS: dur(legs.bike),
			t2S: legs.t2S,
			runS: dur(legs.run)
		},
		bike: {
			avgW: bikeAvg === null ? null : r0(bikeAvg),
			npW: bikeNp === null ? null : r0(bikeNp),
			sections: bike ? bikeSectionsFor(bike, plan) : []
		},
		run: {
			blocks: run ? runBlocksFor(run, plan) : [],
			kmPaces: run ? runKmPaces(run, plan.runM) : []
		},
		hr: { swim: hrOf(swim, legs.swim), bike: hrOf(bike, legs.bike), run: hrOf(run, legs.run) }
	};
	return {
		actual,
		info: {
			legsFound: (['swim', 'bike', 'run'] as const).filter((k) => legs[k] !== null),
			hasPower: Boolean(bike?.p),
			hasDistance: Boolean(bike && bike.d[bike.d.length - 1] > 0)
		}
	};
}
