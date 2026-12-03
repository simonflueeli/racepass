/**
 * Engine contract. UI and server code depend only on these types and the functions in index.ts.
 * Units are SI unless the name says otherwise: metres, seconds, watts, kg. `*Kmh`, `*Ml`, `*G`, `*Mg`
 * suffixes mark the exceptions.
 */

export type DistanceType = 'sprint' | 'olympic' | '70.3' | 'full' | 'custom';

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
	/** Human label, e.g. "Climb 1", "Descent", "Run-in to town". */
	label: string;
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
	carbsG: number;
	caffeineMg: number;
	fluidMl: number;
	aidStation: boolean;
}

export interface CheerSpot {
	label: string;
	note: string;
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
