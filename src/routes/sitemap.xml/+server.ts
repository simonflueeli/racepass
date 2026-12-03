import type { RequestHandler } from './$types';
import { siteOrigin } from '#lib/server/site.ts';

const PUBLIC_PATHS = ['/', '/privacy', '/terms'];

export const GET: RequestHandler = ({ url }) => {
	const origin = siteOrigin(url);
	const xml =
		'<?xml version="1.0" encoding="UTF-8"?>\n' +
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
		PUBLIC_PATHS.map((p) => `\t<url><loc>${origin}${p}</loc></url>`).join('\n') +
		'\n</urlset>\n';
	return new Response(xml, {
		headers: {
			'content-type': 'application/xml; charset=utf-8',
			'cache-control': 'public, max-age=3600'
		}
	});
};
