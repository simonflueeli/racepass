import type { PageServerLoad } from './$types';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import { loadPublicCheer } from '#lib/server/cheer.ts';

export const load: PageServerLoad = async ({ params, setHeaders, url }) => {
	setHeaders({ 'x-robots-tag': 'noindex', 'cache-control': 'public, max-age=0, s-maxage=60' });
	const cheer = await loadPublicCheer(getDb(), getFiles, params.slug);
	return { cheer, url: url.href, origin: url.origin };
};
