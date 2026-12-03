import { getEnv } from './bindings.ts';

/** Public origin of the site: BETTER_AUTH_URL when set (production), else the request origin. */
export function siteOrigin(url: URL): string {
	const base = getEnv()?.BETTER_AUTH_URL;
	return (base || url.origin).replace(/\/+$/, '');
}
