/** Weather rules (M6): when a forecast is used, when the plan "changed", what free users see. */
import type { Conditions, Prediction, RacePlan } from '#lib/engine-client.ts';
import type { PlanDelta } from '#lib/weather.ts';

export const WEATHER = {
	/** Races starting within this many days are checked (MET reaches ~9–10 days ahead). */
	lookaheadDays: 10,
	/** From this many days out the forecast is applied to the plan and the first email goes out. */
	applyDays: 7,
	/** "Plan changed" email thresholds against the last plan the user was emailed about. */
	materialFinishS: 180,
	materialFluidMlPerH: 100,
	/** A new plan version is stored only when conditions moved at least this much. */
	minTempChangeC: 1,
	minWindChangeMS: 1,
	minDirChangeDeg: 30
} as const;

const DAY_MS = 24 * 3600 * 1000;

export function daysUntil(startMs: number, now: number): number {
	return (startMs - now) / DAY_MS;
}

/** In the cron window: starts in the future, at most `lookaheadDays` away. */
export function inLookahead(startMs: number, now: number): boolean {
	const d = daysUntil(startMs, now);
	return d > 0 && d <= WEATHER.lookaheadDays;
}

export function inApplyWindow(startMs: number, now: number): boolean {
	const d = daysUntil(startMs, now);
	return d > 0 && d <= WEATHER.applyDays;
}

function dirDiff(a: number, b: number): number {
	const d = Math.abs((((a - b) % 360) + 360) % 360);
	return d > 180 ? 360 - d : d;
}

/** True when `next` differs enough from `prev` (undefined = engine defaults) to recompute. */
export function conditionsChanged(prev: Conditions | undefined, next: Conditions): boolean {
	if (!prev) return true;
	const W = WEATHER;
	if (Math.abs(prev.tempC - next.tempC) >= W.minTempChangeC) return true;
	if (Math.abs((prev.runTempC ?? prev.tempC) - (next.runTempC ?? next.tempC)) >= W.minTempChangeC)
		return true;
	if (Math.abs(prev.windMS - next.windMS) >= W.minWindChangeMS) return true;
	const windy = Math.max(prev.windMS, next.windMS) >= W.minWindChangeMS;
	return windy && dirDiff(prev.windFromDeg, next.windFromDeg) >= W.minDirChangeDeg;
}

function isFull(p: Prediction | RacePlan): p is RacePlan {
	return 'fuel' in p && 'bike' in p;
}

/**
 * `after − before`. Fluid and carbs only when both sides are full plans and `paid` is true:
 * free users get the finish delta only.
 */
export function planDelta(
	before: Prediction | RacePlan,
	after: Prediction | RacePlan,
	paid: boolean
): PlanDelta {
	const full = paid && isFull(before) && isFull(after);
	return {
		finishS: after.totalS - before.totalS,
		fluidMlPerH: full ? after.fuel.fluidMlPerH - before.fuel.fluidMlPerH : null,
		carbsGPerH: full ? after.fuel.carbsGPerH - before.fuel.carbsGPerH : null
	};
}

/** Material change: finish moved ≥ 3 min, or (paid) fluid moved ≥ 100 ml/h, either direction. */
export function isMaterialChange(d: PlanDelta): boolean {
	if (Math.abs(d.finishS) >= WEATHER.materialFinishS) return true;
	return d.fluidMlPerH !== null && Math.abs(d.fluidMlPerH) >= WEATHER.materialFluidMlPerH;
}
