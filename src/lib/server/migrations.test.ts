/** Migration 0004: the single opt-in .FIT file of earlier reviews becomes slot 1 of `review_file`. */
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

const dir = new URL('../../../drizzle/', import.meta.url);
const migrations = readdirSync(dir)
	.filter((n) => n.endsWith('.sql'))
	.sort();

function apply(db: DatabaseSync, file: string) {
	for (const stmt of readFileSync(new URL(file, dir), 'utf8').split('--> statement-breakpoint')) {
		if (stmt.trim()) db.exec(stmt);
	}
}

describe('0004_m9_review_followups', () => {
	it('moves kept files to review_file (same R2 key) and drops the old columns', () => {
		const db = new DatabaseSync(':memory:');
		const before = migrations.filter((m) => m < '0004');
		for (const m of before) apply(db, m);
		db.exec(`INSERT INTO user (id, name, email) VALUES ('u1', 'U', 'u1@example.com')`);
		db.exec(`INSERT INTO course (id, user_id, sport, r2_gpx_key, r2_profile_key, distance_m, gain_m, loops, start_lat, start_lon, bbox, created_at)
			VALUES ('c1', 'u1', 'bike', 'g', 'p', 1, 1, 1, 0, 0, '[0,0,0,0]', 1)`);
		for (const r of ['r1', 'r2'])
			db.exec(`INSERT INTO race (id, user_id, name, distance_type, start_time, bike_course_id, goal_type, created_at, updated_at)
				VALUES ('${r}', 'u1', 'R', '70.3', '08:00', 'c1', 'finish_strong', 1, 1)`);
		db.exec(`INSERT INTO race_result (id, race_id, source, legs_json, file_name, r2_fit_key, fit_bytes, imported_at, updated_at)
			VALUES ('a', 'r1', 'fit', '{}', 'race.fit', 'users/u1/races/r1/activity.fit', 1234, 10, 20),
			       ('b', 'r2', 'manual', '{}', NULL, NULL, NULL, 10, NULL)`);

		apply(
			db,
			migrations.find((m) => m.startsWith('0004'))!
		);

		expect(db.prepare('SELECT * FROM review_file').all()).toEqual([
			{
				race_id: 'r1',
				slot: 1,
				r2_key: 'users/u1/races/r1/activity.fit',
				file_name: 'race.fit',
				sport: null,
				bytes: 1234,
				created_at: 20
			}
		]);
		const cols = db
			.prepare('PRAGMA table_info(race_result)')
			.all()
			.map((c) => (c as { name: string }).name);
		expect(cols).not.toContain('r2_fit_key');
		expect(cols).not.toContain('fit_bytes');
		const u = db.prepare('SELECT review_emails FROM user').get() as { review_emails: number };
		expect(u.review_emails).toBe(1);
	});
});
