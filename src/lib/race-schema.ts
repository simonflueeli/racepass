/** Request schemas for the races API (shared by client and server). */
import { z } from 'zod';

import { MAX_GPX_BYTES, MAX_LOOPS } from '#lib/plan-flow.ts';
import { MAX_AID_LABEL, MAX_AID_STATIONS } from '#lib/aid-stations.ts';

/** Whole request: two GPX files plus JSON overhead. */
export const MAX_BODY_BYTES = 2 * MAX_GPX_BYTES + 256 * 1024;

const gpxFile = z.object({
	fileName: z.string().max(255),
	// Length is a cheap pre-check; the byte size is verified again on the server.
	text: z.string().min(1).max(MAX_GPX_BYTES, 'GPX file is larger than 10 MB')
});

const isoDate = z.union([z.literal(''), z.iso.date()]);
const startTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');
const raceName = z.string().trim().max(120);

const aidStation = z.object({
	atM: z.number().finite().min(0).max(1_000_000),
	label: z.string().trim().min(1).max(MAX_AID_LABEL),
	source: z.enum(['gpx', 'user'])
});
export const aidStationsSchema = z.array(aidStation).max(MAX_AID_STATIONS);

const raceDetails = z.object({
	name: raceName,
	distanceType: z.enum(['sprint', 'olympic', '70.3', 'full', 'custom']),
	customSwimM: z.number().positive().max(20_000).nullable(),
	customBikeKm: z.number().positive().max(1_000).nullable(),
	customRunKm: z.number().positive().max(300).nullable(),
	date: isoDate,
	startTime
});

export const athleteInputsSchema = z.object({
	swimPaceSPer100m: z.number().min(30).max(400),
	ftpW: z.number().min(50).max(700).nullable(),
	position: z.enum(['tt', 'road']),
	runThresholdSPerKm: z.number().min(100).max(1000),
	weightKg: z.number().min(25).max(250),
	sweatLPerH: z.number().min(0).max(4),
	salty: z.boolean(),
	/** Calibrated drag factor from a post-race review (M7); bounds as in the engine config. */
	cdaFactor: z.number().min(0.75).max(1.35).optional(),
	/** Learned from review self-reports and run fades; bounds as in `config.calibration`. */
	carbsFactor: z.number().min(0.75).max(1).optional(),
	fluidFactor: z.number().min(0.8).max(1.25).optional(),
	runHoldBack: z.number().min(0).max(0.03).optional()
});

const goal = z.discriminatedUnion('type', [
	z.object({ type: z.literal('finish_strong') }),
	z.object({ type: z.literal('target'), timeS: z.number().int().min(600).max(172_800) })
]);

export const createRaceSchema = z
	.object({
		race: raceDetails,
		bikeGpx: gpxFile,
		runGpx: gpxFile.nullable().default(null),
		/** Manual loop count for the bike course; null = auto-detect. */
		bikeLoops: z.number().int().min(1).max(MAX_LOOPS).nullable().default(null),
		aidStations: aidStationsSchema.nullable().default(null),
		athlete: z.object({ goal, inputs: athleteInputsSchema })
	})
	.refine(
		(v) =>
			v.race.distanceType !== 'custom' ||
			(v.race.customSwimM && v.race.customBikeKm && v.race.customRunKm),
		{ message: 'Custom races need swim, bike and run distances', path: ['race'] }
	);

export type CreateRaceInput = z.infer<typeof createRaceSchema>;

export const patchRaceSchema = z
	.object({
		name: raceName.min(1).optional(),
		date: isoDate.optional(),
		startTime: startTime.optional(),
		aidStations: aidStationsSchema.optional(),
		runAidStations: aidStationsSchema.optional()
	})
	.strict()
	.refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change' });

export type PatchRaceInput = z.infer<typeof patchRaceSchema>;
