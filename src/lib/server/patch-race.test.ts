import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { desc, eq } from 'drizzle-orm';
import { analyzeCourse, parseGpx, standardDistances } from '#lib/engine/index.ts';
import type { AidStation, Course } from '#lib/engine-client.ts';
import * as t from './db/schema';
import type { D1Db } from './db/index';
import { createTestDb, seedRace, seedUser } from './testing/db';
import { getFullPlan } from './plans';
import { aidStationsFor, patchRace, profileKey, runAidStationsFor } from './races';

const bike: Course = analyzeCourse(
	parseGpx(readFileSync('tests/fixtures/bike-70.3-2loops.gpx', 'utf8'))
);
const run: Course = analyzeCourse(parseGpx(readFileSync('tests/fixtures/small-loop.gpx', 'utf8')));
const aid = (atM: number, label = 'Aid'): AidStation => ({ atM, label, source: 'user' });

/** In-memory R2 with get/put of JSON bodies. */
function memoryFiles(objects: Record<string, string>) {
	return {
		objects,
		get: (key: string) =>
			Promise.resolve(
				key in objects ? { json: () => Promise.resolve(JSON.parse(objects[key])) } : null
			),
		put: (key: string, body: string) => {
			objects[key] = body;
			return Promise.resolve();
		}
	};
}

async function setup() {
	const db = createTestDb();
	await seedUser(db, 'u1');
	await seedRace(db, 'u1', 'r1');
	// Race with a run course too.
	await db.insert(t.course).values({
		id: 'run1',
		userId: 'u1',
		sport: 'run',
		r2GpxKey: 'r.gpx',
		r2ProfileKey: 'r.json',
		distanceM: run.distanceM,
		gainM: 1,
		loops: 1,
		startLat: 0,
		startLon: 0,
		bbox: '[0,0,0,0]',
		createdAt: 1
	});
	await db.update(t.race).set({ runCourseId: 'run1' }).where(eq(t.race.id, 'r1'));
	const raceSetup = {
		distanceType: '70.3' as const,
		...standardDistances('70.3')!,
		startTime: '08:00',
		goal: { type: 'finish_strong' as const }
	};
	const athlete = {
		swimPaceSPer100m: 110,
		ftpW: 280,
		position: 'tt' as const,
		runThresholdSPerKm: 265,
		weightKg: 74,
		sweatLPerH: 0.9,
		salty: false
	};
	await db.insert(t.plan).values({
		id: 'p1',
		raceId: 'r1',
		version: 1,
		engineVersion: '1.0.2',
		inputsJson: JSON.stringify({ setup: raceSetup, athlete }),
		outputJson: JSON.stringify({ engineVersion: '1.0.2', totalS: 18000 }),
		createdAt: 1
	});
	await db.insert(t.entitlement).values({
		id: 'e1',
		userId: 'u1',
		kind: 'race_pass',
		raceId: 'r1',
		status: 'active',
		createdAt: 1
	});
	const mem = memoryFiles({
		[profileKey('u1', 'c-r1')]: JSON.stringify(bike),
		[profileKey('u1', 'run1')]: JSON.stringify(run)
	});
	// The test db has no D1 batch: awaiting each statement in order is equivalent here.
	const d1 = Object.assign(db, {
		batch: async (ops: PromiseLike<unknown>[]) => {
			for (const op of ops) await op;
		}
	}) as unknown as D1Db;
	const race = async () => (await db.select().from(t.race).where(eq(t.race.id, 'r1')))[0];
	return { db, d1, files: mem as unknown as R2Bucket, mem, race };
}

describe('patchRace aid stations', () => {
	it('stores bike stations and invalidates the cached full plan', async () => {
		const { db, d1, files, race } = await setup();
		const before = await getFullPlan(db, files, 'u1', 'r1');
		if (before.locked) throw new Error('expected full plan');
		expect(before.planVersion).toBe(2);

		await patchRace(d1, files, 'u1', await race(), {
			aidStations: [aid(10_000, 'Early'), aid(33_000, 'My station')]
		});
		expect((await aidStationsFor(db, 'c-r1')).map((s) => s.atM)).toEqual([10_000, 33_000]);
		const rows = await db
			.select()
			.from(t.plan)
			.where(eq(t.plan.raceId, 'r1'))
			.orderBy(desc(t.plan.version));
		// v3 is a free prediction (no full plan), so the cached v2 is not served again.
		expect(rows[0].version).toBe(3);
		expect(rows[0].outputJson).not.toContain('"fuel"');

		const after = await getFullPlan(db, files, 'u1', 'r1');
		if (after.locked) throw new Error('expected full plan');
		expect(after.planVersion).toBe(4);
		expect(after.course.aidStations.map((s) => s.atM)).toEqual([10_000, 33_000]);
		const fuelAid = after.plan.fuel.items.filter((i) => i.leg === 'bike' && i.aidStation);
		expect(fuelAid.length).toBeGreaterThan(0);
	});

	it('removing every station works', async () => {
		const { db, d1, files, race } = await setup();
		await patchRace(d1, files, 'u1', await race(), { aidStations: [aid(5000)] });
		await patchRace(d1, files, 'u1', await race(), { aidStations: [] });
		expect(await aidStationsFor(db, 'c-r1')).toEqual([]);
	});

	it('rejects stations beyond the course, unsorted lists and writes nothing', async () => {
		const { db, d1, files, race } = await setup();
		await expect(
			patchRace(d1, files, 'u1', await race(), { aidStations: [aid(bike.distanceM + 10)] })
		).rejects.toMatchObject({ status: 400 });
		await expect(
			patchRace(d1, files, 'u1', await race(), { aidStations: [aid(5000), aid(1000)] })
		).rejects.toMatchObject({ status: 400 });
		expect(await aidStationsFor(db, 'c-r1')).toEqual([]);
		expect((await db.select().from(t.plan)).length).toBe(1);
	});

	it('stores run stations in the run course profile and recomputes', async () => {
		const { db, d1, files, mem, race } = await setup();
		await patchRace(d1, files, 'u1', await race(), { runAidStations: [aid(1500, 'Run aid')] });
		const stored = JSON.parse(mem.objects[profileKey('u1', 'run1')]) as Course;
		expect(stored.aidStations).toEqual([aid(1500, 'Run aid')]);
		expect(await runAidStationsFor(files, 'u1', await race())).toEqual([aid(1500, 'Run aid')]);
		expect((await db.select().from(t.plan)).length).toBe(2);
		await expect(
			patchRace(d1, files, 'u1', await race(), { runAidStations: [aid(run.distanceM + 1)] })
		).rejects.toMatchObject({ status: 400 });
		expect((JSON.parse(mem.objects[profileKey('u1', 'run1')]) as Course).aidStations).toHaveLength(
			1
		);
	});

	it('rejects run stations on a race without a run course', async () => {
		const { db, d1, files, race } = await setup();
		await db.update(t.race).set({ runCourseId: null }).where(eq(t.race.id, 'r1'));
		await expect(
			patchRace(d1, files, 'u1', await race(), { runAidStations: [aid(100)] })
		).rejects.toMatchObject({ status: 400 });
	});
});
