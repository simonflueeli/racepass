import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { CRON_NO_ORIGIN_HEADER, isCronRequest } from '#lib/server/cron.ts';
import { siteOrigin } from '#lib/server/site.ts';
import { runWeatherJobWithEnv } from '#lib/server/weather/run.ts';

/**
 * Race-week weather run. Called only by the Worker's `scheduled` handler (Cron Trigger, see
 * scripts/wrap-worker.mjs) with a one-time in-isolate token; anything else gets 404.
 */
export const POST: RequestHandler = async ({ request, url }) => {
	if (!isCronRequest(request)) error(404, 'Not found');
	// Without the real public origin the links in emails would be broken: forecast only, no email.
	const noOrigin = request.headers.has(CRON_NO_ORIGIN_HEADER);
	if (noOrigin) {
		console.error(
			JSON.stringify({
				event: 'weather_cron_no_origin',
				message: 'BETTER_AUTH_URL is not set; weather emails are skipped for this run'
			})
		);
	}
	const result = await runWeatherJobWithEnv(siteOrigin(url), { emailsEnabled: !noOrigin });
	const summary = {
		event: 'weather_cron',
		races: result.races.length,
		applied: result.races.filter((r) => r.outcome === 'applied').length,
		fetches: result.fetches,
		throttled: result.throttled,
		plansUpdated: result.plansUpdated,
		emailsSent: result.emailsSent,
		emailsSkipped: noOrigin,
		skippedRaces: result.skippedRaces,
		skippedLocations: result.skippedLocations,
		budgetStop: result.budgetStop
	};
	console.log(JSON.stringify(summary));
	return json(summary);
};
