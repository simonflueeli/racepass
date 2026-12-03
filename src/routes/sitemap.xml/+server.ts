import type { RequestHandler } from './$types';
import { siteOrigin } from '#lib/server/site.ts';
import { sitemapXml } from '#lib/server/sitemap.ts';

export const GET: RequestHandler = ({ url }) =>
	new Response(sitemapXml(siteOrigin(url)), {
		headers: {
			'content-type': 'application/xml; charset=utf-8',
			'cache-control': 'public, max-age=3600'
		}
	});
