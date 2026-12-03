import type { PageServerLoad } from './$types';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { loadCheerView } from '#lib/server/cheer.ts';
import { requireUserOrLogin } from '#lib/server/guards.ts';
import { getFullPlan } from '#lib/server/plans.ts';
import { loadWeatherView } from '#lib/server/weather/view.ts';

export const load: PageServerLoad = async (event) => {
	const user = requireUserOrLogin(event);
	const db = getDb();
	const data = await getFullPlan(db, getFiles(), user.id, event.params.id);
	if (data.locked) return data;
	return {
		...data,
		cheer: await loadCheerView(db, user, data.race.id, event.url.origin),
		weather: await loadWeatherView(db, data.race.id, true)
	};
};
