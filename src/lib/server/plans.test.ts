import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { desc, eq } from 'drizzle-orm';
import { analyzeCourse, parseGpx, standardDistances } from '#lib/engine/index.ts';
import type { Course } from '#lib/engine-client.ts';
import * as t from './db/schema';
import { createTestDb, seedRace, seedUser } from './testing/db';
import { getFullPlan } from './plans';
import { profileKey } from './races';

vi.mock('#lib/engine-client.ts', async (orig) => {
	const real = await orig<typeof import('#lib/engine-client.ts')>();
	return { ...real, buildPlan: vi.fn(real.buildPlan) };
});
const engine = await import('#lib/engine-client.ts');
const buildPlan = vi.mocked(engine.buildPlan);

const course: Course = analyzeCourse(
	parseGpx(readFileSync('tests/fixtures/bike-70.3-2loops.gpx', 'utf8'))
);

/** Minimal R2 stand-in: only the get() that readCourse uses. */
function fakeFiles(objects: Record<string, unknown>): R2Bucket {
	return {
		get: (key: string) =>
			Promise.resolve(key in objects ? { json: () => Promise.resolve(objects[key]) } : null)
	} as unknown as R2Bucket;
}

const athlete = {
	swimPaceSPer100m: 110,
	ftpW: 280,
	position: 'tt' as const,
	runThresholdSPerKm: 265,
	weightKg: 74,
	sweatLPerH: 0.9,
	salty: false
};
const setup = {
	distanceType: '70.3' as const,
	...standardDistances('70.3')!,
	startTime: '07:00',
	goal: { type: 'finish_strong' as const }
};

async function setupRace() {
	const db = createTestDb();
	await seedUser(db, 'u1');
	await seedUser(db, 'u2');
	await seedRace(db, 'u1', 'r1');
	await db.insert(t.plan).values({
		id: 'p1',
		raceId: 'r1',
		version: 1,
		engineVersion: '1.0.1',
		inputsJson: JSON.stringify({ setup, athlete }),
		outputJson: JSON.stringify({
			engineVersion: '1.0.1',
			totalS: 18000,
			rangeS: [17500, 18500],
			swimS: 2000,
			t1S: 240,
			bikeS: 9700,
			t2S: 150,
			runS: 6000
		}),
		createdAt: 1
	});
	const files = fakeFiles({ [profileKey('u1', 'c-r1')]: course });
	return { db, files };
}

const grant = (db: Awaited<ReturnType<typeof setupRace>>['db']) =>
	db.insert(t.entitlement).values({
		id: 'e1',
		userId: 'u1',
		kind: 'race_pass',
		raceId: 'r1',
		status: 'active',
		createdAt: 1
	});

const versions = async (db: Awaited<ReturnType<typeof setupRace>>['db']) =>
	db.select().from(t.plan).where(eq(t.plan.raceId, 'r1')).orderBy(desc(t.plan.version));

beforeEach(() => {
	buildPlan.mockClear();
});

describe('getFullPlan', () => {
	it('is locked without access and never computes the plan', async () => {
		const { db, files } = await setupRace();
		const res = await getFullPlan(db, files, 'u1', 'r1');
		expect(res.locked).toBe(true);
		expect(buildPlan).not.toHaveBeenCalled();
		expect(JSON.stringify(res)).not.toContain('"bike"');
		expect((await versions(db)).length).toBe(1);
	});

	it('does not leak a stored full plan after access is lost', async () => {
		const { db, files } = await setupRace();
		await grant(db);
		await getFullPlan(db, files, 'u1', 'r1');
		await db.update(t.entitlement).set({ status: 'refunded' });
		buildPlan.mockClear();
		const res = await getFullPlan(db, files, 'u1', 'r1');
		expect(res.locked).toBe(true);
		expect(JSON.stringify(res)).not.toContain('sections');
		expect(buildPlan).not.toHaveBeenCalled();
	});

	it('computes and caches the full plan with access', async () => {
		const { db, files } = await setupRace();
		await grant(db);
		const first = await getFullPlan(db, files, 'u1', 'r1');
		if (first.locked) throw new Error('expected full plan');
		expect(buildPlan).toHaveBeenCalledTimes(1);
		expect(first.planVersion).toBe(2);
		expect(first.plan.bike.sections.length).toBeGreaterThan(0);
		expect(first.plan.bike.avgW).toBeGreaterThan(190);

		const second = await getFullPlan(db, files, 'u1', 'r1');
		if (second.locked) throw new Error('expected full plan');
		expect(buildPlan).toHaveBeenCalledTimes(1);
		expect(second.planVersion).toBe(2);
		expect(second.plan.totalS).toBe(first.plan.totalS);
		expect((await versions(db)).length).toBe(2);
	});

	it('inserts a new version when the engine version changed', async () => {
		const { db, files } = await setupRace();
		await grant(db);
		await getFullPlan(db, files, 'u1', 'r1');
		await db.update(t.plan).set({ engineVersion: '0.9.0' }).where(eq(t.plan.version, 2));
		const res = await getFullPlan(db, files, 'u1', 'r1');
		if (res.locked) throw new Error('expected full plan');
		expect(buildPlan).toHaveBeenCalledTimes(2);
		expect(res.planVersion).toBe(3);
		const rows = await versions(db);
		expect(rows.map((r) => r.version)).toEqual([3, 2, 1]);
		expect(rows[0].engineVersion).toBe(res.plan.engineVersion);
	});

	it('answers 404 for another user, even with a pass on their own account', async () => {
		const { db, files } = await setupRace();
		await grant(db);
		await expect(getFullPlan(db, files, 'u2', 'r1')).rejects.toMatchObject({ status: 404 });
		await expect(getFullPlan(db, files, 'u1', 'nope')).rejects.toMatchObject({ status: 404 });
		expect(buildPlan).not.toHaveBeenCalled();
	});
});
