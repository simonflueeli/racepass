/**
 * Currencies and the price list shown to customers (isomorphic: used by the landing page, /pass
 * and the server). EUR everywhere except Switzerland and Liechtenstein, which pay CHF; anyone can
 * switch. The amounts here are DISPLAY copy only: what is charged is the Stripe Price behind
 * `STRIPE_PRICE_*[_CHF]`, chosen by the server. Keep the two in sync when prices change.
 */
import { currentLocale } from '#lib/i18n/index.ts';
import { formatDecimal } from '#lib/format.ts';

export type Currency = 'eur' | 'chf';
export type PriceKey = 'race_pass' | 'season_pass';

export const CURRENCIES: readonly Currency[] = ['eur', 'chf'];
export const DEFAULT_CURRENCY: Currency = 'eur';

/** Whole-unit prices per currency. CHF values are placeholders: the owner sets the real ones. */
export const PRICES: Record<Currency, Record<PriceKey, number>> = {
	eur: { race_pass: 19, season_pass: 49 },
	chf: { race_pass: 19, season_pass: 49 }
};

/** ISO 3166 alpha-2 codes that default to CHF. */
export const CHF_COUNTRIES: readonly string[] = ['CH', 'LI'];

/** Cookie holding the visitor's explicit choice (not set until they use the switch). */
export const CURRENCY_COOKIE = 'pc_currency';
export const CURRENCY_COOKIE_MAX_AGE_S = 365 * 24 * 60 * 60;

export function parseCurrency(v: unknown): Currency | null {
	if (typeof v !== 'string') return null;
	const c = v.trim().toLowerCase();
	return c === 'eur' || c === 'chf' ? c : null;
}

/** CH and LI → CHF, everything else (including unknown) → EUR. */
export function currencyForCountry(country: string | null | undefined): Currency {
	return country && CHF_COUNTRIES.includes(country.trim().toUpperCase()) ? 'chf' : 'eur';
}

/** The currency stored in a `Cookie` header (or `document.cookie`), if valid. */
export function currencyFromCookieHeader(header: string | null | undefined): Currency | null {
	if (!header) return null;
	for (const part of header.split(';')) {
		const i = part.indexOf('=');
		if (i > 0 && part.slice(0, i).trim() === CURRENCY_COOKIE) {
			return parseCurrency(part.slice(i + 1).trim());
		}
	}
	return null;
}

/** Cookie string for `document.cookie` (the choice is a preference, readable by the page). */
export function currencyCookie(c: Currency): string {
	return `${CURRENCY_COOKIE}=${c}; Path=/; Max-Age=${CURRENCY_COOKIE_MAX_AGE_S}; SameSite=Lax`;
}

/** "€19" / "CHF 19" (German: "19 €" / "CHF 19"). */
export function formatPrice(currency: Currency, key: PriceKey): string {
	const n = PRICES[currency][key];
	if (currency === 'chf') return `CHF ${n}`;
	return currentLocale() === 'de' ? `${n} €` : `€${n}`;
}

/** Smallest currency unit (cents / Rappen), for dev checkout records. */
export function priceMinor(currency: Currency, key: PriceKey): number {
	return PRICES[currency][key] * 100;
}

/** "CHF 19.00" (German "CHF 19,00") from a stored amount in the smallest unit, e.g. for /account. */
export function formatMinor(amount: number, currency: string): string {
	return `${currency.toUpperCase()} ${formatDecimal(amount / 100, 2)}`;
}
