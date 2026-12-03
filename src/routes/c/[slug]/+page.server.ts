import type { PageServerLoad } from './$types';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { loadPublicCheer } from '#lib/server/cheer.ts';

/** The page is written in the athlete's language, whoever opens it (and it is cached publicly). */
export const load: PageServerLoad = async ({ params, setHeaders, url, locals }) => {
	setHeaders({ 'x-robots-tag': 'noindex', 'cache-control': 'public, max-age=0, s-maxage=60' });
	const cheer = await loadPublicCheer(getDb(), getFiles, params.slug);
	locals.locale = cheer.locale;
	return { cheer, url: url.href, origin: url.origin, locale: cheer.locale };
};
