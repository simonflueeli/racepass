import { and, eq, gt, or } from 'drizzle-orm';
import type { Db } from './db/index';
import { entitlement } from './db/schema';

/**
 * Shared contract for paid access (M4). The full plan, fuel plan, exports, cheer link and review
 * of a race are available when the user has an active Race Pass for that race, or an active
 * Season Pass valid now. Entitlements are written only by the verified Stripe webhook.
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
