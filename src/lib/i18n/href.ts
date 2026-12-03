/** Links to the marketing pages in a given locale ("/de/privacy"), through `resolve()`. */
import { resolve } from '$app/paths';
import { BASE_LOCALE, currentLocale, type Locale, type MarketingPath } from './index.ts';

/**
 * The `[[lang=locale]]` route parameter for a locale (none for the base locale). Components call
 * `resolve('/[[lang=locale]]/terms', { lang: langParam() })` directly so the lint rule sees `resolve()`.
 */
export function langParam(locale: Locale = currentLocale()): Locale | undefined {
	return locale === BASE_LOCALE ? undefined : locale;
}

export function localizedHref(path: MarketingPath, locale: Locale = currentLocale()): string {
	const lang = langParam(locale);
	if (path === '/privacy') return resolve('/[[lang=locale]]/privacy', { lang });
	if (path === '/terms') return resolve('/[[lang=locale]]/terms', { lang });
	return resolve('/[[lang=locale]]', { lang });
}
