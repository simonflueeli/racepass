import type { PageServerLoad } from './$types';
import { dev } from '$app/env';
import { getEnv } from '#lib/server/bindings.ts';
import { resolveCurrency } from '#lib/server/currency.ts';
import { isDevToolsEnabled } from '#lib/server/devtools.ts';
import { getDb } from '#lib/server/db/index.ts';
import { activeSeasonPassUntil, hasRaceAccess } from '#lib/server/entitlements.ts';
import { getOwnedRace, requireUserOrLogin } from '#lib/server/guards.ts';
import { latestPlan } from '#lib/server/races.ts';

/** Paywall. With `?race=` the saved race (owner only) and its stored free prediction. */
export const load: PageServerLoad = async (event) => {
	const raceParam = event.url.searchParams.get('race');
	const user = raceParam ? requireUserOrLogin(event) : event.locals.user;
	const currency = resolveCurrency(event.request, isDevToolsEnabled(dev, getEnv()));
	if (!user) return { signedIn: false, race: null, hasAccess: false, seasonUntil: null, currency };

	const db = getDb();
	const seasonUntil = await activeSeasonPassUntil(db, user.id);
	if (!raceParam) return { signedIn: true, race: null, hasAccess: false, seasonUntil, currency };

	const race = await getOwnedRace(db, user.id, raceParam);
	const plan = await latestPlan(db, race.id);
	let totalS: number | null;
	try {
		totalS = plan ? ((JSON.parse(plan.outputJson) as { totalS?: number }).totalS ?? null) : null;
	} catch {
		totalS = null;
	}
	return {
		signedIn: true,
		race: { id: race.id, name: race.name, totalS },
		hasAccess: await hasRaceAccess(db, user.id, race.id),
		seasonUntil,
		currency
	};
};
