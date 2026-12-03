import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { getProfile } from '#lib/server/review.ts';

/** The signed-in user's athlete profile (prefills the next race on any device), or null. */
export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	return json({ profile: await getProfile(getDb(), user.id) });
};
