/**
 * Engine outputs in the reader's language. The engine stays English-only; since engine 1.3.1 its
 * texts carry stable keys + params (`EngineText`), translated here at the UI edge. Outputs without
 * keys (stored before 1.3.1) fall back to the English text; old section labels are recognised.
 */
import type {
	BikeCueKey,
	BikeSectionPlan,
	CalibrationNoteKey,
	CalibrationReasonKey,
	CalibrationSuggestion,
	CheerLabelKey,
	CheerNoteKey,
	CheerSpot,
	CourseWarningKey,
	EngineText,
	FuelItem,
	FuelNoteKey,
	FuelWhatKey,
	ReviewDetailKey,
	ReviewHeadlineKey,
	RunBlock,
	SectionLabelKey
} from '#lib/engine/types.ts';
import type { EngineErrorKey } from '#lib/engine/errors.ts';
import { m } from './index.ts';
import { formatDecimal } from '#lib/format.ts';

type P = Record<string, string | number>;
const str = (v: string | number | undefined) => String(v ?? '');
const num = (v: string | number | undefined) => Number(v ?? 0);

/** One translator per key: an unknown key (newer engine) falls back to the English text. */
function translate<K extends string>(
	table: Record<K, (p: P) => string>,
	t: EngineText<K> | undefined,
	english: string
): string {
	const fn = t ? table[t.key] : undefined;
	return fn ? fn(t?.params ?? {}) : english;
}

// ---------- Section labels ----------

type LabelInput = { label: string; labelKey?: SectionLabelKey; labelN?: number };

const LEGACY_LABEL: [RegExp, SectionLabelKey][] = [
	[/^Climb(?: (\d+))?$/, 'climb'],
	[/^Descent(?: (\d+))?$/, 'descent'],
	[/^Rolling$/, 'rolling'],
	[/^Run-in$/, 'runIn'],
	[/^Flat$/, 'flat']
];

/** Key + number of a section label; recognises the English labels of older plans too. */
export function sectionLabelKey(s: LabelInput): { key: SectionLabelKey; n?: number } | null {
	if (s.labelKey) return { key: s.labelKey, n: s.labelN };
	for (const [re, key] of LEGACY_LABEL) {
		const r = re.exec(s.label);
		if (r) return { key, n: r[1] ? Number(r[1]) : undefined };
	}
	return null;
}

/** "Climb 1" / "Anstieg 1", "Run-in" / "Einfahrt". */
export function sectionLabel(s: LabelInput): string {
	const k = sectionLabelKey(s);
	if (!k) return s.label;
	switch (k.key) {
		case 'climb':
			return k.n ? m.eng_label_climb_n({ n: k.n }) : m.eng_label_climb();
		case 'descent':
			return k.n ? m.eng_label_descent_n({ n: k.n }) : m.eng_label_descent();
		case 'rolling':
			return m.eng_label_rolling();
		case 'runIn':
			return m.eng_label_run_in();
		case 'flat':
			return m.eng_label_flat();
	}
}

/** Narrow chart label: "C2" / "A2", "↓", "Roll" / "Wellig". */
export function sectionLabelShort(s: LabelInput & { kind: string }): string {
	const k = sectionLabelKey(s);
	if (s.kind === 'climb') return m.eng_label_climb_short({ n: k?.n ?? '' });
	if (s.kind === 'descent') return `↓${k?.n ?? ''}`;
	if (s.kind === 'rolling') return m.eng_label_rolling_short();
	return sectionLabel(s);
}

// ---------- Bike cues ----------

const CUE: Record<BikeCueKey, (p: P) => string> = {
	loopRepeat: (p) => m.eng_cue_loop_repeat({ loop: num(p.loop) }),
	easyGear: () => m.eng_cue_easy_gear(),
	seatedNoChase: () => m.eng_cue_seated_no_chase(),
	shortStayAero: () => m.eng_cue_short_stay_aero(),
	headwind: () => m.eng_cue_headwind(),
	spinRecoverEat: () => m.eng_cue_spin_recover_eat(),
	easeOffT2: () => m.eng_cue_ease_off_t2(),
	smoothEatBeforeLoop: () => m.eng_cue_smooth_eat_before_loop(),
	smoothOverTops: () => m.eng_cue_smooth_over_tops(),
	settleWaterOnly: () => m.eng_cue_settle_water_only(),
	stayAeroSteady: () => m.eng_cue_stay_aero_steady(),
	aidAt: (p) => m.eng_cue_aid_at({ label: str(p.label), km: num(p.km) }),
	noPowerHold: (p) => m.eng_cue_no_power_hold({ kmh: num(p.kmh) })
};

/** One cue part in the current locale (null for a key this build does not know). */
export function bikeCuePart(p: EngineText<BikeCueKey>): string | null {
	const fn = CUE[p.key];
	return fn ? fn(p.params ?? {}) : null;
}

/** The section's cue in the current locale (parts joined like the engine's English). */
export function bikeCue(s: Pick<BikeSectionPlan, 'cue' | 'cueParts'>): string {
	const parts = s.cueParts;
	if (!parts?.length || parts.some((p) => !CUE[p.key])) return s.cue;
	return parts
		.map((p, i) => (i === 0 ? '' : p.key === 'headwind' ? ', ' : '. ') + CUE[p.key](p.params ?? {}))
		.join('');
}

// ---------- Fuel ----------

const WHAT: Record<FuelWhatKey, (p: P) => string> = {
	breakfast: () => m.eng_fuel_breakfast(),
	gelWithWater: (p) => m.eng_fuel_gel_with_water({ ml: num(p.ml) }),
	bottleCarbMixSip: () => m.eng_fuel_bottle_carb_mix_sip(),
	waterSip: () => m.eng_fuel_water_sip(),
	waterOnly: () => m.eng_fuel_water_only(),
	swapBottle: (p) => m.eng_fuel_swap_bottle({ aid: str(p.aid) }),
	bottleN: (p) => m.eng_fuel_bottle_n({ n: num(p.n) }),
	caffeineGel: () => m.eng_fuel_caffeine_gel(),
	barTwoHalves: () => m.eng_fuel_bar_two_halves(),
	gel: () => m.eng_fuel_gel(),
	gelThenFluids: () => m.eng_fuel_gel_then_fluids(),
	grabWater: (p) => m.eng_fuel_grab_water({ aid: str(p.aid) }),
	waterEveryAid: () => m.eng_fuel_water_every_aid(),
	colaToFinish: () => m.eng_fuel_cola_to_finish()
};

const where = (w: string | number | undefined) =>
	w === 'onDescent'
		? m.eng_fuel_on_descent()
		: w === 'onFlat'
			? m.eng_fuel_on_flat()
			: m.eng_fuel_stay_aero();

const NOTE: Record<FuelNoteKey, (p: P) => string> = {
	breakfastFood: () => m.eng_fuel_breakfast_food(),
	inStartPen: () => m.eng_fuel_in_start_pen(),
	sipsBeforeT2: () => m.eng_fuel_sips_before_t2(),
	letHrSettle: () => m.eng_fuel_let_hr_settle(),
	freshMixGrabWater: () => m.eng_fuel_fresh_mix_grab_water(),
	firstBottle: () => m.eng_fuel_first_bottle(),
	nextBottle: () => m.eng_fuel_next_bottle(),
	caffeineMg: (p) => m.eng_fuel_caffeine_mg({ mg: num(p.mg) }),
	chewWell: (p) => m.eng_fuel_chew_well({ where: where(p.where) }),
	onDescent: () => where('onDescent'),
	onFlat: () => where('onFlat'),
	stayAero: () => where('stayAero'),
	onlyIfBottleLow: () => m.eng_fuel_only_if_bottle_low(),
	fewSips: () => m.eng_fuel_few_sips(),
	withWaterNextAid: () => m.eng_fuel_with_water_next_aid(),
	sipsPerAid: () => m.eng_fuel_sips_per_aid()
};

export function fuelWhat(i: Pick<FuelItem, 'what' | 'whatKey'>): string {
	return translate(WHAT, i.whatKey, i.what);
}

/** The note; bike notes start with the km ("km 23 · …"). */
export function fuelNote(i: Pick<FuelItem, 'note' | 'noteKey'>): string {
	const k = i.noteKey;
	if (!k || !NOTE[k.key]) return i.note;
	const text = NOTE[k.key](k.params ?? {});
	return k.params?.km !== undefined
		? m.eng_fuel_note_at_km({ km: num(k.params.km), note: text })
		: text;
}

// ---------- Cheer spots ----------

const CHEER_LABEL: Record<CheerLabelKey, (p: P) => string> = {
	swimExit: () => m.eng_cheer_swim_exit(),
	bikeLoopEnd: (p) => m.eng_cheer_bike_loop_end({ n: num(p.n) }),
	backInTransition: () => m.eng_cheer_back_in_transition(),
	runLapEnd: (p) => m.eng_cheer_run_lap_end({ n: num(p.n) }),
	runLap: (p) => m.eng_cheer_run_lap({ n: num(p.n) }),
	runHalfway: () => m.eng_cheer_run_halfway(),
	finishLine: () => m.eng_cheer_finish_line()
};

const CHEER_NOTE: Record<CheerNoteKey, (p: P) => string> = {
	swimExit: () => m.eng_cheer_note_swim_exit(),
	waveNextLoop: () => m.eng_cheer_note_wave_next_loop(),
	offBikeOntoRun: () => m.eng_cheer_note_off_bike(),
	aboutKmIn: (p) => m.eng_cheer_note_about_km({ km: num(p.km) }),
	hardPart: () => m.eng_cheer_note_hard_part(),
	beThereBy: (p) => m.eng_cheer_note_be_there_by({ time: str(p.time) })
};

export function cheerLabel(s: Pick<CheerSpot, 'label' | 'labelKey'>): string {
	return translate(CHEER_LABEL, s.labelKey, s.label);
}

export function cheerNote(s: Pick<CheerSpot, 'note' | 'noteKey'>): string {
	return translate(CHEER_NOTE, s.noteKey, s.note);
}

// ---------- Run blocks ----------

/** Run block names (the engine's label is already a fixed set of values). */
export function runBlockLabel(label: RunBlock['label']): string {
	if (label === 'hold back') return m.eng_run_hold_back();
	if (label === 'lock in') return m.eng_run_lock_in();
	if (label === 'empty it') return m.eng_run_empty_it();
	return label;
}

// ---------- Course warnings and file errors ----------

const WARNING: Record<CourseWarningKey, (p: P) => string> = {
	noElevation: () => m.eng_warn_no_elevation(),
	elevationGaps: () => m.eng_warn_elevation_gaps(),
	waypointIgnored: (p) => m.eng_warn_waypoint_ignored({ name: str(p.name), m: num(p.m) })
};

export function courseWarnings(c: {
	warnings: string[];
	warningKeys?: EngineText<CourseWarningKey>[];
}): string[] {
	const keys = c.warningKeys;
	if (!keys || keys.length !== c.warnings.length) return c.warnings;
	return keys.map((k, i) => translate(WARNING, k, c.warnings[i]));
}

const ENGINE_ERROR: Record<EngineErrorKey, () => string> = {
	gpxEmpty: () => m.eng_err_gpx_empty(),
	gpxTooLarge: () => m.eng_err_gpx_too_large(),
	gpxUnclosedComment: () => m.eng_err_gpx_unclosed_comment(),
	gpxNotGpx: () => m.eng_err_gpx_not_gpx(),
	gpxNoPoints: () => m.eng_err_gpx_no_points(),
	gpxTooFewPoints: () => m.eng_err_gpx_too_few_points(),
	trackTooShort: () => m.eng_err_track_too_short()
};

/** Message of an error thrown while reading a file (translated for engine errors). */
export function engineErrorText(e: unknown, fallback: string): string {
	const key = (e as { key?: EngineErrorKey } | null)?.key;
	if (key && ENGINE_ERROR[key]) return ENGINE_ERROR[key]();
	return e instanceof Error && e.message ? e.message : fallback;
}

// ---------- Review ----------

const HEADLINE: Record<ReviewHeadlineKey, (p: P) => string> = {
	bikeClimbsOverCap: (p) => m.eng_rev_bike_climbs_over_cap({ pct: num(p.pct) }),
	bikeAbovePower: (p) => m.eng_rev_bike_above_power({ pct: num(p.pct) }),
	bikePaced: () => m.eng_rev_bike_paced(),
	bikeOnPlan: () => m.eng_rev_bike_on_plan(),
	bikeSlower: (p) => m.eng_rev_bike_slower({ min: num(p.min) }),
	bikeFaster: (p) => m.eng_rev_bike_faster({ min: num(p.min) }),
	runLost: (p) => m.eng_rev_run_lost({ min: num(p.min) }),
	runGained: (p) => m.eng_rev_run_gained({ min: num(p.min) }),
	runOnPlan: () => m.eng_rev_run_on_plan(),
	runOnlyLost: (p) => m.eng_rev_run_only_lost({ min: num(p.min) }),
	runOnlyGained: (p) => m.eng_rev_run_only_gained({ min: num(p.min) }),
	runOnlyOnPlan: () => m.eng_rev_run_only_on_plan(),
	noVerdict: () => m.eng_rev_no_verdict()
};

const DETAIL: Record<ReviewDetailKey, (p: P) => string> = {
	swimSlower: (p) => m.eng_rev_swim_slower({ time: str(p.time) }),
	swimFaster: (p) => m.eng_rev_swim_faster({ time: str(p.time) }),
	transitionsLonger: (p) => m.eng_rev_transitions_longer({ time: str(p.time) }),
	bikeSplitSlower: (p) => m.eng_rev_bike_split_slower({ time: str(p.time) }),
	bikeSplitFaster: (p) => m.eng_rev_bike_split_faster({ time: str(p.time) }),
	runFaded: (p) => m.eng_rev_run_faded({ km: num(p.km) }),
	fuelTookLess: () => m.eng_rev_fuel_took_less(),
	stomachBad: () => m.eng_rev_stomach_bad(),
	stomachMild: () => m.eng_rev_stomach_mild(),
	drankLess: () => m.eng_rev_drank_less()
};

export function reviewHeadline(r: {
	headline: string;
	headlineKeys?: EngineText<ReviewHeadlineKey>[];
}): string {
	const keys = r.headlineKeys;
	if (!keys?.length || keys.some((k) => !HEADLINE[k.key])) return r.headline;
	return keys.map((k) => HEADLINE[k.key](k.params ?? {})).join(', ');
}

export function reviewDetails(r: {
	details: string[];
	detailKeys?: EngineText<ReviewDetailKey>[];
}): string[] {
	const keys = r.detailKeys;
	if (!keys || keys.length !== r.details.length) return r.details;
	return keys.map((k, i) => translate(DETAIL, k, r.details[i]));
}

const REASON: Record<CalibrationReasonKey, (p: P) => string> = {
	swimSlower: (p) => m.eng_cal_swim_slower({ time: str(p.time) }),
	swimFaster: (p) => m.eng_cal_swim_faster({ time: str(p.time) }),
	bikeMoreAero: () => m.eng_cal_bike_more_aero(),
	bikeMoreDrag: () => m.eng_cal_bike_more_drag(),
	runSlower: (p) => m.eng_cal_run_slower({ time: str(p.time) }),
	runFaster: (p) => m.eng_cal_run_faster({ time: str(p.time) }),
	carbsDown: (p) =>
		p.intake === 'all'
			? m.eng_cal_carbs_down_all({ pct: num(p.pct) })
			: m.eng_cal_carbs_down_most({ pct: num(p.pct) }),
	carbsUp: (p) => m.eng_cal_carbs_up({ pct: num(p.pct) }),
	fluidUp: (p) => m.eng_cal_fluid_up({ tempC: num(p.tempC), pct: num(p.pct) }),
	fluidDown: (p) => m.eng_cal_fluid_down({ pct: num(p.pct) }),
	runFaded: (p) =>
		p.cause === 'climbs'
			? m.eng_cal_run_faded_climbs({ km: num(p.km), pct: num(p.pct) })
			: p.cause === 'fastStart'
				? m.eng_cal_run_faded_fast_start({ km: num(p.km), pct: num(p.pct) })
				: m.eng_cal_run_faded({ km: num(p.km), pct: num(p.pct) }),
	holdBackLess: () => m.eng_cal_hold_back_less(),
	ftpEstimate: (p) => m.eng_cal_ftp_estimate({ np: num(p.np), factor: formatDecimal(num(p.if), 2) })
};

const CAL_NOTE: Record<CalibrationNoteKey, () => string> = {
	swimMismatch: () => m.eng_cal_note_swim_mismatch(),
	bikeNoSections: () => m.eng_cal_note_bike_no_sections(),
	bikeNoPower: () => m.eng_cal_note_bike_no_power(),
	runOverpaced: () => m.eng_cal_note_run_overpaced(),
	carbsAtLowest: () => m.eng_cal_note_carbs_at_lowest(),
	stomachLittleTaken: () => m.eng_cal_note_stomach_little(),
	fluidAtMax: () => m.eng_cal_note_fluid_at_max(),
	fluidMild: () => m.eng_cal_note_fluid_mild(),
	holdBackAtMax: () => m.eng_cal_note_hold_back_at_max(),
	ftpNeedsPower: () => m.eng_cal_note_ftp_needs_power()
};

export function calibrationReason(s: Pick<CalibrationSuggestion, 'reason' | 'reasonKey'>): string {
	return translate(REASON, s.reasonKey, s.reason);
}

export function calibrationNotes(c: {
	notes: string[];
	noteKeys?: EngineText<CalibrationNoteKey>[];
}): string[] {
	const keys = c.noteKeys;
	if (!keys || keys.length !== c.notes.length) return c.notes;
	return keys.map((k, i) => translate(CAL_NOTE, k, c.notes[i]));
}
