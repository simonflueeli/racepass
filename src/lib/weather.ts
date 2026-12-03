/**
 * Race-week weather (M6): shared types and display helpers. Client-safe (no server imports).
 * Units follow the engine: °C, m/s, degrees the wind blows FROM; km/h only at the UI edge.
 * Text follows the current locale (`#lib/i18n`).
 */
import { m } from '#lib/i18n/index.ts';

/** One forecast time step, normalised from MET Norway Locationforecast `compact`. */
export interface ForecastPoint {
	/** UTC ms. */
	t: number;
	tempC: number;
	windMS: number;
	windFromDeg: number;
	/** Precipitation (mm) in the period after `t`, with its length in hours (1, 6 or 12). */
	precipMm: number | null;
	precipHours: number | null;
	/** % chance of precipitation in that period; only in the `complete` product, null otherwise. */
	precipProbability: number | null;
	/** MET symbol code for that period, e.g. "rain", "clearsky_day". */
	symbol: string | null;
}

export interface Forecast {
	lat: number;
	lon: number;
	/** MET `meta.updated_at`, ISO string. */
	updatedAt: string | null;
	points: ForecastPoint[];
}

/** Weather over the race window, derived from a forecast and the planned leg times. */
export interface RaceWeather {
	/** UTC ms of the race start and the planned finish. */
	startMs: number;
	finishMs: number;
	/** Mean air temperature per leg, °C (one decimal). */
	swim: { tempC: number };
	bike: { tempC: number; windMS: number; windFromDeg: number };
	run: { tempC: number };
	maxTempC: number;
	/** Total precipitation over the race window, mm; null when the forecast has none. */
	precipMm: number | null;
	/** Highest % chance of precipitation in the window; null when the product does not give it. */
	precipProbability: number | null;
	/** Symbol for the period at the bike start. */
	symbol: string | null;
	forecastUpdatedAt: string | null;
}

/** What the forecast changes against the plan without forecast (still air, 20 °C). */
export interface PlanDelta {
	finishS: number;
	/** Paid plans only (null for the free prediction). */
	fluidMlPerH: number | null;
	carbsGPerH: number | null;
}

/** Everything the race and plan pages need for the weather card. */
export interface WeatherView {
	weather: RaceWeather;
	/** UTC ms the forecast was checked. */
	checkedAt: number;
	/** True once the latest plan uses the forecast (from 7 days out). */
	applied: boolean;
	/** Null until the forecast was applied. Fluid/carbs are null for free users. */
	delta: PlanDelta | null;
	/** Whether the user sees paid details (per-section targets, fuel). */
	paid: boolean;
}

const COMPASS = () => m.weather_compass().split(' ');

/** 8-point compass name of a direction in degrees ("SW" for 225). */
export function compass(deg: number): string {
	const i = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
	return COMPASS()[i];
}

export const msToKmh = (ms: number) => ms * 3.6;

/** "15 km/h from SW", or "calm" below 1 km/h. */
export function formatWind(windMS: number, fromDeg: number): string {
	const kmh = Math.round(msToKmh(windMS));
	return kmh < 1 ? m.weather_calm() : m.weather_wind({ kmh, from: compass(fromDeg) });
}

export function formatTemp(tempC: number): string {
	return `${Math.round(tempC)} °C`;
}

/** "24 °C, 15 km/h from SW": the bike leg, which drives the plan. */
export function conditionsLine(w: RaceWeather): string {
	return `${formatTemp(w.bike.tempC)}, ${formatWind(w.bike.windMS, w.bike.windFromDeg)}`;
}

/** Signed minutes:seconds, "+4:10" / "−0:45" / "±0:00". */
export function formatSignedDuration(s: number): string {
	const r = Math.round(s);
	const sign = r > 0 ? '+' : r < 0 ? '−' : '±';
	const a = Math.abs(r);
	return `${sign}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`;
}

/** Signed number with unit, "+100 ml/h" / "−5 g/h" / "±0 ml/h". */
export function formatSigned(n: number, unit: string): string {
	const r = Math.round(n);
	const sign = r > 0 ? '+' : r < 0 ? '−' : '±';
	return `${sign}${Math.abs(r)} ${unit}`;
}
