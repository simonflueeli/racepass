import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Encoder, Profile, type Mesg } from '@garmin/fitsdk';
import { buildPlan, calibrate, reviewRace } from '#lib/engine/index.ts';
import { mockupAthlete, mockupCourse, mockupSetup } from '#lib/engine/__fixtures__/helpers.ts';
import { decodeFit } from './fit-decode.ts';
import {
	activitySport,
	activityStartMs,
	FitSummaryError,
	findLegs,
	legStreams,
	mergeActivities,
	normalizedPower,
	splitByDistance,
	summarizeActivity,
	type FitActivity,
	type PlanShape
} from './fit-summary.ts';
import { planShapeOf } from './shape.ts';

const fixture = (name: string) =>
	new Uint8Array(readFileSync(new URL(`../../../tests/fixtures/fit/${name}`, import.meta.url)));

const mesg = (m: Record<string, unknown>) => m as Mesg;
const course = mockupCourse();
const plan = buildPlan(course, mockupSetup, mockupAthlete);
const shape: PlanShape = planShapeOf(plan, mockupSetup.runM);

describe('decodeFit', () => {
	it('reads sessions, laps and records of the multisport fixture', () => {
		const a = decodeFit(fixture('multisport-70.3.fit'));
		expect(a.sessions.map((s) => s.sport)).toEqual([
			'swimming',
			'transition',
			'cycling',
			'transition',
			'running'
		]);
		expect(a.laps).toHaveLength(5);
		expect(a.records.length).toBeGreaterThan(3000);
		expect(a.records.some((r) => r.powerW === 268)).toBe(true);
	});

	it('rejects files that are not FIT', () => {
		expect(() => decodeFit(new TextEncoder().encode('<gpx></gpx> not a fit file'))).toThrow(
			FitSummaryError
		);
	});
});

describe('findLegs', () => {
	it('multisport: leg and transition durations from the sessions', () => {
		const legs = findLegs(decodeFit(fixture('multisport-70.3.fit')));
		expect(legs.t1S).toBe(281);
		expect(legs.t2S).toBe(164);
		expect((legs.swim!.endMs - legs.swim!.startMs) / 1000).toBe(1995);
		expect(legs.bike!.kind).toBe('bike');
		expect(legs.run!.kind).toBe('run');
	});

	it('separate files: transitions from the gaps between them', () => {
		const merged = mergeActivities(
			['run.fit', 'swim.fit', 'bike.fit'].map((f) => decodeFit(fixture(f)))
		);
		const legs = findLegs(merged);
		expect(legs.t1S).toBe(281);
		expect(legs.t2S).toBe(164);
	});

	it('sport and start of each file (labels of kept originals)', () => {
		expect(activitySport(decodeFit(fixture('multisport-70.3.fit')))).toBe('multi');
		const files = ['run.fit', 'swim.fit', 'bike.fit'].map((f) => decodeFit(fixture(f)));
		expect(files.map(activitySport)).toEqual(['run', 'swim', 'bike']);
		const ordered = [...files].sort((a, b) => activityStartMs(a) - activityStartMs(b));
		expect(ordered.map(activitySport)).toEqual(['swim', 'bike', 'run']);
		expect(activitySport({ sessions: [], laps: [], records: [] })).toBeNull();
	});

	it('falls back to laps when there are no sessions', () => {
		const a = decodeFit(fixture('multisport-70.3.fit'));
		const legs = findLegs({ ...a, sessions: [] });
		expect(legs.t1S).toBe(281);
	});

	it('back-to-back sessions without transition markers: transitions unknown', () => {
		const a: FitActivity = {
			sessions: [
				{ sport: 'cycling', startMs: 0, elapsedS: 100, distanceM: 1000, avgHr: null },
				{ sport: 'running', startMs: 100_000, elapsedS: 100, distanceM: 300, avgHr: null }
			],
			laps: [],
			records: []
		};
		const legs = findLegs(a);
		expect(legs.t2S).toBeNull();
		expect(legs.swim).toBeNull();
	});

	it('throws on an activity without swim, bike or run', () => {
		const a: FitActivity = {
			sessions: [{ sport: 'tennis', startMs: 0, elapsedS: 60, distanceM: null, avgHr: null }],
			laps: [],
			records: []
		};
		expect(() => findLegs(a)).toThrow('No swim, bike or run found');
	});
});

describe('section mapping', () => {
	it('splits by distance scaled to the planned length', () => {
		const leg = { kind: 'bike' as const, startMs: 0, endMs: 100_000, distanceM: null, avgHr: null };
		// 100 s at a constant 11 m/s = 1,100 m in the file for a 1,000 m planned leg.
		const recs = Array.from({ length: 101 }, (_, s) => ({
			tMs: s * 1000,
			distM: s * 11,
			powerW: s < 50 ? 100 : 300,
			hr: null,
			speedMS: 11
		}));
		const s = legStreams(recs, leg);
		const parts = splitByDistance(s, 1000, [
			{ startM: 0, endM: 500 },
			{ startM: 500, endM: 1000 }
		])!;
		expect(parts.map((p) => p.durationS)).toEqual([50, 50]);
	});

	it('records far apart count as stopped (no power in between)', () => {
		const leg = { kind: 'bike' as const, startMs: 0, endMs: 60_000, distanceM: null, avgHr: null };
		const recs = [
			{ tMs: 0, distM: 0, powerW: 200, hr: null, speedMS: 10 },
			{ tMs: 30_000, distM: 10, powerW: 200, hr: null, speedMS: 10 },
			{ tMs: 60_000, distM: 300, powerW: 200, hr: null, speedMS: 10 }
		];
		const s = legStreams(recs, leg);
		expect(s.p![5]).toBe(0);
	});

	it('NP equals the average for steady power and exceeds it for surges', () => {
		const steady = new Float64Array(600).fill(200);
		expect(normalizedPower(steady, 0, 600)).toBeCloseTo(200, 6);
		const surgy = new Float64Array(600).map((_, i) => (Math.floor(i / 60) % 2 ? 300 : 100));
		expect(normalizedPower(surgy, 0, 600)!).toBeGreaterThan(220);
	});
});

describe('summarizeActivity (multisport fixture vs the mockup plan)', () => {
	const { actual, info } = summarizeActivity(decodeFit(fixture('multisport-70.3.fit')), shape);

	it('legs, transitions, heart rate', () => {
		expect(actual.source).toBe('fit');
		expect(actual.legs).toEqual({ swimS: 1995, t1S: 281, bikeS: 9498, t2S: 164, runS: 6284 });
		expect(actual.hr.swim).toBe(145);
		expect(actual.hr.run).toBe(158);
		expect(info).toEqual({ legsFound: ['swim', 'bike', 'run'], hasPower: true, hasDistance: true });
	});

	it('one entry per planned bike section, durations add up to the bike leg', () => {
		expect(actual.bike.sections.map((s) => s.sectionIndex)).toEqual(
			plan.bike.sections.map((s) => s.sectionIndex)
		);
		const sum = actual.bike.sections.reduce((a, s) => a + s.durationS, 0);
		expect(Math.abs(sum - 9498)).toBeLessThanOrEqual(1);
		// Climbs ridden at 268 W (cap 255): mapped climbs average well above the cap.
		for (const s of plan.bike.sections.filter((x) => x.mode === 'cap')) {
			const a = actual.bike.sections.find((x) => x.sectionIndex === s.sectionIndex)!;
			expect(a.avgW!).toBeGreaterThan(s.capW!);
			expect(a.npW!).toBeGreaterThanOrEqual(a.avgW! - 1);
		}
		expect(actual.bike.avgW).toBeGreaterThan(205);
		expect(actual.bike.avgW).toBeLessThan(225);
	});

	it('run blocks and per-km paces show the fade', () => {
		expect(actual.run.blocks).toHaveLength(3);
		expect(actual.run.blocks[0].paceSPerKm).toBeCloseTo(292, 0);
		expect(actual.run.blocks[2].paceSPerKm).toBeGreaterThan(300);
		expect(actual.run.kmPaces).toHaveLength(21);
		expect(actual.run.kmPaces[0]).toBeCloseTo(292, 0);
		expect(actual.run.kmPaces[18]).toBeGreaterThan(310);
	});

	it('separate files give the same summary', () => {
		const merged = mergeActivities(
			['swim.fit', 'bike.fit', 'run.fit'].map((f) => decodeFit(fixture(f)))
		);
		expect(summarizeActivity(merged, shape).actual).toEqual(actual);
	});

	it('the payload is compact (no raw records)', () => {
		expect(JSON.stringify(actual).length).toBeLessThan(4000);
	});

	it('feeds the review and calibration', () => {
		const r = reviewRace(plan, actual);
		expect(r.climbsOverCap!).toBeGreaterThan(0.03);
		expect(r.headline).toMatch(/^Bike: rode climbs \d+% over cap, lost ~\d+ min on the run$/);
		expect(r.runFadeFromKm).toBeGreaterThanOrEqual(13);
		const c = calibrate(course, mockupSetup, mockupAthlete, plan, actual);
		const keys = c.suggestions.map((s) => s.key);
		expect(keys).toContain('swim');
		expect(keys).toContain('bike');
		// The run slowed after over-paced climbs: threshold kept.
		expect(keys).not.toContain('run');
		const bike = c.suggestions.find((s) => s.key === 'bike')!;
		expect(bike.to).toBeGreaterThan(1);
	});
});

describe('Encoder round trip (a file without power or distance)', () => {
	it('summary still has leg times, but no sections', () => {
		const enc = new Encoder();
		const t0 = Date.UTC(2027, 0, 1);
		enc.onMesg(
			Profile.MesgNum.FILE_ID,
			mesg({ type: 'activity', manufacturer: 'development', product: 1, timeCreated: new Date(t0) })
		);
		for (let s = 0; s <= 600; s += 5) {
			enc.onMesg(
				Profile.MesgNum.RECORD,
				mesg({ timestamp: new Date(t0 + s * 1000), heartRate: 150 })
			);
		}
		enc.onMesg(
			Profile.MesgNum.SESSION,
			mesg({
				timestamp: new Date(t0 + 600_000),
				startTime: new Date(t0),
				totalElapsedTime: 600,
				totalTimerTime: 600,
				sport: 'cycling'
			})
		);
		const { actual, info } = summarizeActivity(decodeFit(enc.close()), shape);
		expect(actual.legs.bikeS).toBe(600);
		expect(actual.bike.sections).toEqual([]);
		expect(actual.hr.bike).toBe(150);
		expect(info.hasPower).toBe(false);
		expect(info.hasDistance).toBe(false);
	});
});
