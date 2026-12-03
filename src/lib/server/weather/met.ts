/**
 * MET Norway Locationforecast 2.0 (`compact`): free, no key. Terms
 * (https://api.met.no/doc/TermsOfService): identify with a User-Agent that has a contact (our
 * site), use at most 4 decimals in coordinates, cache and honour `Expires`, send
 * `If-Modified-Since`, back off on 429. 203 means the product is deprecated (still valid data).
 * Data licence: CC BY 4.0, credit "MET Norway" where the forecast is shown.
 */
import type { Forecast, ForecastPoint } from '#lib/weather.ts';

export const MET_URL = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';

/** Without an `Expires` header, wait this long before asking again (ms). */
const DEFAULT_TTL_MS = 30 * 60 * 1000;
const TIMEOUT_MS = 10_000;

/** MET asks for at most 4 decimals (more defeats their cache). */
export function roundCoord(x: number): number {
	return Math.round(x * 1e4) / 1e4;
}

export function locationKey(lat: number, lon: number): string {
	return `${roundCoord(lat).toFixed(4)},${roundCoord(lon).toFixed(4)}`;
}

/**
 * Identifying User-Agent: WEATHER_USER_AGENT when set, else "Pacecard/1.0 https://<site host>".
 * Never a personal email address.
 */
export function weatherUserAgent(
	env: Pick<Env, 'WEATHER_USER_AGENT' | 'BETTER_AUTH_URL'> | undefined
): string {
	const custom = env?.WEATHER_USER_AGENT?.trim();
	if (custom) return custom;
	try {
		if (env?.BETTER_AUTH_URL) return `Pacecard/1.0 https://${new URL(env.BETTER_AUTH_URL).host}`;
	} catch {
		// Malformed URL: fall through.
	}
	return 'Pacecard/1.0 https://pacecard.app';
}

type Details = Record<string, number | undefined>;
interface Period {
	summary?: { symbol_code?: string };
	details?: Details;
}
interface MetStep {
	time?: string;
	data?: {
		instant?: { details?: Details };
		next_1_hours?: Period;
		next_6_hours?: Period;
		next_12_hours?: Period;
	};
}
interface MetBody {
	geometry?: { coordinates?: number[] };
	properties?: { meta?: { updated_at?: string }; timeseries?: MetStep[] };
}

/**
 * Normalise a Locationforecast body (compact or complete). Steps without temperature or wind are
 * skipped; per step the shortest period with data supplies precipitation and symbol.
 * Throws when the body is not a Locationforecast response.
 */
export function parseLocationforecast(body: unknown, at?: { lat: number; lon: number }): Forecast {
	const b = body as MetBody | null;
	const series = b?.properties?.timeseries;
	if (!Array.isArray(series)) throw new Error('Not a Locationforecast response');
	const coords = b?.geometry?.coordinates;
	const points: ForecastPoint[] = [];
	for (const step of series) {
		const t = Date.parse(step?.time ?? '');
		const inst = step?.data?.instant?.details;
		const tempC = inst?.air_temperature;
		const windMS = inst?.wind_speed;
		if (!Number.isFinite(t) || typeof tempC !== 'number' || typeof windMS !== 'number') continue;
		const periods: [number, Period | undefined][] = [
			[1, step.data?.next_1_hours],
			[6, step.data?.next_6_hours],
			[12, step.data?.next_12_hours]
		];
		const withData = periods.find(([, p]) => p?.details || p?.summary);
		const det = withData?.[1]?.details;
		const precip = det?.precipitation_amount;
		const prob = det?.probability_of_precipitation;
		points.push({
			t,
			tempC,
			windMS,
			windFromDeg: inst?.wind_from_direction ?? 0,
			precipMm: typeof precip === 'number' ? precip : null,
			precipHours: typeof precip === 'number' && withData ? withData[0] : null,
			precipProbability: typeof prob === 'number' ? prob : null,
			symbol: withData?.[1]?.summary?.symbol_code ?? null
		});
	}
	points.sort((a, b) => a.t - b.t);
	return {
		lat: at?.lat ?? (typeof coords?.[1] === 'number' ? coords[1] : 0),
		lon: at?.lon ?? (typeof coords?.[0] === 'number' ? coords[0] : 0),
		updatedAt: b?.properties?.meta?.updated_at ?? null,
		points
	};
}

export interface CachedForecast {
	forecast: Forecast;
	expiresAt: number;
	lastModified: string | null;
}

export type FetchOutcome =
	/** New data (200, or 203 = deprecated product). */
	| { kind: 'fresh'; forecast: Forecast; expiresAt: number; lastModified: string | null }
	/** 304: the cached forecast is still current; only the expiry moved. */
	| { kind: 'not-modified'; expiresAt: number; lastModified: string | null }
	/** 429: stop asking MET for the rest of this run. */
	| { kind: 'throttled'; retryAfterS: number | null }
	/** 5xx, network error, timeout or unreadable body: try again next run. */
	| { kind: 'error'; status: number | null; message: string };

function expiry(res: Response, now: number): number {
	const e = Date.parse(res.headers.get('expires') ?? '');
	return Number.isFinite(e) && e > now ? e : now + DEFAULT_TTL_MS;
}

/** One request to MET for a location; `cached` adds `If-Modified-Since`. Never throws. */
export async function fetchLocationforecast(opts: {
	lat: number;
	lon: number;
	userAgent: string;
	cached?: Pick<CachedForecast, 'lastModified'> | null;
	fetchFn?: typeof fetch;
	now?: number;
}): Promise<FetchOutcome> {
	const now = opts.now ?? Date.now();
	const lat = roundCoord(opts.lat);
	const lon = roundCoord(opts.lon);
	const url = `${MET_URL}?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`;
	const headers: Record<string, string> = {
		'user-agent': opts.userAgent,
		accept: 'application/json'
	};
	if (opts.cached?.lastModified) headers['if-modified-since'] = opts.cached.lastModified;
	let res: Response;
	try {
		res = await (opts.fetchFn ?? fetch)(url, {
			headers,
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
	} catch (e) {
		return {
			kind: 'error',
			status: null,
			message: e instanceof Error ? e.message : 'fetch failed'
		};
	}
	const lastModified = res.headers.get('last-modified') ?? opts.cached?.lastModified ?? null;
	if (res.status === 304)
		return { kind: 'not-modified', expiresAt: expiry(res, now), lastModified };
	if (res.status === 429) {
		const ra = Number(res.headers.get('retry-after'));
		return { kind: 'throttled', retryAfterS: Number.isFinite(ra) && ra > 0 ? ra : null };
	}
	if (res.status !== 200 && res.status !== 203) {
		return { kind: 'error', status: res.status, message: `MET answered ${res.status}` };
	}
	if (res.status === 203) {
		console.warn(
			JSON.stringify({ event: 'weather_deprecated', message: 'MET product is deprecated (203)' })
		);
	}
	try {
		const forecast = parseLocationforecast(await res.json(), { lat, lon });
		return { kind: 'fresh', forecast, expiresAt: expiry(res, now), lastModified };
	} catch (e) {
		return {
			kind: 'error',
			status: res.status,
			message: e instanceof Error ? e.message : 'unreadable body'
		};
	}
}
