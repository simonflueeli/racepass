/**
 * Route param matchers. Plain JavaScript without imports from src/: `vite build` loads this file
 * with Node directly (no TypeScript stripping on Node 22.13–22.17). Keep `LOCALE_PREFIXES` equal to
 * the non-base entries of `LOCALES` in #lib/i18n/resolve.ts (checked in resolve.test.ts).
 */
import { defineParams } from '@sveltejs/kit/params';

/** URL prefixes of the marketing pages: the non-base locales ("/de"); English has no prefix. */
export const LOCALE_PREFIXES = ['de'];

export const params = defineParams({
	/** @param {string} p */
	locale: (p) => (LOCALE_PREFIXES.includes(p) ? p : undefined)
});
