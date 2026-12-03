import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { PageServerLoad } from './$types';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { requireUserOrLogin } from '#lib/server/guards.ts';
import { getFullPlan } from '#lib/server/plans.ts';

/** Exports are paid: without a Race Pass the page sends the owner to the paywall for this race. */
export const load: PageServerLoad = async (event) => {
	const user = requireUserOrLogin(event);
	const data = await getFullPlan(getDb(), getFiles(), user.id, event.params.id);
	if (data.locked) redirect(303, `${resolve('/pass')}?race=${data.race.id}`);
	return { ...data, firstName: user.name.trim().split(/\s+/)[0] ?? '' };
};
