import { and, desc, eq, gt, max, or } from 'drizzle-orm';
import type { Db } from './db/index';
import { entitlement, race } from './db/schema';

/**
 * Shared contract for paid access (M4). The full plan, fuel plan, exports, cheer link and review
 * of a race are available when the user has an active Race Pass for that race, or an active
 * Season Pass valid now. Entitlements are written only by `fulfillCheckoutSession` (payments.ts)
 * after Stripe confirmed payment (signed webhook or server-side session retrieval), or by the dev
 * test checkout when the dev gate is open and no Stripe key exists.
 */
export async function hasRaceAccess(
	db: Db,
	userId: string,
	raceId: string,
	now: number = Date.now()
): Promise<boolean> {
	const row = await db
		.select({ id: entitlement.id })
		.from(entitlement)
		.where(
			and(
				eq(entitlement.userId, userId),
				eq(entitlement.status, 'active'),
				or(
					and(eq(entitlement.kind, 'race_pass'), eq(entitlement.raceId, raceId)),
					and(eq(entitlement.kind, 'season_pass'), gt(entitlement.validUntil, now))
				)
			)
		)
		.get();
	return row !== undefined;
}

/** End (ms) of the user's active Season Pass valid after `now`, or null when there is none. */
export async function activeSeasonPassUntil(
	db: Db,
	userId: string,
	now: number = Date.now()
): Promise<number | null> {
	const row = await db
		.select({ until: max(entitlement.validUntil) })
		.from(entitlement)
		.where(
			and(
				eq(entitlement.userId, userId),
				eq(entitlement.status, 'active'),
				eq(entitlement.kind, 'season_pass'),
				gt(entitlement.validUntil, now)
			)
		)
		.get();
	return row?.until ?? null;
}

/** True when an active Race Pass is tied to this race (deleting the race would lose it). */
export async function hasActiveRacePass(db: Db, userId: string, raceId: string): Promise<boolean> {
	const row = await db
		.select({ id: entitlement.id })
		.from(entitlement)
		.where(
			and(
				eq(entitlement.userId, userId),
				eq(entitlement.status, 'active'),
				eq(entitlement.kind, 'race_pass'),
				eq(entitlement.raceId, raceId)
			)
		)
		.get();
	return row !== undefined;
}

export interface PassSummary {
	kind: 'race_pass' | 'season_pass';
	status: (typeof entitlement.$inferSelect)['status'];
	/** Race name for a Race Pass; null when the race was deleted (or the pass never had one). */
	raceName: string | null;
	raceId: string | null;
	validUntil: number | null;
	createdAt: number;
	/** Amount paid in the smallest unit and its currency; null for dev checkouts of old rows. */
	amountTotal: number | null;
	currency: string | null;
}

/** Every pass the user bought, newest first (for /account). */
export async function listPasses(db: Db, userId: string): Promise<PassSummary[]> {
	return db
		.select({
			kind: entitlement.kind,
			status: entitlement.status,
			raceName: race.name,
			raceId: entitlement.raceId,
			validUntil: entitlement.validUntil,
			createdAt: entitlement.createdAt,
			amountTotal: entitlement.amountTotal,
			currency: entitlement.currency
		})
		.from(entitlement)
		.leftJoin(race, eq(race.id, entitlement.raceId))
		.where(eq(entitlement.userId, userId))
		.orderBy(desc(entitlement.createdAt));
}
