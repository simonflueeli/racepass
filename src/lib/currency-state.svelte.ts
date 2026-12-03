/**
 * Client-side currency for pages that cannot get it from the server (the prerendered landing page
 * and the pricing CTAs). Starts as EUR (what was prerendered); `init()` then applies the saved
 * choice (cookie) or asks `/api/currency` for the country default. `set()` stores the explicit
 * choice in a cookie, so every page and the server agree. Only mutate it in the browser (module
 * state is shared between requests during SSR); /pass gets its currency from its server load.
 */
import {
	currencyCookie,
	currencyFromCookieHeader,
	parseCurrency,
	DEFAULT_CURRENCY,
	type Currency
} from './currency.ts';

let value = $state<Currency>(DEFAULT_CURRENCY);
let started = false;
const browser = typeof document !== 'undefined';

export const currencyState = {
	get value(): Currency {
		return value;
	},
	/** Explicit choice from the switch: remembered in a cookie. */
	set(c: Currency) {
		value = c;
		if (browser) document.cookie = currencyCookie(c);
	},
	/** Once per page load: cookie, else the server's country default. */
	async init() {
		if (!browser || started) return;
		started = true;
		const saved = currencyFromCookieHeader(document.cookie);
		if (saved) {
			value = saved;
			return;
		}
		try {
			const res = await fetch('/api/currency');
			if (!res.ok) return;
			const c = parseCurrency((await res.json<{ currency?: unknown }>()).currency);
			if (c) value = c;
		} catch {
			// Stay on EUR.
		}
	}
};
