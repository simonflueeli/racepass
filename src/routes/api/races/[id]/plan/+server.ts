import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { requireUser } from '#lib/server/guards.ts';
import { getFullPlan } from '#lib/server/plans.ts';

/** 401 signed out, 404 not your race, 402 without a Race Pass, 200 with the full plan. */
export const GET: RequestHandler = async (event) => {
	const user = requireUser(event);
	const data = await getFullPlan(getDb(), getFiles(), user.id, event.params.id);
	if (data.locked) return json({ locked: true }, { status: 402 });
	return json(data);
};
