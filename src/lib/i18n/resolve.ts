/**
 * Locale rules (pure, shared by the server hook, the client and tests).
 *
 * - Public marketing pages carry the locale in the URL so both versions are indexable:
 *   `/`, `/privacy`, `/terms` are English, `/de`, `/de/privacy`, `/de/terms` German.
 * - Everything else (the app, sign-in, cheer pages) has no prefix: the signed-in user's saved
 *   preference (`user.locale`), then the `pc_locale` cookie, then `Accept-Language`, then English.
 */

export const LOCALES = ['en', 'de'] as const;
export type Locale = (typeof LOCALES)[number];
export const BASE_LOCALE: Locale = 'en';

/** Cookie with the visitor's language choice (language switch, /de pages, /account). */
export const LOCALE_COOKIE = 'pc_locale';
export const LOCALE_COOKIE_MAX_AGE_S = 60 * 60 * 24 * 400;

/** Marketing pages that exist in every locale (unprefixed paths). */
export const MARKETING_PATHS = ['/', '/privacy', '/terms'] as const;
export type MarketingPath = (typeof MARKETING_PATHS)[number];

/** Display names of the locales, each in its own language (for switches). */
export const LOCALE_NAMES: Record<Locale, string> = { en: 'English', de: 'Deutsch' };

/** BCP 47 tags for Intl formatting (numbers "1,234.5" / "1.234,5"). */
export const INTL_TAG: Record<Locale, string> = { en: 'en-US', de: 'de-DE' };

export function isLocale(v: unknown): v is Locale {
	return typeof v === 'string' && (LOCALES as readonly string[]).includes(v);
}

/** First path segment when it is a non-base locale prefix ("/de/terms" → "de"). */
function prefixOf(pathname: string): Locale | null {
	const seg = pathname.split('/')[1] ?? '';
	return seg !== BASE_LOCALE && isLocale(seg) ? seg : null;
}

/**
 * The locale a URL fixes on its own: prefixed paths their prefix, the unprefixed marketing pages
 * English, every other path none (null: resolve from user, cookie and browser).
 */
export function urlLocale(pathname: string): Locale | null {
	const p = prefixOf(pathname);
	if (p) return p;
	const bare = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
	return (MARKETING_PATHS as readonly string[]).includes(bare) ? BASE_LOCALE : null;
}

/** "/privacy" + de → "/de/privacy"; "/" + de → "/de"; the base locale stays unprefixed. */
export function localizePath(path: MarketingPath, locale: Locale): string {
	if (locale === BASE_LOCALE) return path;
	return path === '/' ? `/${locale}` : `/${locale}${path}`;
}

/** "/de/privacy" → "/privacy", "/de" → "/". Unprefixed paths are returned as they are. */
export function delocalizePath(pathname: string): string {
	const p = prefixOf(pathname);
	if (!p) return pathname;
	const rest = pathname.slice(p.length + 1);
	return rest === '' ? '/' : rest;
}

/**
 * Best supported locale from an Accept-Language header (q-values honoured, region ignored:
 * "de-CH" → de). Null when nothing matches.
 */
export function parseAcceptLanguage(header: string | null | undefined): Locale | null {
	if (!header) return null;
	const ranked = header
		.split(',')
		.map((part, i) => {
			const [tag, ...params] = part.trim().split(';');
			const q = params.map((s) => /^\s*q=([\d.]+)\s*$/.exec(s)).find(Boolean);
			return { lang: tag.trim().toLowerCase().split('-')[0], q: q ? Number(q[1]) : 1, i };
		})
		.filter((r) => r.lang && Number.isFinite(r.q) && r.q > 0)
		.sort((a, b) => b.q - a.q || a.i - b.i);
	for (const r of ranked) if (isLocale(r.lang)) return r.lang;
	return null;
}

export interface LocaleInputs {
	pathname: string;
	/** `user.locale` of the signed-in user (null: never chosen, or signed out). */
	userLocale?: string | null;
	cookie?: string | null;
	acceptLanguage?: string | null;
}

/** URL prefix (marketing pages) → saved preference → cookie → Accept-Language → English. */
export function resolveLocale(i: LocaleInputs): Locale {
	return (
		urlLocale(i.pathname) ??
		(isLocale(i.userLocale) ? i.userLocale : null) ??
		(isLocale(i.cookie) ? i.cookie : null) ??
		parseAcceptLanguage(i.acceptLanguage) ??
		BASE_LOCALE
	);
}

/** Locale for server work without a visitor (emails, cheer pages): the saved one or English. */
export function storedLocale(v: string | null | undefined): Locale {
	return isLocale(v) ? v : BASE_LOCALE;
}
