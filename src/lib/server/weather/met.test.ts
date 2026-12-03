import { describe, expect, it, vi } from 'vitest';
import { fixtureForecastBody } from './fixtures.ts';
import {
	fetchLocationforecast,
	locationKey,
	parseLocationforecast,
	roundCoord,
	weatherUserAgent
} from './met.ts';

/** Trimmed real-shaped `compact` response: two hourly steps, one 6-hourly step. */
const SAMPLE = {
	type: 'Feature',
	geometry: { type: 'Point', coordinates: [8.8183, 47.2267, 410] },
	properties: {
		meta: { updated_at: '2027-06-10T09:12:44Z', units: { air_temperature: 'celsius' } },
		timeseries: [
			{
				time: '2027-06-10T10:00:00Z',
				data: {
					instant: {
						details: { air_temperature: 18.4, wind_from_direction: 231.2, wind_speed: 3.1 }
					},
					next_1_hours: {
						summary: { symbol_code: 'lightrain' },
						details: { precipitation_amount: 0.3 }
					},
					next_6_hours: {
						summary: { symbol_code: 'rain' },
						details: { precipitation_amount: 2.1 }
					}
				}
			},
			{
				time: '2027-06-10T11:00:00Z',
				data: {
					instant: {
						details: { air_temperature: 19.9, wind_from_direction: 240, wind_speed: 3.6 }
					},
					next_1_hours: { summary: { symbol_code: 'cloudy' }, details: { precipitation_amount: 0 } }
				}
			},
			{ time: '2027-06-19T00:00:00Z', data: { instant: { details: { air_temperature: 12 } } } },
			{
				time: '2027-06-18T18:00:00Z',
				data: {
					instant: { details: { air_temperature: 14.2, wind_from_direction: 10, wind_speed: 1 } },
					next_6_hours: {
						summary: { symbol_code: 'partlycloudy_night' },
						details: { precipitation_amount: 0.4, probability_of_precipitation: 35 }
					}
				}
			}
		]
	}
};

describe('parseLocationforecast', () => {
	it('normalises steps, picks the shortest period, sorts and skips incomplete steps', () => {
		const f = parseLocationforecast(SAMPLE);
		expect(f.lat).toBe(47.2267);
		expect(f.lon).toBe(8.8183);
		expect(f.updatedAt).toBe('2027-06-10T09:12:44Z');
		expect(f.points).toHaveLength(3);
		expect(f.points[0]).toEqual({
			t: Date.parse('2027-06-10T10:00:00Z'),
			tempC: 18.4,
			windMS: 3.1,
			windFromDeg: 231.2,
			precipMm: 0.3,
			precipHours: 1,
			precipProbability: null,
			symbol: 'lightrain'
		});
		expect(f.points[2]).toMatchObject({ precipMm: 0.4, precipHours: 6, precipProbability: 35 });
	});

	it('rejects bodies that are not a Locationforecast', () => {
		expect(() => parseLocationforecast({ error: 'x' })).toThrow();
		expect(() => parseLocationforecast(null)).toThrow();
	});

	it('reads the dev fixture (same shape as the API)', () => {
		const now = Date.parse('2027-06-10T10:20:00Z');
		const f = parseLocationforecast(fixtureForecastBody('hot-windy', now));
		expect(f.points[0].t).toBe(Date.parse('2027-06-10T10:00:00Z'));
		expect(f.points.at(-1)!.t - f.points[0].t).toBeGreaterThan(9 * 24 * 3600 * 1000);
		expect(Math.max(...f.points.map((p) => p.tempC))).toBeGreaterThan(30);
	});
});

describe('MET terms', () => {
	it('rounds coordinates to 4 decimals and keys the cache by them', () => {
		expect(roundCoord(47.226749)).toBe(47.2267);
		expect(locationKey(47.22674999, 8.81826)).toBe('47.2267,8.8183');
	});

	it('User-Agent: env override, else the site host, never an email', () => {
		expect(weatherUserAgent({ WEATHER_USER_AGENT: 'Custom/2 https://x.test' })).toBe(
			'Custom/2 https://x.test'
		);
		expect(weatherUserAgent({ BETTER_AUTH_URL: 'https://pacecard.app/' })).toBe(
			'Pacecard/1.0 https://pacecard.app'
		);
		expect(weatherUserAgent({})).toMatch(/^Pacecard\/1\.0 https:\/\//);
		expect(weatherUserAgent(undefined)).not.toContain('@');
	});
});

const now = Date.parse('2027-06-10T10:00:00Z');
const respond = (status: number, body: unknown = null, headers: Record<string, string> = {}) =>
	vi
		.fn()
		.mockResolvedValue(
			new Response(body === null ? null : JSON.stringify(body), { status, headers })
		);

describe('fetchLocationforecast', () => {
	it('sends User-Agent, rounded coordinates and If-Modified-Since; reads Expires', async () => {
		const expires = 'Thu, 10 Jun 2027 10:31:00 GMT';
		const fetchFn = respond(200, SAMPLE, {
			expires,
			'last-modified': 'Thu, 10 Jun 2027 09:13:00 GMT'
		});
		const out = await fetchLocationforecast({
			lat: 47.226749,
			lon: 8.818261,
			userAgent: 'Pacecard/1.0 https://pacecard.app',
			cached: { lastModified: 'Thu, 10 Jun 2027 08:00:00 GMT' },
			fetchFn,
			now
		});
		const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
		expect(url).toBe(
			'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=47.2267&lon=8.8183'
		);
		const h = init.headers as Record<string, string>;
		expect(h['user-agent']).toBe('Pacecard/1.0 https://pacecard.app');
		expect(h['if-modified-since']).toBe('Thu, 10 Jun 2027 08:00:00 GMT');
		expect(out).toMatchObject({
			kind: 'fresh',
			expiresAt: Date.parse(expires),
			lastModified: 'Thu, 10 Jun 2027 09:13:00 GMT'
		});
	});

	it('203 (deprecated product) still returns the data, with a warning', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const out = await fetchLocationforecast({
			lat: 1,
			lon: 2,
			userAgent: 'ua',
			fetchFn: respond(203, SAMPLE),
			now
		});
		expect(out.kind).toBe('fresh');
		expect(warn).toHaveBeenCalled();
		// No Expires header: 30 minutes.
		expect(out.kind === 'fresh' && out.expiresAt).toBe(now + 30 * 60 * 1000);
	});

	it('304, 429, 5xx, bad body and network errors', async () => {
		const base = { lat: 1, lon: 2, userAgent: 'ua', now };
		expect(
			await fetchLocationforecast({ ...base, fetchFn: respond(304), cached: { lastModified: 'x' } })
		).toMatchObject({ kind: 'not-modified', lastModified: 'x' });
		expect(
			await fetchLocationforecast({
				...base,
				fetchFn: respond(429, null, { 'retry-after': '120' })
			})
		).toEqual({ kind: 'throttled', retryAfterS: 120 });
		expect(await fetchLocationforecast({ ...base, fetchFn: respond(503) })).toMatchObject({
			kind: 'error',
			status: 503
		});
		expect(
			await fetchLocationforecast({ ...base, fetchFn: respond(200, { nope: 1 }) })
		).toMatchObject({ kind: 'error', status: 200 });
		const down = vi.fn().mockRejectedValue(new TypeError('network down'));
		expect(await fetchLocationforecast({ ...base, fetchFn: down })).toMatchObject({
			kind: 'error',
			status: null,
			message: 'network down'
		});
	});
});
