import { BASE_LOCALE, LOCALES, MARKETING_PATHS, localizePath } from '#lib/i18n/resolve.ts';

/** Every public page in every locale, each with its language alternates (hreflang). */
export function sitemapXml(origin: string): string {
	const urls = MARKETING_PATHS.flatMap((p) => {
		const alternates = [
			...LOCALES.map(
				(l) =>
					`\t\t<xhtml:link rel="alternate" hreflang="${l}" href="${origin}${localizePath(p, l)}"/>`
			),
			`\t\t<xhtml:link rel="alternate" hreflang="x-default" href="${origin}${localizePath(p, BASE_LOCALE)}"/>`
		].join('\n');
		return LOCALES.map(
			(l) => `\t<url>\n\t\t<loc>${origin}${localizePath(p, l)}</loc>\n${alternates}\n\t</url>`
		);
	});
	return (
		'<?xml version="1.0" encoding="UTF-8"?>\n' +
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' +
		urls.join('\n') +
		'\n</urlset>\n'
	);
}
