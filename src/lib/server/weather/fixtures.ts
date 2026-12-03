/**
 * Synthetic MET Locationforecast `compact` responses for the dev endpoint, unit tests and e2e, so
 * nothing there touches the network. Same shape as the real API: hourly steps for ~60 h, then
 * 6-hourly to ~9.5 days, starting at the current UTC hour.
 */

export type FixtureName = 'hot-windy' | 'mild';

interface Profile {
	/** Daily mean and half amplitude of temperature (peak ~15:00 UTC). */
	meanC: number;
	ampC: number;
	windMS: number;
	windFromDeg: number;
	precipMmPerH: number;
	symbol: string;
}

const PROFILES: Record<FixtureName, Profile> = {
	// Hot and windy: ~31–33 °C in the afternoon, 8 m/s (29 km/h) from the south-west.
	'hot-windy': {
		meanC: 27,
		ampC: 6,
		windMS: 8,
		windFromDeg: 225,
		precipMmPerH: 0,
		symbol: 'clearsky_day'
	},
	// Mild: close to the engine defaults.
	mild: {
		meanC: 19,
		ampC: 3,
		windMS: 1.5,
		windFromDeg: 300,
		precipMmPerH: 0.2,
		symbol: 'cloudy'
	}
};

const HOUR = 3600 * 1000;

export function fixtureForecastBody(name: FixtureName, now: number, at = { lat: 47.2, lon: 8.8 }) {
	const p = PROFILES[name];
	const start = Math.floor(now / HOUR) * HOUR;
	const tempAt = (t: number) => {
		const h = new Date(t).getUTCHours();
		return Math.round((p.meanC + p.ampC * Math.cos(((h - 15) / 24) * 2 * Math.PI)) * 10) / 10;
	};
	const steps: unknown[] = [];
	const end = start + 228 * HOUR;
	for (let t = start; t <= end;) {
		const hourly = t < start + 60 * HOUR;
		const period = (hours: number) => ({
			summary: { symbol_code: p.symbol },
			details: { precipitation_amount: Math.round(p.precipMmPerH * hours * 10) / 10 }
		});
		steps.push({
			time: new Date(t).toISOString().replace('.000Z', 'Z'),
			data: {
				instant: {
					details: {
						air_pressure_at_sea_level: 1015,
						air_temperature: tempAt(t),
						cloud_area_fraction: 10,
						relative_humidity: 45,
						wind_from_direction: p.windFromDeg,
						wind_speed: p.windMS
					}
				},
				...(hourly ? { next_1_hours: period(1) } : {}),
				next_6_hours: period(6),
				next_12_hours: { summary: { symbol_code: p.symbol } }
			}
		});
		t += hourly ? HOUR : 6 * HOUR;
	}
	return {
		type: 'Feature',
		geometry: { type: 'Point', coordinates: [at.lon, at.lat, 400] },
		properties: {
			meta: {
				updated_at: new Date(start).toISOString().replace('.000Z', 'Z'),
				units: {
					air_temperature: 'celsius',
					precipitation_amount: 'mm',
					wind_from_direction: 'degrees',
					wind_speed: 'm/s'
				}
			},
			timeseries: steps
		}
	};
}

/**
 * A `fetch` that answers every MET request with the fixture. `Expires` is "now", so the cached
 * fixture is replaced by real data on the next real run.
 */
export function fixtureFetch(name: FixtureName, now: number): typeof fetch {
	return (input: RequestInfo | URL) => {
		const url = new URL(
			typeof input === 'string' ? input : input instanceof URL ? input : input.url
		);
		const lat = Number(url.searchParams.get('lat'));
		const lon = Number(url.searchParams.get('lon'));
		return Promise.resolve(
			new Response(JSON.stringify(fixtureForecastBody(name, now, { lat, lon })), {
				status: 200,
				headers: {
					'content-type': 'application/json',
					expires: new Date(now).toUTCString(),
					'last-modified': new Date(now).toUTCString()
				}
			})
		);
	};
}
