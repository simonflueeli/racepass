import type { PageServerLoad } from './$types';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { requireUserOrLogin } from '#lib/server/guards.ts';
import { getFullPlan } from '#lib/server/plans.ts';

export const load: PageServerLoad = async (event) => {
	const user = requireUserOrLogin(event);
	return getFullPlan(getDb(), getFiles(), user.id, event.params.id);
};
