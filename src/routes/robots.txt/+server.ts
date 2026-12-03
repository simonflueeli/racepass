import type { RequestHandler } from './$types';
import { siteOrigin } from '#lib/server/site.ts';

/** Public pages are crawlable; the app, the API and public cheer links are not. */
export const GET: RequestHandler = ({ url }) => {
	const body = [
		'User-agent: *',
		'Disallow: /c/',
		'Disallow: /api/',
		'Disallow: /races',
		'Disallow: /account',
		'Disallow: /dev/',
		'',
		`Sitemap: ${siteOrigin(url)}/sitemap.xml`,
		''
	].join('\n');
	return new Response(body, {
		headers: {
			'content-type': 'text/plain; charset=utf-8',
			'cache-control': 'public, max-age=3600'
		}
	});
};
