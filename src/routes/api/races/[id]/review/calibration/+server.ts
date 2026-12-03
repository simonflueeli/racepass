import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { applyCalibration, requireReviewAccess } from '#lib/server/review.ts';
import { readJsonBody } from '#lib/server/body.ts';
import { applyCalibrationSchema } from '#lib/review-schema.ts';

/**
 * POST { keys }: write the chosen calibration suggestions to the athlete profile. The numbers are
 * recomputed on the server from the stored review; the client only says which ones to use.
 */
export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const db = getDb();
	const race = await requireReviewAccess(db, user.id, event.params.id);
	const parsed = applyCalibrationSchema.safeParse(await readJsonBody(event.request, 1024));
	if (!parsed.success) error(400, parsed.error.issues[0]?.message ?? 'Invalid request');
	return json(await applyCalibration(db, getFiles(), user.id, race, parsed.data.keys));
};
