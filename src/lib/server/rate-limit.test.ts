import { describe, expect, it } from 'vitest';
import { rateLimit } from './db/schema';
import {
	LOGIN_EMAIL_RULE,
	LOGIN_IP_RULE,
	betterAuthRateLimitStorage,
	consumeLoginRateLimit,
	consumeRateLimit
} from './rate-limit';
import { createTestDb } from './testing/db';

const T0 = 1_800_000_000_000; // a multiple of 10 minutes
const rule = { max: 3, windowS: 60 };

describe('consumeRateLimit (fixed window, D1)', () => {
	it('allows max hits per window, then blocks with the seconds left', async () => {
		const db = createTestDb();
		for (let i = 0; i < 3; i++) {
			expect(await consumeRateLimit(db, 'k', rule, T0 + i)).toEqual({
				allowed: true,
				retryAfterS: null
			});
		}
		expect(await consumeRateLimit(db, 'k', rule, T0 + 20_000)).toEqual({
			allowed: false,
			retryAfterS: 40
		});
		// Other keys are independent.
		expect((await consumeRateLimit(db, 'other', rule, T0)).allowed).toBe(true);
	});

	it('starts over in the next window', async () => {
		const db = createTestDb();
		for (let i = 0; i < 4; i++) await consumeRateLimit(db, 'k', rule, T0);
		expect((await consumeRateLimit(db, 'k', rule, T0 + 59_999)).allowed).toBe(false);
		expect((await consumeRateLimit(db, 'k', rule, T0 + 60_000)).allowed).toBe(true);
	});

	it('counts concurrent hits atomically', async () => {
		const db = createTestDb();
		const results = await Promise.all(
			Array.from({ length: 10 }, () => consumeRateLimit(db, 'k', rule, T0))
		);
		expect(results.filter((r) => r.allowed)).toHaveLength(3);
		const rows = await db.select().from(rateLimit).all();
		expect(rows).toEqual([{ key: 'k', windowStart: T0, count: 10, expiresAt: T0 + 60_000 }]);
	});

	it('deletes stale windows when a new window starts', async () => {
		const db = createTestDb();
		await consumeRateLimit(db, 'old', rule, T0);
		await consumeRateLimit(db, 'k', rule, T0 + 5 * 60_000);
		const keys = (await db.select().from(rateLimit).all()).map((r) => r.key);
		expect(keys).toEqual(['k']);
	});
});

describe('consumeLoginRateLimit', () => {
	it(`limits one email to ${LOGIN_EMAIL_RULE.max} per 10 min, case-insensitively, across IPs`, async () => {
		const db = createTestDb();
		const hit = (ip: string, email: string) => consumeLoginRateLimit(db, { ip, email }, T0);
		expect((await hit('1.1.1.1', 'a@example.com')).allowed).toBe(true);
		expect((await hit('2.2.2.2', 'A@Example.com ')).allowed).toBe(true);
		expect((await hit('3.3.3.3', 'a@example.com')).allowed).toBe(true);
		const blocked = await hit('4.4.4.4', 'a@example.com');
		expect(blocked.allowed).toBe(false);
		expect(blocked.retryAfterS).toBe(600);
		expect((await hit('4.4.4.4', 'b@example.com')).allowed).toBe(true);
	});

	it(`limits one IP to ${LOGIN_IP_RULE.max} per 10 min across emails`, async () => {
		const db = createTestDb();
		for (let i = 0; i < LOGIN_IP_RULE.max; i++) {
			expect(
				(await consumeLoginRateLimit(db, { ip: '9.9.9.9', email: `u${i}@example.com` }, T0)).allowed
			).toBe(true);
		}
		expect(
			(await consumeLoginRateLimit(db, { ip: '9.9.9.9', email: 'fresh@example.com' }, T0)).allowed
		).toBe(false);
		// The blocked IP did not use up the email's own budget.
		const rows = await db.select().from(rateLimit).all();
		expect(rows.find((r) => r.key === 'login:email:fresh@example.com')).toBeUndefined();
		// Without an IP header only the email limit applies.
		expect(
			(await consumeLoginRateLimit(db, { ip: null, email: 'fresh@example.com' }, T0)).allowed
		).toBe(true);
	});
});

describe('betterAuthRateLimitStorage', () => {
	it('implements Better Auth consume() over the shared table', async () => {
		const db = createTestDb();
		const storage = betterAuthRateLimitStorage(db);
		const r = { window: 60, max: 2 };
		expect(await storage.consume('1.2.3.4|/sign-in/magic-link', r)).toEqual({
			allowed: true,
			retryAfter: null
		});
		await storage.consume('1.2.3.4|/sign-in/magic-link', r);
		const blocked = await storage.consume('1.2.3.4|/sign-in/magic-link', r);
		expect(blocked.allowed).toBe(false);
		expect(blocked.retryAfter).toBeGreaterThan(0);
		const keys = (await db.select().from(rateLimit).all()).map((x) => x.key);
		expect(keys).toEqual(['ba:1.2.3.4|/sign-in/magic-link']);
	});
});
