/** Race-window weather from a forecast and the planned leg times. Pure functions, no I/O. */
import type { Conditions, Prediction } from '#lib/engine-client.ts';
import type { Forecast, ForecastPoint, RaceWeather } from '#lib/weather.ts';

const RAD = Math.PI / 180;
/** Sample step inside a leg (ms). */
const STEP_MS = 10 * 60 * 1000;
/** Points further apart than this are not interpolated across (MET's longest step is 6 h). */
const MAX_GAP_MS = 12 * 3600 * 1000;

export interface LegTimes {
	swimS: number;
	t1S: number;
	bikeS: number;
	t2S: number;
	runS: number;
}

export function legTimes(p: Pick<Prediction, keyof LegTimes>): LegTimes {
	return { swimS: p.swimS, t1S: p.t1S, bikeS: p.bikeS, t2S: p.t2S, runS: p.runS };
}

interface Sample {
	tempC: number;
	u: number;
	v: number;
}

/** Linear interpolation at `t` (temperature, and wind as a vector). Null outside the series. */
function sampleAt(points: ForecastPoint[], t: number): Sample | null {
	if (!points.length || t < points[0].t || t > points[points.length - 1].t) return null;
	let i = 0;
	while (i < points.length - 1 && points[i + 1].t < t) i++;
	const a = points[i];
	const b = points[Math.min(i + 1, points.length - 1)];
	if (b.t - a.t > MAX_GAP_MS) return null;
	const f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
	// u/v point where the wind blows FROM, so the mean direction stays a "from" direction.
	const vec = (p: ForecastPoint) => [
		p.windMS * Math.sin(p.windFromDeg * RAD),
		p.windMS * Math.cos(p.windFromDeg * RAD)
	];
	const [ua, va] = vec(a);
	const [ub, vb] = vec(b);
	return {
		tempC: a.tempC + (b.tempC - a.tempC) * f,
		u: ua + (ub - ua) * f,
		v: va + (vb - va) * f
	};
}

interface LegMean {
	tempC: number;
	maxTempC: number;
	windMS: number;
	windFromDeg: number;
}

function legMean(points: ForecastPoint[], from: number, to: number): LegMean | null {
	const ts: number[] = [];
	for (let t = from; t < to; t += STEP_MS) ts.push(t);
	ts.push(to);
	let temp = 0;
	let max = -Infinity;
	let speed = 0;
	let u = 0;
	let v = 0;
	for (const t of ts) {
		const s = sampleAt(points, t);
		if (!s) return null;
		temp += s.tempC;
		max = Math.max(max, s.tempC);
		speed += Math.hypot(s.u, s.v);
		u += s.u;
		v += s.v;
	}
	const n = ts.length;
	return {
		tempC: temp / n,
		maxTempC: max,
		// Mean speed (what the rider feels); direction of the mean vector.
		windMS: speed / n,
		windFromDeg: (((Math.atan2(u, v) / RAD) % 360) + 360) % 360
	};
}

const r1 = (x: number) => Math.round(x * 10) / 10;

/**
 * Weather over the race window. Null when the forecast does not cover the whole race yet
 * (MET reaches about 9–10 days ahead) or the start is unknown.
 */
export function deriveRaceWeather(
	forecast: Forecast,
	startMs: number,
	legs: LegTimes
): RaceWeather | null {
	const pts = forecast.points;
	const swimEnd = startMs + legs.swimS * 1000;
	const bikeStart = swimEnd + legs.t1S * 1000;
	const bikeEnd = bikeStart + legs.bikeS * 1000;
	const runStart = bikeEnd + legs.t2S * 1000;
	const finish = runStart + legs.runS * 1000;
	const swim = legMean(pts, startMs, Math.max(startMs, swimEnd));
	const bike = legMean(pts, bikeStart, bikeEnd);
	const run = legMean(pts, runStart, Math.max(runStart, finish));
	if (!swim || !bike || !run) return null;

	// Precipitation: each point covers [t, t + its period]; skip overlap with earlier points.
	let precip: number | null = null;
	let prob: number | null = null;
	let coveredUntil = -Infinity;
	for (const p of pts) {
		if (p.precipHours === null) continue;
		const from = Math.max(p.t, coveredUntil);
		const to = p.t + p.precipHours * 3600 * 1000;
		const overlap = Math.min(to, finish) - Math.max(from, startMs);
		if (to > coveredUntil) coveredUntil = to;
		if (overlap <= 0) continue;
		if (p.precipMm !== null) {
			precip = (precip ?? 0) + (p.precipMm * overlap) / (to - p.t);
		}
		if (p.precipProbability !== null) prob = Math.max(prob ?? 0, p.precipProbability);
	}
	let symbol: string | null = null;
	for (const p of pts) {
		if (p.t > bikeStart) break;
		if (p.symbol) symbol = p.symbol;
	}

	return {
		startMs,
		finishMs: finish,
		swim: { tempC: r1(swim.tempC) },
		bike: {
			tempC: r1(bike.tempC),
			windMS: r1(bike.windMS),
			windFromDeg: Math.round(bike.windFromDeg)
		},
		run: { tempC: r1(run.tempC) },
		maxTempC: r1(Math.max(swim.maxTempC, bike.maxTempC, run.maxTempC)),
		precipMm: precip === null ? null : r1(precip),
		precipProbability: prob,
		symbol,
		forecastUpdatedAt: forecast.updatedAt
	};
}

/** Engine conditions: bike temperature and wind; the run gets its own temperature. */
export function toConditions(w: RaceWeather): Conditions {
	return {
		tempC: w.bike.tempC,
		windMS: w.bike.windMS,
		windFromDeg: w.bike.windFromDeg,
		runTempC: w.run.tempC
	};
}

/** Forecast points from 1 h before the start to 1 h after the finish (stored for the audit). */
export function windowPoints(forecast: Forecast, w: RaceWeather): ForecastPoint[] {
	const pad = 3600 * 1000;
	const inside = forecast.points.filter((p) => p.t >= w.startMs - pad && p.t <= w.finishMs + pad);
	const before = forecast.points.filter((p) => p.t < w.startMs - pad).at(-1);
	const after = forecast.points.find((p) => p.t > w.finishMs + pad);
	return [...(before ? [before] : []), ...inside, ...(after ? [after] : [])];
}
