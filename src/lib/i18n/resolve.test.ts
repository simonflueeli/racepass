import { describe, expect, it } from 'vitest';
import {
	BASE_LOCALE,
	LOCALES,
	delocalizePath,
	localizePath,
	parseAcceptLanguage,
	resolveLocale,
	storedLocale,
	urlLocale
} from './resolve.ts';
import { currentLocale, m, withLocale } from './index.ts';
import { sitemapXml } from '#lib/server/sitemap.ts';
import { LOCALE_PREFIXES } from '../../params.js';

describe('route param matcher', () => {
	it('accepts exactly the non-base locales as URL prefixes', () => {
		expect(LOCALE_PREFIXES).toEqual(LOCALES.filter((l) => l !== BASE_LOCALE));
	});
});

describe('urlLocale', () => {
	it('fixes the locale of marketing pages only', () => {
		expect(urlLocale('/')).toBe('en');
		expect(urlLocale('/privacy')).toBe('en');
		expect(urlLocale('/terms/')).toBe('en');
		expect(urlLocale('/de')).toBe('de');
		expect(urlLocale('/de/privacy')).toBe('de');
		expect(urlLocale('/races')).toBeNull();
		expect(urlLocale('/login')).toBeNull();
		expect(urlLocale('/c/abc')).toBeNull();
		expect(urlLocale('/en/privacy')).toBeNull(); // the base locale has no prefix
		expect(urlLocale('/design')).toBeNull(); // "de" only as a whole segment
	});
});

describe('localizePath / delocalizePath', () => {
	it('round-trips every marketing path', () => {
		expect(localizePath('/', 'de')).toBe('/de');
		expect(localizePath('/privacy', 'de')).toBe('/de/privacy');
		expect(localizePath('/terms', 'en')).toBe('/terms');
		for (const p of ['/', '/privacy', '/terms'] as const) {
			expect(delocalizePath(localizePath(p, 'de'))).toBe(p);
			expect(delocalizePath(localizePath(p, 'en'))).toBe(p);
		}
		expect(delocalizePath('/races/1')).toBe('/races/1');
	});
});

describe('parseAcceptLanguage', () => {
	it('honours q-values and ignores regions', () => {
		expect(parseAcceptLanguage('de-CH,de;q=0.9,en;q=0.8')).toBe('de');
		expect(parseAcceptLanguage('fr-FR,fr;q=0.9,de;q=0.7,en;q=0.8')).toBe('en');
		expect(parseAcceptLanguage('en;q=0.5, de;q=0.6')).toBe('de');
		expect(parseAcceptLanguage('de;q=0, en')).toBe('en');
		expect(parseAcceptLanguage('fr, it')).toBeNull();
		expect(parseAcceptLanguage('*')).toBeNull();
		expect(parseAcceptLanguage('')).toBeNull();
		expect(parseAcceptLanguage(null)).toBeNull();
	});
});

describe('resolveLocale', () => {
	const all = { userLocale: 'de', cookie: 'en', acceptLanguage: 'en' };
	it('URL prefix, then saved preference, cookie, Accept-Language, English', () => {
		expect(resolveLocale({ pathname: '/', ...all })).toBe('en');
		expect(resolveLocale({ pathname: '/de/terms', userLocale: 'en' })).toBe('de');
		expect(resolveLocale({ pathname: '/races', ...all })).toBe('de');
		expect(resolveLocale({ pathname: '/races', cookie: 'de', acceptLanguage: 'en' })).toBe('de');
		expect(resolveLocale({ pathname: '/races', userLocale: null, cookie: 'en' })).toBe('en');
		expect(resolveLocale({ pathname: '/races', acceptLanguage: 'de-AT' })).toBe('de');
		expect(resolveLocale({ pathname: '/races' })).toBe('en');
	});
	it('ignores unknown values', () => {
		expect(resolveLocale({ pathname: '/races', userLocale: 'fr', cookie: 'xx' })).toBe('en');
		expect(storedLocale('de')).toBe('de');
		expect(storedLocale('fr')).toBe('en');
		expect(storedLocale(null)).toBe('en');
	});
});

describe('withLocale', () => {
	it('switches messages synchronously and restores the previous locale', () => {
		expect(currentLocale()).toBe('en');
		expect(m.back()).toBe('Back');
		expect(withLocale('de', () => [currentLocale(), m.back()])).toEqual(['de', 'Zurück']);
		expect(withLocale('de', () => withLocale('en', () => m.back()))).toBe('Back');
		expect(currentLocale()).toBe('en');
	});
	it('restores the locale when the function throws, and refuses async functions', () => {
		expect(() =>
			withLocale('de', () => {
				throw new Error('x');
			})
		).toThrow('x');
		expect(currentLocale()).toBe('en');
		expect(() => withLocale('de', () => Promise.resolve(1))).toThrow(/synchronous/);
		expect(currentLocale()).toBe('en');
	});
});

describe('sitemapXml', () => {
	it('lists every marketing page in both locales with hreflang alternates', () => {
		const xml = sitemapXml('https://pacecard.app');
		for (const p of ['', '/privacy', '/terms', '/de', '/de/privacy', '/de/terms']) {
			expect(xml).toContain(`<loc>https://pacecard.app${p || '/'}</loc>`);
		}
		expect(xml.match(/<url>/g)).toHaveLength(6);
		expect(xml).toContain('hreflang="de" href="https://pacecard.app/de/privacy"');
		expect(xml).toContain('hreflang="x-default" href="https://pacecard.app/privacy"');
	});
});
