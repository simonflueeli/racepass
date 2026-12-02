/** Unit-test helper: an in-memory SQLite (node:sqlite) behind Drizzle, with the real migrations applied. */
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import * as schema from '../db/schema';
import type { Db } from '../db/index';

export function createTestDb(): Db {
	const sqlite = new DatabaseSync(':memory:');
	sqlite.exec('PRAGMA foreign_keys = ON');
	const dir = new URL('../../../../drizzle/', import.meta.url);
	for (const f of readdirSync(dir)
		.filter((n) => n.endsWith('.sql'))
		.sort()) {
		for (const stmt of readFileSync(new URL(f, dir), 'utf8').split('--> statement-breakpoint')) {
			if (stmt.trim()) sqlite.exec(stmt);
		}
	}
	return drizzle(
		// eslint-disable-next-line @typescript-eslint/require-await
		async (sql, params, method) => {
			const stmt = sqlite.prepare(sql);
			const args = params as (string | number | null)[];
			if (method === 'run') {
				stmt.run(...args);
				return { rows: [] };
			}
			const rows = stmt.all(...args).map((r) => Object.values(r));
			return { rows: method === 'get' ? rows[0] : rows };
		},
		{ schema }
	);
}

export function seedUser(db: Db, id: string, email = `${id}@example.com`) {
	return db.insert(schema.user).values({ id, name: id, email });
}

export async function seedRace(db: Db, userId: string, raceId: string) {
	const now = Date.now();
	const courseId = `c-${raceId}`;
	await db.insert(schema.course).values({
		id: courseId,
		userId,
		sport: 'bike',
		r2GpxKey: 'k.gpx',
		r2ProfileKey: 'k.json',
		distanceM: 1,
		gainM: 1,
		loops: 1,
		startLat: 0,
		startLon: 0,
		bbox: '[0,0,0,0]',
		createdAt: now
	});
	await db.insert(schema.race).values({
		id: raceId,
		userId,
		name: 'R',
		distanceType: '70.3',
		startTime: '08:00',
		bikeCourseId: courseId,
		goalType: 'finish_strong',
		createdAt: now,
		updatedAt: now
	});
}
