/** Lazy backfill of `race.timezone` from the bike course start. Offline lookup, no network. */
import { eq } from 'drizzle-orm';
import type { Db } from './db/index';
import * as t from './db/schema';
import { timezoneFor } from '#lib/timezone.ts';

type RaceRow = typeof t.race.$inferSelect;

/**
 * Returns the race with `timezone` filled in. When the stored value is null and the bike course
 * start is known, computes the zone and persists it (one tiny UPDATE, once per race).
 */
export async function ensureRaceTimezone<
	R extends Pick<RaceRow, 'id' | 'timezone' | 'bikeCourseId'>
>(db: Db, race: R): Promise<R> {
	if (race.timezone) return race;
	const c = await db
		.select({ lat: t.course.startLat, lon: t.course.startLon })
		.from(t.course)
		.where(eq(t.course.id, race.bikeCourseId))
		.get();
	const zone = c ? timezoneFor(c.lat, c.lon) : null;
	if (!zone) return race;
	await db.update(t.race).set({ timezone: zone }).where(eq(t.race.id, race.id));
	return { ...race, timezone: zone };
}
