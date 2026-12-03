import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import * as t from './db/schema';
import { getOwnedRace } from './guards';
import { ensureRaceTimezone } from './race-timezone';
import { createTestDb, seedRace, seedUser } from './testing/db';

async function world(lat: number, lon: number) {
	const db = createTestDb();
	await seedUser(db, 'u1');
	await seedRace(db, 'u1', 'r1');
	await db.update(t.course).set({ startLat: lat, startLon: lon });
	return db;
}

describe('ensureRaceTimezone', () => {
	it('fills a null timezone from the course start and persists it', async () => {
		const db = await world(49.2, 11.09); // Roth
		const race = await getOwnedRace(db, 'u1', 'r1');
		expect(race.timezone).toBe('Europe/Berlin');
		const row = await db.select().from(t.race).where(eq(t.race.id, 'r1')).get();
		expect(row?.timezone).toBe('Europe/Berlin');
	});
	it('keeps an existing timezone untouched', async () => {
		const db = await world(19.64, -155.99);
		await db.update(t.race).set({ timezone: 'Europe/Zurich' });
		const race = await getOwnedRace(db, 'u1', 'r1');
		expect(race.timezone).toBe('Europe/Zurich');
		expect((await ensureRaceTimezone(db, race)).timezone).toBe('Europe/Zurich');
	});
	it('derives Kona as Pacific/Honolulu', async () => {
		const db = await world(19.64, -155.99);
		expect((await getOwnedRace(db, 'u1', 'r1')).timezone).toBe('Pacific/Honolulu');
	});
});
