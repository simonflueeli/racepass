import type { PageServerLoad } from './$types';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { requireUserOrLogin } from '#lib/server/guards.ts';
import { loadReviewPage } from '#lib/server/review.ts';

export const load: PageServerLoad = async (event) => {
	const user = requireUserOrLogin(event);
	return loadReviewPage(getDb(), getFiles(), user.id, event.params.id);
};
