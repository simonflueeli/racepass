import type { AidStation, AthleteInputs, DistanceType, Goal } from '#lib/engine-client.ts';

export interface RaceDetails {
	name: string;
	distanceType: DistanceType;
	/** Only used when distanceType is 'custom'. */
	customSwimM: number | null;
	customBikeKm: number | null;
	customRunKm: number | null;
	/** ISO date "YYYY-MM-DD" or empty. */
	date: string;
	/** "HH:MM" */
	startTime: string;
}

export interface GpxFile {
	fileName: string;
	text: string;
}

export type FtpMode = 'ftp' | '20min' | 'none';

/** Athlete numbers as entered. `inputs.ftpW` is already derived (0.95 x 20-min power, or null). */
export interface AthleteDraft {
	goal: Goal;
	inputs: AthleteInputs;
	ftpMode: FtpMode;
	twentyMinW: number | null;
}

/** What is saved to the profile for the next race (no goal). */
export type AthleteProfile = Omit<AthleteDraft, 'goal'> & {
	/** ms; compared with the account copy (`GET /api/me/profile`) to prefill the newer one. */
	updatedAt?: number;
};

export interface Draft {
	v: 1;
	race: RaceDetails;
	bikeGpx: GpxFile | null;
	runGpx: GpxFile | null;
	/** Manual bike loop count (1-6); null/undefined = auto-detect. */
	bikeLoops?: number | null;
	/** Aid stations after user edits; null = use the ones found in the GPX. */
	aidStations: AidStation[] | null;
	athlete: AthleteDraft | null;
	updatedAt: number;
}

export function emptyRace(): RaceDetails {
	return {
		name: '',
		distanceType: '70.3',
		customSwimM: null,
		customBikeKm: null,
		customRunKm: null,
		date: '',
		startTime: '08:00'
	};
}

export function emptyDraft(): Draft {
	return {
		v: 1,
		race: emptyRace(),
		bikeGpx: null,
		runGpx: null,
		aidStations: null,
		athlete: null,
		updatedAt: Date.now()
	};
}
