/**
 * All engine tuning constants (SI units: m, s, W, kg, m/s unless the name says otherwise).
 * Each constant: unit + one-line rationale. Physics uses typical age-group values (owner decision,
 * M1 review): the mockup example (70.3, FTP 280 W, 2 × 45 km loops, ~1,080 m climbing) keeps the
 * mockup's power, run and fuel targets and predicts ≈ 5:03 (see calibration.test.ts).
 * Changing a value changes outputs: bump ENGINE_VERSION.
 */

import type { DistanceType } from './types';

/** Distance categories used by tables below ('custom' is mapped to one of these). */
export type DistanceCategory = Exclude<DistanceType, 'custom'>;

export const config = {
	geo: {
		/** m. Mean Earth radius (IUGG); standard for haversine. */
		earthRadiusM: 6371008.8
	},

	gpx: {
		/** bytes. F1 acceptance: GPX up to 10 MB. Larger strings are rejected before regex work. */
		maxBytes: 10 * 1024 * 1024
	},

	course: {
		/** m. Profile resampling step; fine enough for 400 m climbs, coarse enough to be fast. */
		resampleStepM: 50,
		/** m. Elevation moving-average window; removes GPS/DEM jitter shorter than ~2 samples. */
		smoothWindowM: 100,
		/** fraction. Grades beyond ±25% are treated as GPS spikes and clamped. */
		maxAbsGrade: 0.25,
		/** m. Shorter tracks are not a course (probably a broken file). */
		minCourseM: 200,
		/** m. Track coming back within this radius of the start counts as a lap return. */
		loopReturnRadiusM: 150,
		/** m. A lap must be at least this long (filters out GPS dither around the start). */
		minLoopM: 2000,
		/** fraction of total. A lap must also cover this share of the course. */
		minLoopFraction: 0.1,
		/** m. Window for the grade used to find climbs/descents (ignores single-sample spikes). */
		climbDetectWindowM: 200,
		/** fraction. Points steeper than this are candidates for a climb run. */
		climbEntryGrade: 0.02,
		/** fraction. A climb must average more than this (doc: sustained grade > 3%). */
		climbMinAvgGrade: 0.03,
		/** m. ... over at least this distance (doc: ≥ 400 m). */
		climbMinLengthM: 400,
		/** m. Two climb runs separated by a shorter dip are one climb. */
		climbMergeGapM: 300,
		/** m. Chunk length used to tell flat from rolling between climbs. */
		terrainChunkM: 1000,
		/** m per km. Up-and-down beyond the net change; above this a stretch is "rolling". */
		rollingMinUndulationMPerKm: 8,
		/** m. Flat/rolling sections shorter than this are merged into a neighbour. */
		minSectionM: 2000,
		/** count. Upper bound of sections per loop (F1: 3–8 per loop). */
		maxSectionsPerLoop: 8,
		/** count. Lower bound of sections per loop when the loop is long enough to split. */
		minSectionsPerLoop: 3,
		/** m. Waypoints farther than this from the track are not aid stations. */
		aidSnapM: 250,
		/** m. Aid stations closer than this along the track are duplicates. */
		aidDedupeM: 200,
		/** Waypoint names that mark an aid station (case-insensitive substrings). */
		aidKeywords: [
			'aid',
			'feed',
			'verpflegung',
			'ravito',
			'ravitaillement',
			'water',
			'station',
			'drink',
			'food'
		],
		/** count. Files with at most this many waypoints use all of them as aid stations. */
		aidAllWaypointsMax: 10
	},

	bike: {
		/** m/s². Standard gravity. */
		gravity: 9.80665,
		/** kg. Bike + bottles + kit added to rider weight (doc: weight + ~9 kg). */
		bikeMassKg: 9,
		/** dimensionless. Typical age-grouper: race tyres on decent roads (owner decision, M1 review). */
		crr: 0.004,
		/** m². CdA: typical age-group TT position vs road bike on the drops (owner decision). */
		cdaM2: { tt: 0.24, road: 0.32 },
		/** fraction. Clean, waxed/lubed race drivetrain loses ~2%. */
		drivetrainEfficiency: 0.98,
		/** J/(kg·K). Specific gas constant of dry air. */
		airGasConstant: 287.05,
		/** Pa. Sea-level standard pressure. */
		seaLevelPressurePa: 101325,
		/**
		 * Flat target as a fraction of FTP by distance: [conservative, default, max for target goal].
		 * 70.3 default 0.75 (210 W at FTP 280, as in the mockup) gives IF ≈ 0.77 with capped climbs.
		 */
		intensity: {
			sprint: [0.88, 0.92, 0.95],
			olympic: [0.83, 0.86, 0.9],
			'70.3': [0.72, 0.75, 0.77],
			full: [0.65, 0.68, 0.72]
		} as Record<DistanceCategory, [number, number, number]>,
		/** fraction of FTP. Climb cap by distance (doc: ≈ 0.89–0.91 × FTP for 70.3; 255 W at FTP 280). */
		climbCapOfFtp: { sprint: 1.0, olympic: 0.96, '70.3': 0.91, full: 0.84 } as Record<
			DistanceCategory,
			number
		>,
		/** fraction of cap. Power ridden on steep climb parts: just under the cap, which is a ceiling. */
		climbRideOfCap: 0.96,
		/** fraction. Climb parts flatter than this are ridden at the flat target, not the cap. */
		climbCapMinGrade: 0.02,
		/**
		 * Power change per unit grade in steady sections (3 → +6% at +2%, −6% at −2%). Pushing the
		 * rises and easing the dips is faster than constant power for the same average.
		 */
		gradePowerGain: 3,
		/** fraction of flat target. Rolling terrain: a touch easier to absorb the surges. */
		rollingOfTarget: 0.98,
		/** fraction of flat target. Last flat of a loop: ease off a little before the turn/T2. */
		runInOfTarget: 0.95,
		/** fraction of flat target. Spinning on descents: light pressure to keep legs moving. */
		spinOfTarget: 0.5,
		/** fraction. Steeper descent grades switch to spin (doc: grade < about −3%). */
		spinBelowGrade: -0.03,
		/** m/s. Above ~52 km/h extra watts buy almost no time: spin instead. */
		spinAboveSpeedMS: 52 / 3.6,
		/** m/s. Braking/cornering limit on descents (~65 km/h). */
		maxSpeedMS: 65 / 3.6,
		/** m/s. Floor so a walking-pace solution never explodes the time (~6 km/h). */
		minSpeedMS: 6 / 3.6,
		/** W. Cap bonus when a climb faces a real headwind (mockup: +5 W). */
		headwindCapBonusW: 5,
		/** m/s. Mean headwind on a climb above which the bonus applies. */
		headwindCapMinMS: 2,
		/** W. Targets and caps are rounded to this step for stickers. */
		roundW: 5,
		/** W/kg. FTP estimate without a power meter: conservative age-group value. */
		noFtpWPerKg: 2.6,
		/** s. Rolling window for Normalized Power (Coggan definition). */
		npWindowS: 30,
		/** iterations. Bisection steps when solving speed and the target-goal intensity. */
		speedSolveIterations: 40,
		goalSolveIterations: 24
	},

	run: {
		/** × threshold pace by distance (doc: sprint 1.00, olympic 1.04, 70.3 1.10, full 1.20). */
		paceFactor: { sprint: 1.0, olympic: 1.04, '70.3': 1.1, full: 1.2 } as Record<
			DistanceCategory,
			number
		>,
		/** fraction of run distance. Block boundaries (70.3: km 5 and km 16 of 21.1). */
		blockFractions: [5 / 21.1, 16 / 21.1],
		/** pace multiplier per block: hold back +2%, lock in 0, empty it −3%. */
		blockPaceFactors: [1.02, 1.0, 0.97],
		/**
		 * × `AthleteInputs.runHoldBack`. A calibrated extra hold back (after a fade) also makes the
		 * first block longer: its end moves by this × runHoldBack of its length (0.03 → 30% longer,
		 * 70.3: km 5 → km 6.5). The pace of the first block grows by runHoldBack itself.
		 */
		holdBackLengthPerUnit: 10,
		/** m. Block boundaries are rounded to this. */
		blockRoundM: 100,
		/** °C. No heat penalty at or below this temperature. */
		heatThresholdC: 20,
		/** fraction per °C. Pace slowdown above the threshold (~0.4%/°C, endurance heat studies). */
		heatPerDegC: 0.004,
		/** × grade. Uphill time cost: 1% grade ≈ +3% time. */
		uphillCostPerGrade: 3.0,
		/** × grade. Downhill benefit: 1% down ≈ −1.8% time. */
		downhillGainPerGrade: 1.8,
		/** fraction. Downhill benefit stops growing beyond −8% (braking on steep descents). */
		downhillMaxGrade: -0.08,
		/** count. Laps assumed for cheer spots when no run course is given (70.3 and full). */
		assumedLapsLong: 2,
		/** m. Resolution of the run time-at-distance table. */
		stepM: 100
	},

	swim: {
		/** s per 100 m added to the pool pace (sighting, open water, race start). */
		paceAddSPer100m: 1
	},

	transitions: {
		/** s. Default T1/T2 by distance (doc: 70.3 T1 4:00, T2 2:30). */
		t1S: { sprint: 120, olympic: 180, '70.3': 240, full: 360 } as Record<DistanceCategory, number>,
		t2S: { sprint: 90, olympic: 120, '70.3': 150, full: 240 } as Record<DistanceCategory, number>
	},

	range: {
		/** × total. Likely range; slower outcomes are a bit more likely than faster ones. */
		lowFactor: 0.98,
		highFactor: 1.027
	},

	conditions: {
		/** Default race conditions when none are given: still air, mild temperature. */
		default: { tempC: 20, windMS: 0, windFromDeg: 0 }
	},

	/** Custom races are mapped to a category by bike distance (m). */
	customCategoryBikeM: { sprint: 30000, olympic: 60000, '70.3': 120000 },

	fuel: {
		/** g/h on the bike by distance (doc: sprint 30, olympic 60, 70.3 80, full 90). */
		bikeCarbsGPerH: { sprint: 30, olympic: 60, '70.3': 80, full: 90 } as Record<
			DistanceCategory,
			number
		>,
		/** g/h. Extra carbs per 0.1 IF above 0.75 (harder riding burns more carbohydrate). */
		carbsPerIfStepG: 5,
		/** fraction of sweat loss replaced by drinking (doc: never more than you sweat). */
		fluidReplaceFraction: 0.8,
		/** °C. The athlete's sweat rate is taken as measured at or below this temperature. */
		sweatHeatThresholdC: 20,
		/**
		 * fraction per °C. Sweat loss grows ~3% per °C above the threshold (heat studies: roughly
		 * +30% at 30 °C). Drinking still never exceeds the entered sweat rate or the cap below.
		 */
		sweatHeatPerDegC: 0.03,
		/** ml/h. Upper limit of fluid intake (doc: min(sweat rate, 0.8 L/h)). */
		maxFluidMlPerH: 800,
		/** ml. Fluid rate is rounded to this. */
		fluidRoundMl: 50,
		/** mg/h. Sodium: normal vs salty sweater. */
		sodiumMgPerH: 700,
		sodiumSaltyMgPerH: 1000,
		/** Product library (g carbs, mg caffeine). */
		products: {
			gel: { carbsG: 25, caffeineMg: 0 },
			caffeineGel: { carbsG: 25, caffeineMg: 75 },
			bar: { carbsG: 40, caffeineMg: 0 },
			bottle: { carbsG: 60, caffeineMg: 0, fluidMl: 750 },
			cola: { carbsG: 30, caffeineMg: 30 }
		},
		/** Race morning by distance: breakfast time (s before start) and carbs (g); pre-start gel. */
		breakfast: {
			sprint: { atS: -2 * 3600, carbsG: 60 },
			olympic: { atS: -2.5 * 3600, carbsG: 90 },
			'70.3': { atS: -3 * 3600, carbsG: 120 },
			full: { atS: -3 * 3600, carbsG: 150 }
		} as Record<DistanceCategory, { atS: number; carbsG: number }>,
		/** s before start for the start-pen gel; 250 ml water with it. */
		preGelAtS: -20 * 60,
		preGelWaterMl: 250,
		/** s of bike time: water only before this, so heart rate settles. */
		waterOnlyS: 10 * 60,
		/** s of bike time: first bottle with carb mix. */
		firstBottleS: 20 * 60,
		/** s. Spacing between bike items (doc: every ~20–35 min). */
		bikeIntervalS: 25 * 60,
		/** s. Allowed shift of a slot to hit an aid station or leave a climb. */
		maxShiftS: 15 * 60,
		/** s. No new item in the last minutes of the bike (stomach settles before T2). */
		bikeEndQuietS: 7 * 60,
		/** × bottle duration. A gap this long without a bottle gets an extra one (frame/aid refill). */
		bottleGapFactor: 1.5,
		/** s. No bottle swap closer than this to the end of the bike. */
		bottleSwapMinLeftS: 25 * 60,
		/** fraction of bike time. Last solid food before this point (doc: ~65%). */
		solidsBeforeFraction: 0.65,
		/** fraction of bike time. Caffeine only in the last third. */
		caffeineAfterFraction: 2 / 3,
		/** s. Minimum time between two caffeine items. */
		caffeineGapS: 60 * 60,
		/** g. Skip a slot when the remaining need per slot is below this. */
		minSlotNeedG: 12,
		/** g. Use a bar instead of a gel when the need per slot is at least this. */
		barNeedG: 30,
		/** m. Items moved off a climb go this far past its top. */
		afterClimbM: 300,
		/** s. Run gels every ~30 min (mockup: km 7 and km 13 at 4:51/km). */
		runGelIntervalS: 30 * 60,
		/** s. Runs shorter than this get water only. */
		runGelMinRunS: 45 * 60,
		/** fraction of run. Caffeine allowed from here on the run. */
		runCaffeineAfterFraction: 0.5,
		/** fraction of run. Cola from here to the finish (doc: last ~20%). */
		runColaFromFraction: 0.8,
		/** m. First run water point when the course has no aid stations. */
		runFirstWaterM: 2000
	},

	cheer: {
		/** s. "Be there by" margin before the finish time (mockup: 12 min). */
		finishEarlyS: 12 * 60
	},

	/** Post-race review verdict (M7). */
	review: {
		/** fraction. Climb power more than this over the cap counts as "over cap". */
		climbOverCapTolerance: 0.03,
		/** fraction. Bike average power more than this above the plan counts as over-paced. */
		bikeOverPlanTolerance: 0.04,
		/** s. Leg deltas smaller than this are "on plan". */
		legDeltaMinS: 60,
		/** s. Transitions (T1 + T2) more than this over plan get a line. */
		transitionsDeltaMinS: 30,
		/** fraction. A km slower than planned by more than this counts towards a fade. */
		fadeSlowerFraction: 0.04,
		/** fraction of run. A fade is only reported from this point on (early kms are noise). */
		fadeMinFraction: 0.25,
		/** count. Faster kms allowed inside a fade (aid-station surges, a downhill). */
		fadeExceptions: 1
	},

	/**
	 * Personal calibration from a review (M7). Each step moves an input only part of the way to
	 * the value that would have reproduced the race (`blend`), and at most by the max step: one
	 * race is noisy (course length, wind, a bad day).
	 */
	calibration: {
		/** fraction. Share of the gap between current and implied value applied per review. */
		blend: 0.5,
		/** s per 100 m. Largest swim pace change per review; smaller changes are skipped. */
		swimMaxStepS: 5,
		swimMinChangeS: 1,
		/** s per 100 m. Implied swim paces outside this range are bad data (wrong file or course). */
		swimPaceBounds: [50, 300] as [number, number],
		/** fraction of current. Largest run threshold change per review; smaller ones skipped. */
		runMaxStepFraction: 0.03,
		runMinChangeS: 2,
		/** Slower-than-planned runs are not blamed on fitness when the climbs were over the cap. */
		runOverpacedGuard: true,
		/** dimensionless. Largest CdA factor change per review and the absolute bounds. */
		cdaMaxStep: 0.06,
		cdaMin: 0.75,
		cdaMax: 1.35,
		cdaMinChange: 0.01,
		/**
		 * Fuel self-report → `AthleteInputs.carbsFactor` (multiplier on the carb rate). Stomach trouble
		 * after taking in most of the plan lowers it (bad −10%, mild −5%); a clean race with everything
		 * taken in moves a lowered factor back up. Never above the default from a self-report.
		 */
		carbsStepBad: 0.1,
		carbsStepMild: 0.05,
		carbsStepUp: 0.05,
		carbsFactorMin: 0.75,
		carbsFactorMax: 1,
		/**
		 * "Drank more than planned" in the heat → `AthleteInputs.fluidFactor` (multiplier on the share
		 * of sweat replaced). Drinking still never exceeds the entered sweat rate or 800 ml/h.
		 */
		fluidStep: 0.1,
		fluidFactorMin: 0.8,
		fluidFactorMax: 1.25,
		/** °C. Hottest leg at or above this counts as a hot race for the fluid step. */
		fluidHotC: 25,
		/**
		 * Run fade → `AthleteInputs.runHoldBack` (extra fraction on the hold-back pace, longer first
		 * block). Strong fade, over-paced climbs or a too-fast start: +0.01; a milder fade: +0.005; an
		 * even or negative-split run relaxes a calibrated hold back by 0.005.
		 */
		holdBackStep: 0.01,
		holdBackMildStep: 0.005,
		holdBackRelaxStep: 0.005,
		holdBackMax: 0.03,
		/** fraction. Mean pace after the fade this much slower than planned is a strong fade. */
		fadeStrongFraction: 0.06,
		/** fraction. Hold-back block run this much faster than planned counts as a too-fast start. */
		fastStartFraction: 0.02,
		/**
		 * FTP estimate for athletes without an FTP whose race file has power: NP / assumed IF. The IF
		 * is the upper end of typical race intensity by distance, so the estimate errs low (safer
		 * targets). Rounded to 5 W and kept within the bounds; needs this much bike time with power.
		 */
		ftpAssumedIf: { sprint: 0.95, olympic: 0.9, '70.3': 0.8, full: 0.72 } as Record<
			DistanceCategory,
			number
		>,
		ftpEstimateBounds: [100, 450] as [number, number],
		ftpMinBikeS: 20 * 60,
		/** fraction of bike time. Power data needed on at least this share to calibrate aero. */
		bikeMinPowerCoverage: 0.8,
		/** Bisection range and steps when solving the implied CdA factor. */
		solveLo: 0.5,
		solveHi: 2,
		solveIterations: 40
	}
};
