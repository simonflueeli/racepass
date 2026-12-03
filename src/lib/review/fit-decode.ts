/**
 * Browser-side .FIT decoding with the official Garmin FIT SDK. Imported dynamically by the review
 * page only (the SDK's profile tables are large), so it never lands in the first-load bundle.
 * Also used by unit tests in Node.
 */
import { Decoder, Stream, Utils } from '@garmin/fitsdk';
import {
	FitSummaryError,
	type FitActivity,
	type FitRecord,
	type FitSession
} from './fit-summary.ts';
import { MAX_FIT_DECODE_BYTES } from './limits.ts';

function ms(v: unknown): number | null {
	if (v instanceof Date) return v.getTime();
	if (typeof v === 'number' && Number.isFinite(v)) return v * 1000 + Utils.FIT_EPOCH_MS;
	return null;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function sessionOf(m: Record<string, unknown>): FitSession | null {
	const startMs = ms(m.startTime) ?? null;
	const elapsedS = num(m.totalElapsedTime) ?? num(m.totalTimerTime);
	if (startMs === null || elapsedS === null) return null;
	return {
		sport: typeof m.sport === 'string' ? m.sport : '',
		startMs,
		elapsedS,
		distanceM: num(m.totalDistance),
		avgHr: num(m.avgHeartRate)
	};
}

/** Decode one .FIT file into the plain shape `fit-summary.ts` works on. */
export function decodeFit(bytes: Uint8Array): FitActivity {
	if (bytes.byteLength > MAX_FIT_DECODE_BYTES) throw new FitSummaryError('This file is too large.');
	const copy = bytes.slice();
	const stream = Stream.fromArrayBuffer(copy.buffer);
	if (!Decoder.isFIT(stream)) throw new FitSummaryError('This is not a .FIT file.');
	const decoder = new Decoder(stream);
	const { messages, errors } = decoder.read({ mergeHeartRates: true });
	const records: FitRecord[] = [];
	for (const r of messages.recordMesgs ?? []) {
		const m = r as unknown as Record<string, unknown>;
		const tMs = ms(m.timestamp);
		if (tMs === null) continue;
		records.push({
			tMs,
			distM: num(m.distance),
			powerW: num(m.power),
			hr: num(m.heartRate),
			speedMS: num(m.enhancedSpeed) ?? num(m.speed)
		});
	}
	const sessions = (messages.sessionMesgs ?? [])
		.map((s) => sessionOf(s as unknown as Record<string, unknown>))
		.filter((s): s is FitSession => s !== null);
	const laps = (messages.lapMesgs ?? [])
		.map((s) => sessionOf(s as unknown as Record<string, unknown>))
		.filter((s): s is FitSession => s !== null);
	if (!sessions.length && !laps.length && !records.length) {
		throw new FitSummaryError(
			errors.length ? 'This .FIT file could not be read.' : 'This file has no activity data.'
		);
	}
	records.sort((a, b) => a.tMs - b.tMs);
	return { sessions, laps, records };
}
