import { describe, expect, it } from 'vitest';
import {
	currencyCookie,
	currencyForCountry,
	currencyFromCookieHeader,
	formatMinor,
	formatPrice,
	parseCurrency,
	priceMinor
} from './currency';
import { countryFromRequest, pickPrice, resolveCurrency } from './server/currency';

const req = (headers: Record<string, string> = {}) => new Request('http://localhost/', { headers });

describe('currency helpers', () => {
	it('CH and LI default to CHF, everything else (and unknown) to EUR', () => {
		expect(currencyForCountry('CH')).toBe('chf');
		expect(currencyForCountry('li')).toBe('chf');
		expect(currencyForCountry('DE')).toBe('eur');
		expect(currencyForCountry(null)).toBe('eur');
		expect(currencyForCountry('')).toBe('eur');
	});

	it('validates currencies and reads the cookie', () => {
		expect(parseCurrency('CHF')).toBe('chf');
		expect(parseCurrency('usd')).toBeNull();
		expect(parseCurrency(undefined)).toBeNull();
		expect(currencyFromCookieHeader('a=1; pc_currency=chf; b=2')).toBe('chf');
		expect(currencyFromCookieHeader('pc_currency=usd')).toBeNull();
		expect(currencyFromCookieHeader('other=chf')).toBeNull();
		expect(currencyFromCookieHeader(null)).toBeNull();
		expect(currencyCookie('chf')).toMatch(/^pc_currency=chf; Path=\/; Max-Age=\d+; SameSite=Lax$/);
	});

	it('formats prices', () => {
		expect(formatPrice('eur', 'race_pass')).toBe('€19');
		expect(formatPrice('chf', 'season_pass')).toBe('CHF 49');
		expect(priceMinor('chf', 'race_pass')).toBe(1900);
		expect(formatMinor(1900, 'chf')).toBe('CHF 19.00');
	});
});

describe('resolveCurrency', () => {
	it('uses the cf-ipcountry header', () => {
		expect(countryFromRequest(req({ 'cf-ipcountry': 'ch' }))).toBe('CH');
		expect(resolveCurrency(req({ 'cf-ipcountry': 'CH' }))).toBe('chf');
		expect(resolveCurrency(req({ 'cf-ipcountry': 'LI' }))).toBe('chf');
		expect(resolveCurrency(req({ 'cf-ipcountry': 'DE' }))).toBe('eur');
		expect(resolveCurrency(req())).toBe('eur');
	});

	it('prefers request.cf.country over the header', () => {
		const r = req({ 'cf-ipcountry': 'DE' });
		Object.defineProperty(r, 'cf', { value: { country: 'CH' } });
		expect(resolveCurrency(r)).toBe('chf');
	});

	it('the cookie choice beats the country', () => {
		expect(resolveCurrency(req({ 'cf-ipcountry': 'CH', cookie: 'pc_currency=eur' }))).toBe('eur');
		expect(resolveCurrency(req({ 'cf-ipcountry': 'DE', cookie: 'pc_currency=chf' }))).toBe('chf');
		expect(resolveCurrency(req({ 'cf-ipcountry': 'CH', cookie: 'pc_currency=xxx' }))).toBe('chf');
	});

	it('x-dev-country only counts when the dev gate is open', () => {
		expect(resolveCurrency(req({ 'x-dev-country': 'CH' }))).toBe('eur');
		expect(resolveCurrency(req({ 'x-dev-country': 'CH' }), true)).toBe('chf');
	});
});

describe('pickPrice', () => {
	const env = {
		STRIPE_PRICE_RACE_PASS: 'e_r',
		STRIPE_PRICE_SEASON_PASS: 'e_s',
		STRIPE_PRICE_RACE_PASS_CHF: 'c_r'
	};
	it('picks the price id per currency and kind, server side', () => {
		expect(pickPrice(env, 'race_pass', 'eur')).toEqual({
			price: 'e_r',
			currency: 'eur',
			fellBack: false
		});
		expect(pickPrice(env, 'race_pass', 'chf')).toEqual({
			price: 'c_r',
			currency: 'chf',
			fellBack: false
		});
	});
	it('falls back to EUR when the CHF price is missing', () => {
		expect(pickPrice(env, 'season_pass', 'chf')).toEqual({
			price: 'e_s',
			currency: 'eur',
			fellBack: true
		});
	});
	it('has no price when nothing is configured', () => {
		expect(pickPrice(undefined, 'race_pass', 'eur').price).toBeUndefined();
	});
});
