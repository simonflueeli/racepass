import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { getFullPlan } from '#lib/server/plans.ts';
import {
	actualFromRow,
	deleteReview,
	getResult,
	listFitFiles,
	requireReviewAccess,
	requireReviewOwner,
	saveFuelReport,
	saveReview
} from '#lib/server/review.ts';
import { readJsonBody } from '#lib/server/body.ts';
import { MAX_REVIEW_BODY_BYTES, patchReviewSchema, reviewSchema } from '#lib/review-schema.ts';

/**
 * PUT: store the derived race summary (never the raw file). 401 signed out, 404 not your race,
 * 403 without a Race Pass, 409 before race day, 413 too large, 400 invalid.
 */
export const PUT: RequestHandler = async (event) => {
	const user = requireUser(event);
	const db = getDb();
	const race = await requireReviewAccess(db, user.id, event.params.id);
	const body = await readJsonBody(event.request, MAX_REVIEW_BODY_BYTES);
	const parsed = reviewSchema.safeParse(body);
	if (!parsed.success) error(400, parsed.error.issues[0]?.message ?? 'Invalid review');
	const full = await getFullPlan(db, getFiles(), user.id, race.id);
	if (full.locked) error(403, 'Race Pass required');
	await saveReview(
		db,
		getFiles(),
		race,
		{ version: full.planVersion, plan: full.plan },
		parsed.data
	);
	return json({ ok: true });
};

/** PATCH { fuel }: the optional fuel self-report. */
export const PATCH: RequestHandler = async (event) => {
	const user = requireUser(event);
	const db = getDb();
	const race = await requireReviewAccess(db, user.id, event.params.id);
	const parsed = patchReviewSchema.safeParse(await readJsonBody(event.request, 4096));
	if (!parsed.success) error(400, parsed.error.issues[0]?.message ?? 'Invalid request');
	await saveFuelReport(db, race.id, parsed.data.fuel);
	return json({ ok: true });
};

/**
 * GET: the stored race summary (the owner's own data, also after the Race Pass ended). 404 when
 * there is none. The plan comparison stays on the (paid) review page.
 */
export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const db = getDb();
	const race = await requireReviewOwner(db, user.id, event.params.id);
	const row = await getResult(db, race.id);
	if (!row) error(404, 'No review for this race');
	const files = await listFitFiles(db, race.id);
	return json({
		actual: actualFromRow(row),
		fileName: row.fileName,
		hasFile: files.length > 0,
		files,
		importedAt: row.importedAt
	});
};

/** DELETE: remove the review and the opt-in files (owner only, also after access ended). */
export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	const db = getDb();
	const race = await requireReviewOwner(db, user.id, event.params.id);
	await deleteReview(db, getFiles(), user.id, race.id);
	return json({ ok: true });
};
