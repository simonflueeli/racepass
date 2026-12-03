import { defineParams } from '@sveltejs/kit/params';
import { BASE_LOCALE, isLocale } from '#lib/i18n/resolve.ts';

export const params = defineParams({
	/** URL prefix of the marketing pages: non-base locales only ("/de"); English has no prefix. */
	locale: (p: string) => (p !== BASE_LOCALE && isLocale(p) ? p : undefined)
});
