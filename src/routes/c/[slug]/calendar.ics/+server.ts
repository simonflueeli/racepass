import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { buildCheerIcs } from '#lib/cheer-ics.ts';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { loadPublicCheer, slugifyName } from '#lib/server/cheer.ts';
import { withLocale } from '#lib/i18n/index.ts';

export const GET: RequestHandler = async ({ params }) => {
	const c = await loadPublicCheer(getDb(), getFiles, params.slug);
	if (!c.date) error(404, 'This race has no date yet');
	const date = c.date;
	// In the athlete's language, like the cheer page.
	const ics = withLocale(c.locale, () =>
		buildCheerIcs({
			slug: params.slug,
			displayName: c.displayName,
			raceName: c.raceName,
			date,
			timezone: c.timezone,
			spots: c.spots
		})
	);
	return new Response(ics, {
		headers: {
			'content-type': 'text/calendar; charset=utf-8',
			'content-disposition': `attachment; filename="cheer-${slugifyName(c.displayName)}.ics"`,
			'x-robots-tag': 'noindex',
			'cache-control': 'public, max-age=0, s-maxage=60'
		}
	});
};
