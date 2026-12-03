/** Browser side of the `pc_locale` cookie (the server sets it on /account). */
import { LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE_S, type Locale } from './resolve.ts';

/** Remembers the visitor's language for the pages without a locale in the URL (the app). */
export function rememberLocale(locale: Locale): void {
	const secure = location.protocol === 'https:' ? '; secure' : '';
	document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE_S}; samesite=lax${secure}`;
}
