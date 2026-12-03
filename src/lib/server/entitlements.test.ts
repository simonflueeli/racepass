import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { entitlement, race } from './db/schema';
import {
	activeSeasonPassUntil,
	hasActiveRacePass,
	hasRaceAccess,
	listPasses
} from './entitlements';
import { createTestDb, seedRace, seedUser } from './testing/db';

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

async function setup() {
	const db = createTestDb();
	await seedUser(db, 'u1');
	await seedUser(db, 'u2');
	await seedRace(db, 'u1', 'r1');
	await seedRace(db, 'u1', 'r2');
	return db;
}

function grant(
	db: Awaited<ReturnType<typeof setup>>,
	row: Partial<typeof entitlement.$inferInsert> & Pick<typeof entitlement.$inferInsert, 'kind'>
) {
	return db.insert(entitlement).values({
		id: crypto.randomUUID(),
		userId: 'u1',
		createdAt: NOW,
		...row
	});
}

describe('hasRaceAccess', () => {
	it('is false without entitlements', async () => {
		const db = await setup();
		expect(await hasRaceAccess(db, 'u1', 'r1', NOW)).toBe(false);
	});

	it('a Race Pass unlocks that race only, and only for its owner', async () => {
		const db = await setup();
		await grant(db, { kind: 'race_pass', raceId: 'r1' });
		expect(await hasRaceAccess(db, 'u1', 'r1', NOW)).toBe(true);
		expect(await hasRaceAccess(db, 'u1', 'r2', NOW)).toBe(false);
		expect(await hasRaceAccess(db, 'u2', 'r1', NOW)).toBe(false);
	});

	it('a valid Season Pass unlocks every race; an expired one does not', async () => {
		const db = await setup();
		await grant(db, { kind: 'season_pass', validUntil: NOW + DAY });
		expect(await hasRaceAccess(db, 'u1', 'r1', NOW)).toBe(true);
		expect(await hasRaceAccess(db, 'u1', 'r2', NOW)).toBe(true);
		expect(await hasRaceAccess(db, 'u1', 'r2', NOW + 2 * DAY)).toBe(false);
		expect(await activeSeasonPassUntil(db, 'u1', NOW)).toBe(NOW + DAY);
		expect(await activeSeasonPassUntil(db, 'u1', NOW + 2 * DAY)).toBeNull();
	});

	it('refunded entitlements give no access', async () => {
		const db = await setup();
		await grant(db, { kind: 'race_pass', raceId: 'r1', status: 'refunded' });
		await grant(db, { kind: 'season_pass', validUntil: NOW + DAY, status: 'refunded' });
		expect(await hasRaceAccess(db, 'u1', 'r1', NOW)).toBe(false);
		expect(await activeSeasonPassUntil(db, 'u1', NOW)).toBeNull();
	});
});

describe('Race Pass and race deletion', () => {
	it('hasActiveRacePass is true only for an active Race Pass tied to that race', async () => {
		const db = await setup();
		await grant(db, { kind: 'season_pass', validUntil: NOW + DAY });
		expect(await hasActiveRacePass(db, 'u1', 'r1')).toBe(false);
		await grant(db, { kind: 'race_pass', raceId: 'r1' });
		expect(await hasActiveRacePass(db, 'u1', 'r1')).toBe(true);
		expect(await hasActiveRacePass(db, 'u2', 'r1')).toBe(false);
		await db.update(entitlement).set({ status: 'disputed' });
		expect(await hasActiveRacePass(db, 'u1', 'r1')).toBe(false);
	});

	it('deleting the race keeps the pass (race set null), listed as a Race Pass without race', async () => {
		const db = await setup();
		await grant(db, { kind: 'race_pass', raceId: 'r1', createdAt: NOW });
		await grant(db, { kind: 'season_pass', validUntil: NOW + DAY, createdAt: NOW + 1 });
		await db.delete(race).where(eq(race.id, 'r1'));
		const passes = await listPasses(db, 'u1');
		expect(passes).toMatchObject([
			{ kind: 'season_pass', raceName: null },
			{ kind: 'race_pass', raceId: null, raceName: null, status: 'active' }
		]);
		expect(await listPasses(db, 'u2')).toEqual([]);
	});
});
