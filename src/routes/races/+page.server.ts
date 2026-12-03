import { and, desc, eq, sql } from 'drizzle-orm';
import type { PageServerLoad } from './$types';
import { getDb, getFiles } from '#lib/server/db/index.ts';
import * as t from '#lib/server/db/schema.ts';
import { requireUserOrLogin } from '#lib/server/guards.ts';
import { profileKey, readCourse } from '#lib/server/races.ts';
import { daysUntil, sampleElevation } from '#lib/spark.ts';

export const load: PageServerLoad = async (event) => {
	const user = requireUserOrLogin(event);
	const db = getDb();

	// Latest plan version per race, newest race date first.
	const rows = await db
		.select({
			id: t.race.id,
			name: t.race.name,
			distanceType: t.race.distanceType,
			date: t.race.date,
			timezone: t.race.timezone,
			output: t.plan.outputJson,
			bikeCourseId: t.race.bikeCourseId
		})
		.from(t.race)
		.leftJoin(
			t.plan,
			and(
				eq(t.plan.raceId, t.race.id),
				eq(t.plan.version, sql`(select max(version) from plan where race_id = ${t.race.id})`)
			)
		)
		.where(eq(t.race.userId, user.id))
		.orderBy(desc(t.race.date));

	const races = rows.map((r) => ({
		id: r.id,
		name: r.name,
		distanceType: r.distanceType,
		date: r.date,
		days: daysUntil(r.date, new Date(), r.timezone),
		totalS: r.output ? (JSON.parse(r.output) as { totalS: number }).totalS : null,
		bikeCourseId: r.bikeCourseId
	}));

	const upcoming = races
		.filter((r) => r.days !== null && r.days >= 0)
		.sort((a, b) => (a.days ?? 0) - (b.days ?? 0));
	// Races without a date count as upcoming too, after dated ones.
	const undated = races.filter((r) => r.days === null);
	const next = upcoming[0] ?? undated[0] ?? null;
	const past = races.filter((r) => r.days !== null && r.days < 0);
	const later = [...upcoming.slice(1), ...undated.filter((r) => r !== next)];

	let elevation: number[] = [];
	if (next) {
		const c = await readCourse(getFiles(), profileKey(user.id, next.bikeCourseId));
		elevation = c ? sampleElevation(c.profile) : [];
	}

	return {
		user: { name: user.name, email: user.email },
		next,
		elevation,
		later,
		past
	};
};
