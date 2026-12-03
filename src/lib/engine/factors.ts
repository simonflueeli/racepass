/**
 * Calibrated athlete factors (M7 follow-ups), clamped to the bounds in `config.calibration`.
 * Missing or non-finite values mean "default", so plans without them are unchanged.
 */
import { config } from './config';
import type { AthleteInputs } from './types';

const C = config.calibration;

function bounded(v: number | undefined, lo: number, hi: number, fallback: number): number {
	return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
}

/** Carb-rate multiplier (self-report). */
export function carbsFactorOf(a: Pick<AthleteInputs, 'carbsFactor'>): number {
	return bounded(a.carbsFactor, C.carbsFactorMin, C.carbsFactorMax, 1);
}

/** Multiplier on the share of sweat replaced (self-report). */
export function fluidFactorOf(a: Pick<AthleteInputs, 'fluidFactor'>): number {
	return bounded(a.fluidFactor, C.fluidFactorMin, C.fluidFactorMax, 1);
}

/** Extra hold back on the run (fade). */
export function runHoldBackOf(a: Pick<AthleteInputs, 'runHoldBack'>): number {
	return bounded(a.runHoldBack, 0, C.holdBackMax, 0);
}
