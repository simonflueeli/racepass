/**
 * Server side of currency selection: which currency a request gets by default, and which Stripe
 * Price id a checkout uses. Pure (no `cloudflare:workers` import) so it is unit-testable.
 */
import {
	currencyForCountry,
	currencyFromCookieHeader,
	type Currency,
	type PriceKey
} from '#lib/currency.ts';
import type { StripeEnv } from './stripe';

/** Header that fakes the visitor country while the dev gate is open (local dev and e2e only). */
export const DEV_COUNTRY_HEADER = 'x-dev-country';

/**
 * Visitor country from Cloudflare: `request.cf.country` when the runtime provides it (SvelteKit on
 * Workers has no `event.platform`; the original Request carries `cf`), else the `cf-ipcountry`
 * header Cloudflare adds to every proxied request. With `allowDevOverride` (dev gate open) the
 * `x-dev-country` header wins, so e2e can pretend to be in Switzerland.
 */
export function countryFromRequest(request: Request, allowDevOverride = false): string | null {
	if (allowDevOverride) {
		const fake = request.headers.get(DEV_COUNTRY_HEADER);
		if (fake) return fake.trim().toUpperCase();
	}
	const cf = (request as Request & { cf?: { country?: unknown } }).cf;
	const fromCf = typeof cf?.country === 'string' ? cf.country : null;
	return (fromCf ?? request.headers.get('cf-ipcountry'))?.trim().toUpperCase() || null;
}

/** The visitor's choice (cookie) first, then the country default. */
export function resolveCurrency(request: Request, allowDevOverride = false): Currency {
	return (
		currencyFromCookieHeader(request.headers.get('cookie')) ??
		currencyForCountry(countryFromRequest(request, allowDevOverride))
	);
}

export interface PriceChoice {
	/** Stripe Price id to charge, or undefined when nothing usable is configured. */
	price: string | undefined;
	/** The currency that will really be charged. */
	currency: Currency;
	/** The buyer asked for CHF but only the EUR price exists. */
	fellBack: boolean;
}

type PriceEnv = Partial<
	Pick<
		StripeEnv,
		| 'STRIPE_PRICE_RACE_PASS'
		| 'STRIPE_PRICE_SEASON_PASS'
		| 'STRIPE_PRICE_RACE_PASS_CHF'
		| 'STRIPE_PRICE_SEASON_PASS_CHF'
	>
>;

/** Server-side price selection: the client only names the currency, never an amount or id. */
export function pickPrice(env: PriceEnv | undefined, kind: PriceKey, want: Currency): PriceChoice {
	const eur = kind === 'race_pass' ? env?.STRIPE_PRICE_RACE_PASS : env?.STRIPE_PRICE_SEASON_PASS;
	if (want === 'chf') {
		const chf =
			kind === 'race_pass' ? env?.STRIPE_PRICE_RACE_PASS_CHF : env?.STRIPE_PRICE_SEASON_PASS_CHF;
		if (chf) return { price: chf, currency: 'chf', fellBack: false };
		return { price: eur, currency: 'eur', fellBack: true };
	}
	return { price: eur, currency: 'eur', fellBack: false };
}
