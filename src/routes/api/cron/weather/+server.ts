import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isCronRequest } from '#lib/server/cron.ts';
import { siteOrigin } from '#lib/server/site.ts';
import { runWeatherJobWithEnv } from '#lib/server/weather/run.ts';

/**
 * Race-week weather run. Called only by the Worker's `scheduled` handler (Cron Trigger, see
 * scripts/wrap-worker.mjs) with a one-time in-isolate token; anything else gets 404.
 */
export const POST: RequestHandler = async ({ request, url }) => {
	if (!isCronRequest(request)) error(404, 'Not found');
	const result = await runWeatherJobWithEnv(siteOrigin(url));
	const summary = {
		event: 'weather_cron',
		races: result.races.length,
		applied: result.races.filter((r) => r.outcome === 'applied').length,
		fetches: result.fetches,
		throttled: result.throttled,
		plansUpdated: result.plansUpdated,
		emailsSent: result.emailsSent
	};
	console.log(JSON.stringify(summary));
	return json(summary);
};
