import type { LayoutLoad } from './$types';
import { BASE_LOCALE, isLocale } from '#lib/i18n/resolve.ts';

// Landing, privacy and terms are static: one HTML file per locale ("/" and "/de", ...).
export const prerender = true;

/** The URL decides the locale of the marketing pages (overrides the root layout's). */
export const load: LayoutLoad = ({ params }) => ({
	locale: isLocale(params.lang) ? params.lang : BASE_LOCALE
});
