import { describe, expect, it } from 'vitest';
import {
	buildCacheName,
	clearsUserCache,
	isCacheablePage,
	isPrecachedAsset,
	pageCacheKey,
	precachePlan,
	siblingPageUrl,
	strategyFor
} from './policy.ts';

const ORIGIN = 'https://pacecard.app';
const ID = '3f2b8a52-1c4d-4e7f-9a0b-123456789abc';
const PRECACHED = new Set([
	'/_app/immutable/entry/start.abc.js',
	'/_app/immutable/chunks/pdf-lib.def.js',
	'/fonts/Inter_400Regular-latin.ttf',
	'/'
]);

const req = (path: string, method = 'GET') => ({ method, url: new URL(path, ORIGIN) });
const strategy = (path: string, method = 'GET') =>
	strategyFor(req(path, method), ORIGIN, PRECACHED);

describe('strategyFor', () => {
	it('serves this build and the precached static files cache-first', () => {
		expect(strategy('/_app/immutable/entry/start.abc.js')).toBe('precache');
		expect(strategy('/_app/immutable/chunks/pdf-lib.def.js')).toBe('precache');
		expect(strategy('/fonts/Inter_400Regular-latin.ttf')).toBe('precache');
		expect(strategy('/')).toBe('precache');
	});

	it('looks up hashed files of other builds in any cache', () => {
		expect(strategy('/_app/immutable/chunks/old.123.js')).toBe('immutable');
	});

	it('caches the race-day pages and their data network-first', () => {
		for (const p of [
			'/races',
			`/races/${ID}`,
			`/races/${ID}/plan`,
			`/races/${ID}/fuel`,
			`/races/${ID}/export`,
			'/races/__data.json',
			`/races/${ID}/__data.json`,
			`/races/${ID}/plan/__data.json?x-sveltekit-invalidated=01`,
			`/races/${ID}/fuel/__data.json`,
			`/races/${ID}/export/__data.json`
		]) {
			expect(strategy(p), p).toBe('page');
		}
	});

	it('never handles private, auth, payment or public cheer routes', () => {
		for (const p of [
			'/api/me',
			'/api/me/export',
			'/api/auth/get-session',
			'/api/auth/magic-link/verify?token=x',
			`/api/races/${ID}/plan`,
			'/api/pass/status',
			'/login',
			'/login/check-email',
			'/login/__data.json',
			'/account',
			'/account/__data.json',
			'/pass',
			'/pass/success?session_id=x',
			'/dev/checkout',
			'/c/abc123',
			'/c/abc123/calendar.ics',
			'/plan/new',
			'/og/cheer.png',
			`/races/${ID}/plan/extra`,
			`/races/${ID}/cheer`,
			'/racesx'
		]) {
			expect(strategy(p), p).toBe('network');
		}
	});

	it('never handles non-GET requests', () => {
		for (const m of ['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']) {
			expect(strategy(`/races/${ID}/plan`, m)).toBe('network');
			expect(strategy('/_app/immutable/entry/start.abc.js', m)).toBe('network');
		}
	});

	it('leaves every third party to the network', () => {
		const at = (u: string) => strategyFor({ method: 'GET', url: new URL(u) }, ORIGIN, PRECACHED);
		expect(at('https://fonts.googleapis.com/css2?family=Inter')).toBe('network');
		expect(at('https://fonts.gstatic.com/s/inter/v1/a.woff2')).toBe('network');
		expect(at('https://js.stripe.com/v3')).toBe('network');
		expect(at(`https://evil.example/races/${ID}/plan`)).toBe('network');
	});
});

describe('precachePlan', () => {
	const immutable = [
		'_app/immutable/entry/start.abc.js',
		'_app/immutable/chunks/pdf-lib.def.js',
		'_app/immutable/chunks/fit-sdk.123.js',
		'_app/immutable/assets/app.css'
	];
	const assets = ['fonts/Inter_400Regular-latin.ttf', 'og/cheer.png', 'manifest.webmanifest'];

	it('installs the build (export chunks too) without the lazy .FIT decoder', () => {
		const plan = precachePlan(immutable, assets, ['/_app/immutable/chunks/fit-sdk.123.js']);
		expect(plan.install).toEqual([
			'/_app/immutable/entry/start.abc.js',
			'/_app/immutable/chunks/pdf-lib.def.js',
			'/_app/immutable/assets/app.css',
			'/fonts/Inter_400Regular-latin.ttf',
			'/manifest.webmanifest'
		]);
		expect(plan.install).not.toContain('/og/cheer.png');
	});

	it('still serves the lazy chunk cache-first and stores it on first use', () => {
		const plan = precachePlan(immutable, assets, ['_app/immutable/chunks/fit-sdk.123.js']);
		expect(plan.known.has('/_app/immutable/chunks/fit-sdk.123.js')).toBe(true);
		expect(strategyFor(req('/_app/immutable/chunks/fit-sdk.123.js'), ORIGIN, plan.known)).toBe(
			'precache'
		);
		expect(strategyFor(req('/_app/immutable/chunks/pdf-lib.def.js'), ORIGIN, plan.known)).toBe(
			'precache'
		);
	});

	it('without a lazy list (dev, or the chunk was not found) installs everything', () => {
		const plan = precachePlan(immutable, assets);
		expect(plan.install).toContain('/_app/immutable/chunks/fit-sdk.123.js');
		expect(plan.install.length).toBe(plan.known.size);
	});
});

describe('isPrecachedAsset', () => {
	it('keeps fonts, icons and the manifest; drops the OG image and texts', () => {
		expect(isPrecachedAsset('fonts/Archivo_900Black-latin.ttf')).toBe(true);
		expect(isPrecachedAsset('/icons/icon-512.png')).toBe(true);
		expect(isPrecachedAsset('manifest.webmanifest')).toBe(true);
		expect(isPrecachedAsset('og/cheer.png')).toBe(false);
		expect(isPrecachedAsset('fonts/OFL-Inter.txt')).toBe(false);
		expect(isPrecachedAsset('robots.txt')).toBe(false);
	});
});

describe('clearsUserCache', () => {
	it('fires on sign-out, account deletion and sign-in', () => {
		expect(clearsUserCache(req('/account?/signOut', 'POST'), ORIGIN)).toBe(true);
		expect(clearsUserCache(req('/api/me', 'DELETE'), ORIGIN)).toBe(true);
		expect(clearsUserCache(req('/api/auth/sign-out', 'POST'), ORIGIN)).toBe(true);
		expect(clearsUserCache(req('/api/auth/delete-user', 'POST'), ORIGIN)).toBe(true);
		expect(clearsUserCache(req('/api/auth/magic-link/verify?token=t'), ORIGIN)).toBe(true);
		expect(clearsUserCache(req('/api/auth/callback/google?code=c'), ORIGIN)).toBe(true);
	});

	it('ignores ordinary requests', () => {
		expect(clearsUserCache(req('/account'), ORIGIN)).toBe(false);
		expect(clearsUserCache(req('/api/me'), ORIGIN)).toBe(false);
		expect(clearsUserCache(req('/api/auth/get-session'), ORIGIN)).toBe(false);
		expect(clearsUserCache(req(`/races/${ID}/plan`), ORIGIN)).toBe(false);
		const other = { method: 'POST', url: new URL('https://other.example/api/auth/sign-out') };
		expect(clearsUserCache(other, ORIGIN)).toBe(false);
	});
});

describe('isCacheablePage', () => {
	const ok = { ok: true, status: 200, type: 'basic', redirected: false };

	it('stores plain successful same-origin pages', () => {
		expect(isCacheablePage(ok)).toBe(true);
	});

	it('never stores redirects, errors or opaque responses', () => {
		expect(isCacheablePage({ ...ok, redirected: true })).toBe(false);
		expect(
			isCacheablePage({ ok: false, status: 0, type: 'opaqueredirect', redirected: false })
		).toBe(false);
		expect(isCacheablePage({ ...ok, ok: false, status: 404 })).toBe(false);
		expect(isCacheablePage({ ...ok, ok: false, status: 500 })).toBe(false);
		expect(isCacheablePage({ ...ok, type: 'opaque' })).toBe(false);
		expect(isCacheablePage({ ...ok, status: 206 })).toBe(false);
	});

	it('stores __data.json only when it carries data', () => {
		expect(isCacheablePage(ok, '{"type":"data","nodes":[]}')).toBe(true);
		expect(isCacheablePage(ok, '{"type":"redirect","location":"/login"}')).toBe(false);
		expect(isCacheablePage(ok, '{"type":"error","error":{}}')).toBe(false);
		expect(isCacheablePage(ok, '')).toBe(false);
	});
});

describe('siblingPageUrl', () => {
	it('pairs a page with its __data.json', () => {
		const u = (p: string) => new URL(p, ORIGIN);
		expect(siblingPageUrl(u(`/races/${ID}/plan`))).toBe(`${ORIGIN}/races/${ID}/plan/__data.json`);
		expect(siblingPageUrl(u(`/races/${ID}/plan/__data.json?x-sveltekit-invalidated=01`))).toBe(
			`${ORIGIN}/races/${ID}/plan`
		);
		expect(siblingPageUrl(u('/races'))).toBe(`${ORIGIN}/races/__data.json`);
		expect(siblingPageUrl(u('/races/__data.json'))).toBe(`${ORIGIN}/races`);
	});
});

describe('cache names and keys', () => {
	it('versions the build cache and drops query strings from page keys', () => {
		expect(buildCacheName('123')).toBe('pacecard-build-123');
		expect(
			pageCacheKey(new URL(`/races/${ID}/plan/__data.json?x-sveltekit-invalidated=01`, ORIGIN))
		).toBe(`${ORIGIN}/races/${ID}/plan/__data.json`);
	});
});
