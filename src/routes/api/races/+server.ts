import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { readJsonBody } from '#lib/server/body.ts';
import { requireUser } from '#lib/server/guards.ts';
import { createRace } from '#lib/server/races.ts';
import { MAX_BODY_BYTES, createRaceSchema } from '#lib/race-schema.ts';

export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	// Streamed, size-limited read: a chunked body cannot bypass the limit.
	const body = await readJsonBody(event.request, MAX_BODY_BYTES);
	const parsed = createRaceSchema.safeParse(body);
	if (!parsed.success) {
		const first = parsed.error.issues[0];
		error(400, `Invalid race: ${first?.path.join('.') || 'body'} ${first?.message ?? ''}`.trim());
	}
	const id = await createRace(getDb(), getFiles(), user.id, parsed.data);
	return json({ id }, { status: 201 });
};
