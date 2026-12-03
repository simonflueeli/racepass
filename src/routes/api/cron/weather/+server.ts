import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { CRON_NO_ORIGIN_HEADER, isCronRequest } from '#lib/server/cron.ts';
import { siteOrigin } from '#lib/server/site.ts';
import { logEvent } from '#lib/error-log.ts';
import { runReviewNudgeWithEnv, runWeatherJobWithEnv } from '#lib/server/weather/run.ts';
import { DEFAULT_SUBREQUEST_BUDGET } from '#lib/server/weather/job.ts';

/**
 * Race-week weather run, then the post-race nudge emails with what is left of the subrequest
 * budget. Called only by the Worker's `scheduled` handler (Cron Trigger, see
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
	const origin = siteOrigin(url);
	const result = await runWeatherJobWithEnv(origin, { emailsEnabled: !noOrigin });
	let nudge: Awaited<ReturnType<typeof runReviewNudgeWithEnv>> | null = null;
	try {
		nudge = await runReviewNudgeWithEnv(origin, {
			emailsEnabled: !noOrigin,
			subrequestBudget: DEFAULT_SUBREQUEST_BUDGET - result.subrequestsUsed
		});
	} catch (e) {
		logEvent('error', 'review_nudge_cron_failed', {}, e);
	}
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
		budgetStop: result.budgetStop,
		nudgesSent: nudge?.sent ?? 0,
		nudgeBudgetStop: nudge?.budgetStop ?? false
	};
	console.log(JSON.stringify(summary));
	return json(summary);
};
