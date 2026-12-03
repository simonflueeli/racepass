import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import {
	getResult,
	removeFitFile,
	requireReviewAccess,
	requireReviewOwner,
	storeFitFile
} from '#lib/server/review.ts';
import { readBodyBytes } from '#lib/server/body.ts';
import { MAX_FIT_UPLOAD_BYTES, isFitFile } from '#lib/review-schema.ts';

/**
 * PUT (opt-in only): keep the original .FIT file in the account. Body = the raw file,
 * `x-file-name` header = its name (URI-encoded). 413 over 10 MB, 415 when it is not one complete
 * FIT file, 409 when there is no review yet.
 */
export const PUT: RequestHandler = async (event) => {
	const user = requireUser(event);
	const db = getDb();
	const race = await requireReviewAccess(db, user.id, event.params.id);
	const bytes = await readBodyBytes(event.request, MAX_FIT_UPLOAD_BYTES);
	if (!isFitFile(bytes)) error(415, 'This is not a .FIT file');
	const raw = event.request.headers.get('x-file-name');
	let name: string | null;
	try {
		name = raw ? decodeURIComponent(raw).slice(0, 255) : null;
	} catch {
		name = null;
	}
	await storeFitFile(db, getFiles(), user.id, race.id, bytes, name);
	return json({ ok: true, bytes: bytes.byteLength });
};

/** GET: download the kept file (owner only, also after access ended). */
export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const db = getDb();
	const race = await requireReviewOwner(db, user.id, event.params.id);
	const row = await getResult(db, race.id);
	const obj = row?.r2FitKey ? await getFiles().get(row.r2FitKey) : null;
	if (!obj) error(404, 'No file kept for this race');
	return new Response(obj.body, {
		headers: {
			'content-type': 'application/vnd.ant.fit',
			'content-disposition': 'attachment; filename="activity.fit"',
			'cache-control': 'private, no-store'
		}
	});
};

/** DELETE: remove the kept file, the review stays (owner only, also after access ended). */
export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	const db = getDb();
	const race = await requireReviewOwner(db, user.id, event.params.id);
	await removeFitFile(db, getFiles(), race.id);
	return json({ ok: true });
};
