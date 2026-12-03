import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import {
	getFitFile,
	MAX_FIT_FILES,
	removeFitFile,
	requireReviewAccess,
	requireReviewOwner,
	storeFitFile,
	type FileSport
} from '#lib/server/review.ts';
import { readBodyBytes } from '#lib/server/body.ts';
import { MAX_FIT_UPLOAD_BYTES, isFitFile } from '#lib/review-schema.ts';

const SPORTS = new Set(['swim', 'bike', 'run', 'multi']);

/** `?slot=1..3` (default 1 for GET/PUT; DELETE without a slot removes every kept file). */
function slotOf(url: URL, fallback: number | null): number | null {
	const raw = url.searchParams.get('slot');
	if (raw === null) return fallback;
	const n = Number(raw);
	if (!Number.isInteger(n) || n < 1 || n > MAX_FIT_FILES) error(400, 'Invalid file slot');
	return n;
}

/**
 * PUT (opt-in only): keep an original .FIT file in the account, up to 3 per race (separate swim,
 * bike and run files). Body = the raw file, `?slot=1..3`, `x-file-name` header = its name
 * (URI-encoded), `x-file-sport` = swim | bike | run | multi (found on the device). 413 over 10 MB,
 * 415 when it is not one complete FIT file, 409 when there is no review yet.
 */
export const PUT: RequestHandler = async (event) => {
	const user = requireUser(event);
	const db = getDb();
	const race = await requireReviewAccess(db, user.id, event.params.id);
	const slot = slotOf(event.url, 1) as number;
	const bytes = await readBodyBytes(event.request, MAX_FIT_UPLOAD_BYTES);
	if (!isFitFile(bytes)) error(415, 'This is not a .FIT file');
	const raw = event.request.headers.get('x-file-name');
	let name: string | null;
	try {
		name = raw ? decodeURIComponent(raw).slice(0, 255) : null;
	} catch {
		name = null;
	}
	const sportRaw = event.request.headers.get('x-file-sport');
	const sport = (sportRaw && SPORTS.has(sportRaw) ? sportRaw : null) as FileSport;
	await storeFitFile(db, getFiles(), user.id, race.id, slot, bytes, name, sport);
	return json({ ok: true, slot, bytes: bytes.byteLength });
};

/** GET `?slot=n`: download a kept file (owner only, also after access ended). */
export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const db = getDb();
	const race = await requireReviewOwner(db, user.id, event.params.id);
	const slot = slotOf(event.url, 1) as number;
	const row = await getFitFile(db, race.id, slot);
	const obj = row ? await getFiles().get(row.r2Key) : null;
	if (!obj) error(404, 'No file kept for this race');
	const name = slot > 1 ? `activity-${slot}.fit` : 'activity.fit';
	return new Response(obj.body, {
		headers: {
			'content-type': 'application/vnd.ant.fit',
			'content-disposition': `attachment; filename="${name}"`,
			'cache-control': 'private, no-store'
		}
	});
};

/** DELETE `?slot=n` (or all): remove kept files, the review stays (owner only, also after access ended). */
export const DELETE: RequestHandler = async (event) => {
	const user = requireUser(event);
	const db = getDb();
	const race = await requireReviewOwner(db, user.id, event.params.id);
	await removeFitFile(db, getFiles(), user.id, race.id, slotOf(event.url, null));
	return json({ ok: true });
};
