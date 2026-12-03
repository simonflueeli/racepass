import type { LayoutServerLoad } from './$types';

/**
 * The locale resolved in hooks.server.ts. Not dependent on the URL, so it is not refetched on
 * client-side navigation. Marketing pages (the only ones with the locale in the URL) override it
 * in their own layout, and links out of them are full page loads, so the app always starts from
 * a server-resolved locale.
 */
export const load: LayoutServerLoad = ({ locals }) => ({ locale: locals.locale });
