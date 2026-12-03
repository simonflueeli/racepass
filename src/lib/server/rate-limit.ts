/**
 * D1-backed fixed-window rate limiter, shared by every Worker isolate (an in-memory limiter is
 * per isolate and trivially bypassed). Used by the /login form action (per IP and per email) and,
 * through `betterAuthRateLimitStorage`, by Better Auth's own `/api/auth/*` limiter.
 */
import { lt, sql } from 'drizzle-orm';
import type { Db } from './db/index';
import { rateLimit } from './db/schema';

export interface RateLimitRule {
	max: number;
	windowS: number;
}

export interface RateLimitResult {
	allowed: boolean;
	/** Seconds until the current window ends (only when blocked). */
	retryAfterS: number | null;
}

/** Magic-link requests from the login form: per client IP and per normalised email. */
export const LOGIN_IP_RULE: RateLimitRule = { max: 10, windowS: 10 * 60 };
export const LOGIN_EMAIL_RULE: RateLimitRule = { max: 3, windowS: 10 * 60 };

/**
 * Records one hit against `key` in the current fixed window and says whether it is within `max`.
 * One atomic upsert (`count = count + 1 ... RETURNING count`), so concurrent requests cannot all
 * pass a stale read. The first hit of a new window also deletes expired rows of any key.
 */
export async function consumeRateLimit(
	db: Db,
	key: string,
	rule: RateLimitRule,
	now: number = Date.now()
): Promise<RateLimitResult> {
	const windowMs = rule.windowS * 1000;
	const windowStart = Math.floor(now / windowMs) * windowMs;
	const expiresAt = windowStart + windowMs;
	const [row] = await db
		.insert(rateLimit)
		.values({ key, windowStart, count: 1, expiresAt })
		.onConflictDoUpdate({
			target: [rateLimit.key, rateLimit.windowStart],
			set: { count: sql`${rateLimit.count} + 1` }
		})
		.returning({ count: rateLimit.count });
	const count = row?.count ?? 1;
	if (count === 1) await pruneRateLimits(db, now);
	if (count <= rule.max) return { allowed: true, retryAfterS: null };
	return { allowed: false, retryAfterS: Math.max(1, Math.ceil((expiresAt - now) / 1000)) };
}

/** Deletes windows that ended before `now`. Failures are ignored (it is housekeeping). */
export async function pruneRateLimits(db: Db, now: number = Date.now()): Promise<void> {
	try {
		await db.delete(rateLimit).where(lt(rateLimit.expiresAt, now));
	} catch {
		// Next time.
	}
}

/** Lowercase, trimmed. The rate-limit key for an address (never logged). */
export function normaliseEmail(email: string): string {
	return email.trim().toLowerCase();
}

/**
 * Login form limits: the IP bucket first (an exhausted IP does not also burn the email bucket),
 * then the email bucket. Without a client IP header only the email limit applies.
 */
export async function consumeLoginRateLimit(
	db: Db,
	who: { ip: string | null; email: string },
	now: number = Date.now()
): Promise<RateLimitResult> {
	if (who.ip) {
		const byIp = await consumeRateLimit(db, `login:ip:${who.ip}`, LOGIN_IP_RULE, now);
		if (!byIp.allowed) return byIp;
	}
	return consumeRateLimit(db, `login:email:${normaliseEmail(who.email)}`, LOGIN_EMAIL_RULE, now);
}

/**
 * Better Auth `rateLimit.customStorage` over the same table, so `/api/auth/*` limits hold across
 * isolates. Better Auth's keys already combine client IP and path.
 */
export function betterAuthRateLimitStorage(db: Db) {
	return {
		async consume(key: string, rule: { window: number; max: number }) {
			const r = await consumeRateLimit(db, `ba:${key}`, { max: rule.max, windowS: rule.window });
			return { allowed: r.allowed, retryAfter: r.retryAfterS };
		}
	};
}
