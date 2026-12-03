import type { HandleClientError } from '@sveltejs/kit/hooks';
import { handleCaught } from '#lib/error-log.ts';
import { setAmbientLocale } from '#lib/i18n/index.ts';
import { clientLocale } from '#lib/i18n/client-locale.svelte.ts';

// Messages in the browser follow the page's locale (set by the root layout from page data).
setAmbientLocale(() => clientLocale.current);

/** Unexpected client errors: same structured log line as the server (browser console) and an id. */
export const handleError: HandleClientError = ({ kind, error, event }) =>
	handleCaught('client', event.route.id, { kind, error });
