/**
 * Caching decisions of the service worker (`src/service-worker/index.ts`), kept pure so they can be
 * unit-tested. The service worker only answers what this module routes to a strategy; everything
 * else goes straight to the network as if there were no service worker.
 *
 * Privacy: only an allowlist of the signed-in race pages is cached at runtime (`page`). Never cached:
 * /api/* (incl. /api/auth/*), /login, /account, /c/* (public cheer pages), /pass*, /dev/*, the free
 * flow and any non-GET request.
 */

export type Strategy =
	/**
	 * Build/static file of this version: cache first (it never changes for a version). Files left
	 * out of the install precache (the lazy .FIT decoder) are stored here on first use.
	 */
	| 'precache'
	/** Hashed build file of another version (a cached page may still reference it): any cache, then network. */
	| 'immutable'
	/** Private race page or its `__data.json`: network first, cached copy only when the network fails. */
	| 'page'
	/** Not handled by the service worker. */
	| 'network';

export type RequestInfo = { method: string; url: URL };

/** Cache names. `build` caches are per version; the pages cache survives updates. */
export const CACHE_PREFIX = 'pacecard-';
export const buildCacheName = (version: string) => `${CACHE_PREFIX}build-${version}`;
export const PAGES_CACHE = `${CACHE_PREFIX}pages`;
/** Held the Google Fonts files of earlier versions; deleted when old caches are cleaned up. */
export const LEGACY_FONTS_CACHE = `${CACHE_PREFIX}fonts`;

/**
 * The race-day pages that open offline: my races, a race, its plan, fuel and export pages, plus
 * the `__data.json` SvelteKit fetches for client-side navigation between them.
 */
const PAGE_RE = /^\/races(?:\/[^/]+(?:\/(?:plan|fuel|export))?)?(?:\/__data\.json)?$/;

/** Static files worth precaching: export fonts, icons and the manifest (not the OG image etc.). */
export function isPrecachedAsset(path: string): boolean {
	const p = path.replace(/^\//, '');
	return (
		/^fonts\/[^/]+\.ttf$/.test(p) || /^icons\/[^/]+\.png$/.test(p) || p === 'manifest.webmanifest'
	);
}

/**
 * What this version caches: `install` is fetched when the worker installs (the whole build,
 * including the lazy export chunks with pdf-lib, plus `isPrecachedAsset` static files), `known` is
 * every file of this version served cache-first. Lazy-only chunks (the .FIT decoder, needed only
 * after a race and only online) are in `known` but not in `install`: cached on first use.
 */
export function precachePlan(
	immutable: string[],
	assets: string[],
	lazyOnly: string[] = []
): { install: string[]; known: Set<string> } {
	const norm = (p: string) => `/${p.replace(/^\//, '')}`;
	const lazy = new Set(lazyOnly.map(norm));
	const build = immutable.map(norm);
	const statics = assets.map(norm).filter(isPrecachedAsset);
	const install = [...build.filter((p) => !lazy.has(p)), ...statics];
	return { install, known: new Set([...build, ...statics]) };
}

export function strategyFor(req: RequestInfo, origin: string, precached: Set<string>): Strategy {
	if (req.method !== 'GET') return 'network';
	const { url } = req;
	if (url.origin !== origin) return 'network';
	const path = url.pathname;
	if (precached.has(path)) return 'precache';
	if (path.startsWith('/_app/immutable/')) return 'immutable';
	if (PAGE_RE.test(path)) return 'page';
	return 'network';
}

/**
 * Requests after which the cached private pages belong to nobody (or to someone else): sign-out
 * (the /account form action or Better Auth's endpoint), account deletion, and every sign-in
 * completion (magic link, OAuth callback). The service worker clears the pages cache on these.
 */
export function clearsUserCache(req: RequestInfo, origin: string): boolean {
	const { url, method } = req;
	if (url.origin !== origin) return false;
	const path = url.pathname;
	if (path === '/account' && method !== 'GET') return true;
	if (path === '/api/me' && method === 'DELETE') return true;
	return /^\/api\/auth\/(?:sign-out|delete-user|magic-link\/verify|callback\/)/.test(path);
}

/** Cache key of a page: query strings (e.g. `x-sveltekit-invalidated`) do not select content here. */
export function pageCacheKey(url: URL): string {
	return url.origin + url.pathname;
}

/** True for a SvelteKit data request (`.../__data.json`). */
export function isDataRequest(url: URL): boolean {
	return url.pathname.endsWith('/__data.json');
}

/**
 * The other representation of a race page: its `__data.json` for an HTML page and vice versa.
 * Both are kept, so a page opens offline by reload (HTML) and by in-app navigation (data).
 */
export function siblingPageUrl(url: URL): string {
	const base = url.origin + url.pathname;
	return isDataRequest(url)
		? base.slice(0, -'/__data.json'.length)
		: `${base.replace(/\/$/, '')}/__data.json`;
}

/**
 * Whether a network response for a `page` request may be stored. Redirects (signed out, no Race
 * Pass), errors and opaque responses never are; for `__data.json` only real data is (SvelteKit
 * answers redirects/errors there with status 200 and `{"type":"redirect"|"error"}`).
 */
export function isCacheablePage(
	res: { ok: boolean; status: number; type: string; redirected: boolean },
	dataBody?: string
): boolean {
	if (!res.ok || res.status !== 200 || res.type !== 'basic' || res.redirected) return false;
	if (dataBody !== undefined) return /^\s*\{\s*"type"\s*:\s*"data"/.test(dataBody);
	return true;
}
