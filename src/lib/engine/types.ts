/**
 * Engine contract. UI and server code depend only on these types and the functions in index.ts.
 * Units are SI unless the name says otherwise: metres, seconds, watts, kg. `*Kmh`, `*Ml`, `*G`, `*Mg`
 * suffixes mark the exceptions.
 */

export type DistanceType = 'sprint' | 'olympic' | '70.3' | 'full' | 'custom';

// ---------- Text keys (engine 1.3.1) ----------

/**
 * Stable id + parameters for an English text the engine produces, so the UI can show it in the
 * reader's language (`#lib/i18n/engine-text.ts`). The English strings stay in the outputs too
 * (older clients, logs). Outputs stored before engine 1.3.1 have no keys: the UI then shows the
 * English text. Numbers in `params` are raw (not formatted).
 */
export interface EngineText<K extends string = string> {
	key: K;
	params?: Record<string, string | number>;
}

export type SectionLabelKey = 'climb' | 'descent' | 'rolling' | 'runIn' | 'flat';

/**
 * Parts of a bike cue, in order. English joins them with ". " (", " before `headwind`):
 * loopRepeat {loop}, easyGear, one base cue, headwind, aidAt {label, km}, noPowerHold {kmh}.
 */
export type BikeCueKey =
	| 'loopRepeat'
	| 'easyGear'
	| 'seatedNoChase'
	| 'shortStayAero'
	| 'headwind'
	| 'spinRecoverEat'
	| 'easeOffT2'
	| 'smoothEatBeforeLoop'
	| 'smoothOverTops'
	| 'settleWaterOnly'
	| 'stayAeroSteady'
	| 'aidAt'
	| 'noPowerHold';

export type FuelWhatKey =
	| 'breakfast'
	| 'gelWithWater'
	| 'bottleCarbMixSip'
	| 'waterSip'
	| 'waterOnly'
	| 'swapBottle'
	| 'bottleN'
	| 'caffeineGel'
	| 'barTwoHalves'
	| 'gel'
	| 'gelThenFluids'
	| 'grabWater'
	| 'waterEveryAid'
	| 'colaToFinish';

/** Fuel notes; bike notes also carry `params.km` (English: "km 23 · <note>"). */
export type FuelNoteKey =
	| 'breakfastFood'
	| 'inStartPen'
	| 'sipsBeforeT2'
	| 'letHrSettle'
	| 'freshMixGrabWater'
	| 'firstBottle'
	| 'nextBottle'
	| 'caffeineMg'
	| 'chewWell'
	| 'onDescent'
	| 'onFlat'
	| 'stayAero'
	| 'onlyIfBottleLow'
	| 'fewSips'
	| 'withWaterNextAid'
	| 'sipsPerAid';

export type CheerLabelKey =
	| 'swimExit'
	| 'bikeLoopEnd'
	| 'backInTransition'
	| 'runLapEnd'
	| 'runLap'
	| 'runHalfway'
	| 'finishLine';

export type CheerNoteKey =
	'swimExit' | 'waveNextLoop' | 'offBikeOntoRun' | 'aboutKmIn' | 'hardPart' | 'beThereBy';

export type CourseWarningKey = 'noElevation' | 'elevationGaps' | 'waypointIgnored';

// ---------- GPX ----------

export interface TrackPoint {
	lat: number;
	lon: number;
	/** Elevation in metres, null when the GPX has none. */
	ele: number | null;
}

export interface Waypoint {
	lat: number;
	lon: number;
	name: string;
}

export interface ParsedGpx {
	name: string | null;
	points: TrackPoint[];
	waypoints: Waypoint[];
}

// ---------- Course ----------

export interface ProfilePoint {
	/** Distance from start along the track. */
	d: number;
	ele: number;
	lat: number;
	lon: number;
	/** Smoothed grade as a fraction (0.05 = 5%). */
	grade: number;
	/** Direction of travel in degrees, 0 = north, clockwise. Needed for wind. */
	heading: number;
}

export type SectionKind = 'flat' | 'climb' | 'descent' | 'rolling';

export interface Section {
	index: number;
	/** 1-based loop number. */
	loop: number;
	kind: SectionKind;
	startM: number;
	endM: number;
	gainM: number;
	lossM: number;
	avgGrade: number;
	maxGrade: number;
	/** Human label, e.g. "Climb 1", "Descent", "Run-in". */
	label: string;
	/** Translatable form of `label` (absent in courses analysed before engine 1.3.1). */
	labelKey?: SectionLabelKey;
	/** Number in the label ("Climb 2" → 2); absent when the label has none. */
	labelN?: number;
}

export interface AidStation {
	atM: number;
	label: string;
	source: 'gpx' | 'user';
}

export interface Course {
	distanceM: number;
	gainM: number;
	lossM: number;
	loops: number;
	/** Resampled, smoothed profile (about every 50 m). */
	profile: ProfilePoint[];
	sections: Section[];
	aidStations: AidStation[];
	start: { lat: number; lon: number };
	/** [minLon, minLat, maxLon, maxLat] */
	bbox: [number, number, number, number];
	/** Problems the user should see, e.g. "No elevation data in this file". */
	warnings: string[];
	/** Same as `warnings`, as keys (engine 1.3.1+). */
	warningKeys?: EngineText<CourseWarningKey>[];
}

// ---------- Inputs ----------

export interface AthleteInputs {
	swimPaceSPer100m: number;
	/** Null when the athlete has no power data; the plan then uses speed targets. */
	ftpW: number | null;
	position: 'tt' | 'road';
	runThresholdSPerKm: number;
	weightKg: number;
	sweatLPerH: number;
	salty: boolean;
	/**
	 * Effective drag (CdA) multiplier from post-race calibration (M7); 1 or omitted = the
	 * position default. Also absorbs rolling resistance and drafting differences.
	 */
	cdaFactor?: number;
	/**
	 * Carb-rate multiplier learned from the post-race fuel self-report; 1 or omitted = default.
	 * Clamped to `config.calibration.carbsFactorMin..carbsFactorMax`.
	 */
	carbsFactor?: number;
	/**
	 * Multiplier on the share of sweat replaced by drinking (self-report: drank more in the heat);
	 * 1 or omitted = default. Fluid still never exceeds the sweat rate or 800 ml/h.
	 */
	fluidFactor?: number;
	/**
	 * Extra hold back on the run learned from a fade (fraction, 0 to `config.calibration.holdBackMax`):
	 * the first block is this much slower and longer. 0 or omitted = default blocks.
	 */
	runHoldBack?: number;
}

export type Goal = { type: 'finish_strong' } | { type: 'target'; timeS: number };

export interface Conditions {
	tempC: number;
	/** Wind speed in m/s and the direction it blows FROM, degrees. */
	windMS: number;
	windFromDeg: number;
	/** Air temperature during the run, °C. Defaults to `tempC` (which then covers the whole race). */
	runTempC?: number;
}

export interface RaceSetup {
	distanceType: DistanceType;
	swimM: number;
	bikeM: number;
	runM: number;
	/** Local start time "HH:MM". */
	startTime: string;
	goal: Goal;
	/** Defaults from config when omitted (still air, about 20 °C). */
	conditions?: Conditions;
	/** Override default transition times. */
	t1S?: number;
	t2S?: number;
}

// ---------- Outputs ----------

/** Free tier: finish time, range and leg splits. */
export interface Prediction {
	engineVersion: string;
	totalS: number;
	rangeS: [number, number];
	swimS: number;
	t1S: number;
	bikeS: number;
	t2S: number;
	runS: number;
}

export interface BikeSectionPlan {
	sectionIndex: number;
	loop: number;
	kind: SectionKind;
	label: string;
	labelKey?: SectionLabelKey;
	labelN?: number;
	startM: number;
	endM: number;
	/** Average grade of the section as a fraction (0.06 = 6 %); negative on descents. */
	avgGrade: number;
	/** Steady target; null when mode is 'spin' or the athlete has no power data. */
	targetW: number | null;
	/** Upper limit on climbs. */
	capW: number | null;
	mode: 'steady' | 'cap' | 'spin';
	speedKmh: number;
	durationS: number;
	/** Short coaching cue, e.g. "Seated, don't chase riders". */
	cue: string;
	/** `cue` as parts (engine 1.3.1+), see `BikeCueKey`. */
	cueParts?: EngineText<BikeCueKey>[];
}

export interface RunBlock {
	startM: number;
	endM: number;
	paceSPerKm: number;
	label: 'hold back' | 'lock in' | 'empty it';
}

export interface FuelItem {
	/** Race clock in seconds; negative before the start. */
	atS: number;
	leg: 'pre' | 'bike' | 'run';
	/** Distance into the leg, null for race morning items. */
	atM: number | null;
	what: string;
	note: string;
	/** `what` / `note` as keys (engine 1.3.1+). */
	whatKey?: EngineText<FuelWhatKey>;
	noteKey?: EngineText<FuelNoteKey>;
	carbsG: number;
	caffeineMg: number;
	fluidMl: number;
	aidStation: boolean;
}

export interface CheerSpot {
	label: string;
	note: string;
	/** `label` / `note` as keys (engine 1.3.1+). */
	labelKey?: EngineText<CheerLabelKey>;
	noteKey?: EngineText<CheerNoteKey>;
	/** Local clock time "HH:MM". */
	clockTime: string;
	raceS: number;
}

/** Paid tier: everything in the prediction plus per-section targets, fuel and cheer times. */
export interface RacePlan extends Prediction {
	bike: {
		avgW: number | null;
		npW: number | null;
		intensityFactor: number | null;
		avgKmh: number;
		sections: BikeSectionPlan[];
	};
	run: { avgPaceSPerKm: number; blocks: RunBlock[] };
	swim: { paceSPer100m: number };
	fuel: {
		carbsGPerH: number;
		fluidMlPerH: number;
		sodiumMgPerH: number;
		items: FuelItem[];
	};
	cheer: CheerSpot[];
}

// ---------- Post-race review (M7) ----------

/** Actual leg times; null when unknown (e.g. no transition markers in the file). */
export interface ActualLegs {
	swimS: number | null;
	t1S: number | null;
	bikeS: number | null;
	t2S: number | null;
	runS: number | null;
}

/** What the athlete rode on one planned bike section (mapped by distance along the leg). */
export interface ActualBikeSection {
	sectionIndex: number;
	durationS: number;
	/** Null without power data. */
	avgW: number | null;
	npW: number | null;
	speedKmh: number;
}

/** Actual pace on one planned run block (index into `RacePlan.run.blocks`). */
export interface ActualRunBlock {
	index: number;
	durationS: number;
	paceSPerKm: number;
}

/** Optional self-report after the race. */
export interface FuelReport {
	carbs: 'all' | 'most' | 'half' | 'little' | null;
	fluid: 'more' | 'planned' | 'less' | null;
	stomach: 'none' | 'mild' | 'bad' | null;
}

/** Compact summary of the race as raced: derived on the device, never the raw file. */
export interface ActualRace {
	source: 'fit' | 'manual';
	legs: ActualLegs;
	bike: { avgW: number | null; npW: number | null; sections: ActualBikeSection[] };
	/** `kmPaces`: s per km for each full km of the run (last partial km normalised). */
	run: { blocks: ActualRunBlock[]; kmPaces: number[] };
	/** Average heart rate per leg, bpm. */
	hr: { swim: number | null; bike: number | null; run: number | null };
	fuel?: FuelReport | null;
}

export type LegKey = 'swim' | 't1' | 'bike' | 't2' | 'run';

export interface LegCompare {
	leg: LegKey;
	plannedS: number;
	actualS: number | null;
	/** actual − planned; positive = slower. */
	deltaS: number | null;
}

export interface BikeSectionCompare {
	sectionIndex: number;
	label: string;
	labelKey?: SectionLabelKey;
	labelN?: number;
	loop: number;
	kind: SectionKind;
	/** Planned steady target or climb cap (null without power). */
	plannedW: number | null;
	capW: number | null;
	actualW: number | null;
	actualNpW: number | null;
	plannedS: number;
	actualS: number | null;
	deltaS: number | null;
	/** actual / cap − 1 on capped climbs (0.08 = 8% over). */
	overCap: number | null;
}

export interface RunBlockCompare {
	index: number;
	label: RunBlock['label'];
	startM: number;
	endM: number;
	plannedPaceSPerKm: number;
	actualPaceSPerKm: number | null;
	deltaSPerKm: number | null;
}

export interface RaceReview {
	plannedS: number;
	/** Null unless every leg is known. */
	actualS: number | null;
	deltaS: number | null;
	legs: LegCompare[];
	bikeSections: BikeSectionCompare[];
	runBlocks: RunBlockCompare[];
	/** Time-weighted power over cap on capped climbs (0.08 = 8% over); null without data. */
	climbsOverCap: number | null;
	/** 1-based km from which the run stayed clearly slower than planned; null = no fade. */
	runFadeFromKm: number | null;
	/** One short line, e.g. "Bike: rode climbs 8% over cap, lost ~2 min on the run". */
	headline: string;
	/** Further short lines (swim, transitions, fade, fuel). */
	details: string[];
	/** `headline` as parts (English joins them with ", ") and `details` as keys (engine 1.3.1+). */
	headlineKeys?: EngineText<ReviewHeadlineKey>[];
	detailKeys?: EngineText<ReviewDetailKey>[];
}

export type ReviewHeadlineKey =
	| 'bikeClimbsOverCap'
	| 'bikeAbovePower'
	| 'bikePaced'
	| 'bikeOnPlan'
	| 'bikeSlower'
	| 'bikeFaster'
	| 'runLost'
	| 'runGained'
	| 'runOnPlan'
	| 'runOnlyLost'
	| 'runOnlyGained'
	| 'runOnlyOnPlan'
	| 'noVerdict';

export type ReviewDetailKey =
	| 'swimSlower'
	| 'swimFaster'
	| 'transitionsLonger'
	| 'bikeSplitSlower'
	| 'bikeSplitFaster'
	| 'runFaded'
	| 'fuelTookLess'
	| 'stomachBad'
	| 'stomachMild'
	| 'drankLess';

export type CalibrationReasonKey =
	| 'swimSlower'
	| 'swimFaster'
	| 'bikeMoreAero'
	| 'bikeMoreDrag'
	| 'runSlower'
	| 'runFaster'
	| 'carbsDown'
	| 'carbsUp'
	| 'fluidUp'
	| 'fluidDown'
	| 'runFaded'
	| 'holdBackLess'
	| 'ftpEstimate';

export type CalibrationNoteKey =
	| 'swimMismatch'
	| 'bikeNoSections'
	| 'bikeNoPower'
	| 'runOverpaced'
	| 'carbsAtLowest'
	| 'stomachLittleTaken'
	| 'fluidAtMax'
	| 'fluidMild'
	| 'holdBackAtMax'
	| 'ftpNeedsPower';

export type CalibrationKey = 'swim' | 'bike' | 'run' | 'carbs' | 'fluid' | 'runSplit' | 'ftp';

export interface CalibrationSuggestion {
	key: CalibrationKey;
	field:
		| 'swimPaceSPer100m'
		| 'cdaFactor'
		| 'runThresholdSPerKm'
		| 'carbsFactor'
		| 'fluidFactor'
		| 'runHoldBack'
		| 'ftpW';
	/** Current value; null only for `ftpW` when the athlete had no FTP (estimate). */
	from: number | null;
	/** Bounded, damped step towards `implied`. */
	to: number;
	/** Value that would have reproduced this race exactly. */
	implied: number;
	reason: string;
	/** `reason` as a key (engine 1.3.1+). */
	reasonKey?: EngineText<CalibrationReasonKey>;
}

export interface Calibration {
	suggestions: CalibrationSuggestion[];
	/** Why a leg was not calibrated (missing data, pacing problem, ...). */
	notes: string[];
	/** Same as `notes`, as keys (engine 1.3.1+). */
	noteKeys?: EngineText<CalibrationNoteKey>[];
}
