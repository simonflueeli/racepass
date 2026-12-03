/**
 * Pacecard service worker: installable PWA + offline race day.
 *
 * - Precaches this version's build (all of `_app/immutable`, including the lazily loaded export
 *   chunks: pdf-lib, fontkit, layouts) and the static files that matter offline (export fonts,
 *   icons, manifest). Exports therefore work offline even if the user never tapped a download
 *   while online. Prerendered public pages (/, /privacy, /terms) are not cached.
 * - Race pages (/races, /races/[id], …/plan, …/fuel, …/export and their `__data.json`) are network
 *   first; a copy is kept per URL and served only when the network fails.
 * - The pages cache is private to the signed-in user: it is cleared on sign-out, account deletion
 *   and every sign-in (see `clearsUserCache`), and a page the server no longer serves (redirect to
 *   /login or the paywall) is dropped.
 * - Updates: a new version installs in the background and waits; the next navigation (a link, a
 *   reload) tells it to take over. Old build caches are deleted once the cached pages were
 *   refreshed against the new build (a cached page from the old build still needs the old assets).
 *
 * All routing decisions live in `#lib/sw/policy.ts` (unit-tested).
 */
import { self } from '$app/service-worker';
import { assets, immutable } from '$app/manifest';
import { dev, version } from '$app/env';
import {
	CACHE_PREFIX,
	FONTS_CACHE,
	PAGES_CACHE,
	buildCacheName,
	clearsUserCache,
	isCacheablePage,
	isDataRequest,
	isPrecachedAsset,
	pageCacheKey,
	siblingPageUrl,
	strategyFor
} from '#lib/sw/policy.ts';

const BUILD_CACHE = buildCacheName(version);
const ORIGIN = self.location.origin;

const PRECACHE = [
	...immutable.map((f) => `/${f.path.replace(/^\//, '')}`),
	...assets.map((f) => `/${f.path.replace(/^\//, '')}`).filter(isPrecachedAsset)
];
const PRECACHED = new Set(PRECACHE);

/** Bumped on every clear, so a page fetched before a sign-out is not stored after it. */
let generation = 0;

async function clearUserCache() {
	generation++;
	await caches.delete(PAGES_CACHE);
}

async function oldBuildCaches() {
	return (await caches.keys()).filter(
		(k) => k.startsWith(`${CACHE_PREFIX}build-`) && k !== BUILD_CACHE
	);
}

/** Fetches a race page from the network and stores it if allowed (drops the copy if not). */
async function fetchAndStorePage(request: Request): Promise<Response> {
	const gen = generation;
	const url = new URL(request.url);
	const key = pageCacheKey(url);
	const res = await fetch(request);
	const body = isDataRequest(url) && res.ok ? await res.clone().text() : undefined;
	const cache = await caches.open(PAGES_CACHE);
	if (isCacheablePage(res, body)) {
		if (gen === generation) await cache.put(key, res.clone());
	} else if (res.status < 500) {
		// Redirect (status 0 when opaque), 4xx or a data redirect: the server says this page is not
		// for us now (signed out, no Race Pass, gone). Server errors keep the saved copy.
		await cache.delete(key);
	}
	return res;
}

/** A background (non-navigation) request for a race page or its data, with the session cookie. */
function pageRequest(url: string): Request {
	const accept = isDataRequest(new URL(url)) ? 'application/json' : 'text/html';
	return new Request(url, { credentials: 'same-origin', headers: { accept } });
}

/**
 * Re-fetches every cached page so it references the current build. Returns false if any page
 * could not be refreshed (offline), in which case old build caches must stay.
 */
async function refreshPages(): Promise<boolean> {
	const cache = await caches.open(PAGES_CACHE);
	let ok = true;
	for (const req of await cache.keys()) {
		try {
			await fetchAndStorePage(pageRequest(req.url));
		} catch {
			ok = false;
		}
	}
	return ok;
}

let cleaning: Promise<void> | null = null;
/** Deletes old build caches once no cached page needs them anymore. */
function cleanUpOldBuilds(): Promise<void> {
	cleaning ??= (async () => {
		const old = await oldBuildCaches();
		if (old.length && (await refreshPages())) await Promise.all(old.map((k) => caches.delete(k)));
	})().finally(() => (cleaning = null));
	return cleaning;
}

/** Caches the race pages open while this worker installs (they loaded before it controlled them). */
async function cacheOpenPages() {
	const clients = await self.clients.matchAll({ type: 'window' });
	await Promise.all(
		clients.map(async (c) => {
			const url = new URL(c.url);
			if (strategyFor({ method: 'GET', url }, ORIGIN, PRECACHED) !== 'page') return;
			try {
				await fetchAndStorePage(pageRequest(pageCacheKey(url)));
				await fetchAndStorePage(pageRequest(siblingPageUrl(url)));
			} catch {
				// Offline: nothing to store.
			}
		})
	);
}

const OFFLINE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Offline · Pacecard</title></head>
<body style="margin:0;min-height:100dvh;display:flex;align-items:center;justify-content:center;background:#F3F3EF;color:#0E1116;font:16px/1.4 system-ui,sans-serif;text-align:center;padding:24px;box-sizing:border-box">
<main data-testid="offline-fallback"><h1 style="font-size:22px;margin:0 0 8px">You're offline</h1>
<p style="margin:0;color:#5C6170">This page isn't saved on this device yet. Open it once with a connection to keep it for race day.</p></main></body></html>`;

async function pageResponse(event: FetchEvent): Promise<Response> {
	const { request } = event;
	const saved = () => caches.match(pageCacheKey(new URL(request.url)), { cacheName: PAGES_CACHE });
	try {
		const res = await fetchAndStorePage(request);
		// Server trouble on race day: the saved copy beats an error page.
		if (res.status >= 500) return (await saved()) ?? res;
		if (isCacheablePage(res)) {
			// Keep the other half too (HTML for reloads, __data.json for in-app navigation).
			const sibling = siblingPageUrl(new URL(request.url));
			event.waitUntil(fetchAndStorePage(pageRequest(sibling)).catch(() => undefined));
		}
		if (request.mode === 'navigate') event.waitUntil(cleanUpOldBuilds());
		return res;
	} catch {
		const cached = await saved();
		if (cached) return cached;
		if (request.mode === 'navigate') {
			return new Response(OFFLINE_HTML, {
				status: 503,
				headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
			});
		}
		return Response.error();
	}
}

async function precacheResponse(request: Request): Promise<Response> {
	const path = new URL(request.url).pathname;
	const cached = await caches.match(path, { cacheName: BUILD_CACHE });
	if (cached) return cached;
	const res = await fetch(request);
	if (res.ok && res.type === 'basic') {
		const cache = await caches.open(BUILD_CACHE);
		await cache.put(path, res.clone());
	}
	return res;
}

async function immutableResponse(request: Request): Promise<Response> {
	return (await caches.match(new URL(request.url).pathname)) ?? fetch(request);
}

async function fontResponse(event: FetchEvent): Promise<Response> {
	const cache = await caches.open(FONTS_CACHE);
	const cached = await cache.match(event.request);
	const network = fetch(event.request).then(async (res) => {
		if (res.ok && (res.type === 'cors' || res.type === 'basic')) {
			await cache.put(event.request, res.clone());
		}
		return res;
	});
	if (cached) {
		event.waitUntil(network.catch(() => undefined));
		return cached;
	}
	return network;
}

if (dev) {
	// `vite dev` has no build manifest and changes modules all the time: stay out of the way.
	self.addEventListener('install', () => void self.skipWaiting());
	self.addEventListener('activate', (event) => {
		event.waitUntil(
			caches
				.keys()
				.then((keys) =>
					Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX)).map((k) => caches.delete(k)))
				)
		);
	});
} else {
	self.addEventListener('install', (event) => {
		event.waitUntil(
			(async () => {
				const cache = await caches.open(BUILD_CACHE);
				await cache.addAll(PRECACHE);
				// First install: nothing to replace, take control right away.
				if (!self.registration.active) await self.skipWaiting();
			})()
		);
	});

	self.addEventListener('activate', (event) => {
		event.waitUntil(
			(async () => {
				await self.clients.claim();
				await cacheOpenPages();
				await cleanUpOldBuilds();
			})()
		);
	});

	self.addEventListener('message', (event) => {
		const type = (event.data as { type?: string } | null)?.type;
		if (type === 'skip-waiting') void self.skipWaiting();
		if (type === 'clear-user-cache') event.waitUntil(clearUserCache());
	});

	self.addEventListener('fetch', (event) => {
		const { request } = event;
		const url = new URL(request.url);
		const info = { method: request.method, url };

		if (clearsUserCache(info, ORIGIN)) {
			// The request itself goes to the network untouched. Pages fetched before this point are
			// not stored after it (generation check in fetchAndStorePage).
			event.waitUntil(clearUserCache());
			return;
		}

		// A waiting new version takes over at the next navigation (link or reload).
		if (request.mode === 'navigate' && self.registration.waiting) {
			self.registration.waiting.postMessage({ type: 'skip-waiting' });
		}

		switch (strategyFor(info, ORIGIN, PRECACHED)) {
			case 'precache':
				return event.respondWith(precacheResponse(request));
			case 'immutable':
				return event.respondWith(immutableResponse(request));
			case 'page':
				return event.respondWith(pageResponse(event));
			case 'font-cdn':
				return event.respondWith(fontResponse(event));
			default:
				return;
		}
	});
}
