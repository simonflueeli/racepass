import { error, redirect } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import type { Db } from './db/index';
import { race } from './db/schema';
import { ensureRaceTimezone } from './race-timezone';

type WithUser = { locals: App.Locals };

/** For API routes: 401 when signed out. */
export function requireUser(event: WithUser): SessionUser {
	if (!event.locals.user) error(401, 'Sign in required');
	return event.locals.user;
}

/** For pages: redirect to the login page, coming back afterwards. */
export function requireUserOrLogin(event: WithUser & { url: URL }): SessionUser {
	if (!event.locals.user) {
		redirect(303, `/login?next=${encodeURIComponent(event.url.pathname + event.url.search)}`);
	}
	return event.locals.user;
}

/** The race if it exists AND belongs to the user; otherwise 404 (never 403, so ids do not leak). */
export async function getOwnedRace(db: Db, userId: string, raceId: string) {
	const row = await db
		.select()
		.from(race)
		.where(and(eq(race.id, raceId), eq(race.userId, userId)))
		.get();
	if (!row) error(404, 'Race not found');
	// Backfill the timezone of races created before it was derived.
	return ensureRaceTimezone(db, row);
}
