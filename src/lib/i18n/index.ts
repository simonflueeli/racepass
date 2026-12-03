/**
 * i18n entry point. Import `m` (the compiled message functions) from here, not from
 * `#lib/paraglide/*` directly: this module installs the locale lookup the messages use.
 *
 * Which locale a message renders in:
 * 1. inside `withLocale(locale, fn)` (emails, .ics, anything for someone other than the viewer);
 * 2. otherwise the ambient locale: on the server the request's `locals.locale` (set in
 *    hooks.server.ts), in the browser the page's locale (`#lib/i18n/client-locale.svelte.ts`);
 * 3. English (unit tests, module initialisation).
 */
import { overwriteGetLocale } from '#lib/paraglide/runtime.js';
import { BASE_LOCALE, INTL_TAG, type Locale } from './resolve.ts';

export { m } from '#lib/paraglide/messages.js';
export * from './resolve.ts';

let override: Locale | null = null;
let ambient: () => Locale = () => BASE_LOCALE;

/** Installed once by hooks.server.ts (request locale) and hooks.client.ts (page locale). */
export function setAmbientLocale(fn: () => Locale): void {
	ambient = fn;
}

export function currentLocale(): Locale {
	if (override) return override;
	try {
		return ambient();
	} catch {
		return BASE_LOCALE;
	}
}

/**
 * Runs `fn` with every message and formatter in `locale`. Synchronous on purpose: nothing else
 * can run in between, so concurrent requests never see each other's locale.
 */
export function withLocale<T>(locale: Locale, fn: () => T): T {
	const prev = override;
	override = locale;
	try {
		const out = fn();
		if (out instanceof Promise) throw new Error('withLocale() takes a synchronous function');
		return out;
	} finally {
		override = prev;
	}
}

/** Intl tag of the current locale ("en-US" / "de-DE"). */
export function intlTag(locale: Locale = currentLocale()): string {
	return INTL_TAG[locale];
}

overwriteGetLocale(currentLocale);
