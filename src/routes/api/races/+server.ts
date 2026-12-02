import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { createRace } from '#lib/server/races.ts';
import { MAX_BODY_BYTES, createRaceSchema } from '#lib/race-schema.ts';

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	const len = Number(event.request.headers.get('content-length') ?? '0');
	if (len > MAX_BODY_BYTES) error(413, 'Upload is too large (GPX files are limited to 10 MB each)');

	let body: unknown;
	try {
		body = await event.request.json();
	} catch {
		error(400, 'Invalid JSON');
	}
	const parsed = createRaceSchema.safeParse(body);
	if (!parsed.success) {
		const first = parsed.error.issues[0];
		error(400, `Invalid race: ${first?.path.join('.') || 'body'} ${first?.message ?? ''}`.trim());
	}
	const id = await createRace(getDb(), getFiles(), user.id, parsed.data);
	return json({ id }, { status: 201 });
};
