/** Request schemas for the review API (M7), shared by client and server. */
import { z } from 'zod';

export { MAX_FIT_UPLOAD_BYTES, MAX_REVIEW_BODY_BYTES } from '#lib/review/limits.ts';

const legS = z
	.number()
	.finite()
	.min(0)
	.max(24 * 3600)
	.nullable();
const watts = z.number().finite().min(0).max(2500).nullable();
const pace = z.number().finite().min(60).max(3600);
const bpm = z.number().finite().min(25).max(250).nullable();

export const fuelReportSchema = z
	.object({
		carbs: z.enum(['all', 'most', 'half', 'little']).nullable(),
		fluid: z.enum(['more', 'planned', 'less']).nullable(),
		stomach: z.enum(['none', 'mild', 'bad']).nullable()
	})
	.strict();

export const reviewSchema = z
	.object({
		source: z.enum(['fit', 'manual']),
		fileName: z.string().trim().max(255).nullable().default(null),
		legs: z
			.object({ swimS: legS, t1S: legS, bikeS: legS, t2S: legS, runS: legS })
			.strict()
			.refine((l) => Object.values(l).some((v) => v !== null && v > 0), {
				message: 'Enter at least one split'
			}),
		bike: z
			.object({
				avgW: watts,
				npW: watts,
				sections: z
					.array(
						z
							.object({
								sectionIndex: z.number().int().min(0).max(500),
								durationS: z
									.number()
									.finite()
									.positive()
									.max(24 * 3600),
								avgW: watts,
								npW: watts,
								speedKmh: z.number().finite().min(0).max(150)
							})
							.strict()
					)
					.max(200)
			})
			.strict(),
		run: z
			.object({
				blocks: z
					.array(
						z
							.object({
								index: z.number().int().min(0).max(9),
								durationS: z
									.number()
									.finite()
									.positive()
									.max(24 * 3600),
								paceSPerKm: pace
							})
							.strict()
					)
					.max(10),
				kmPaces: z.array(pace).max(60)
			})
			.strict(),
		hr: z.object({ swim: bpm, bike: bpm, run: bpm }).strict(),
		fuel: fuelReportSchema.nullable().optional()
	})
	.strict();

export type ReviewInput = z.infer<typeof reviewSchema>;

export const patchReviewSchema = z.object({ fuel: fuelReportSchema }).strict();

export const applyCalibrationSchema = z
	.object({
		keys: z
			.array(z.enum(['swim', 'bike', 'run', 'carbs', 'fluid', 'runSplit', 'ftp']))
			.min(1)
			.max(7)
	})
	.strict();

/**
 * True when `bytes` look like one complete FIT file: 12- or 14-byte header, ".FIT" signature,
 * and header + data size + 2-byte CRC equal to the file length.
 */
export function isFitFile(bytes: Uint8Array): boolean {
	if (bytes.byteLength < 14) return false;
	const headerSize = bytes[0];
	if (headerSize !== 12 && headerSize !== 14) return false;
	if (String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) !== '.FIT') return false;
	const dataSize = (bytes[4] | (bytes[5] << 8) | (bytes[6] << 16) | (bytes[7] << 24)) >>> 0;
	return dataSize > 0 && headerSize + dataSize + 2 === bytes.byteLength;
}
