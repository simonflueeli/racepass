/** Post-race nudge email: due day (race timezone), access, opt-out, once per race, budget. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Db } from './db/index.ts';
import * as t from './db/schema.ts';
import type { EmailMessage } from './email.ts';
import {
	addDays,
	NUDGE_RACE_COST,
	nudgeDue,
	nudgeEmailContent,
	runReviewNudgeJob
} from './review-nudge.ts';
import { createTestDb, seedRace, seedUser } from './testing/db.ts';
import { verifyUnsubscribeToken } from './unsubscribe.ts';

const SECRET = 'test-secret';
/** Monday 15 June 2026, 12:00 UTC (14:00 in Zurich): the day after a race on the 14th. */
const NOW = Date.parse('2026-06-15T12:00:00Z');

let db: Db;
let sent: { msg: EmailMessage; url: string }[];

async function race(
	id: string,
	o: { userId?: string; date?: string | null; tz?: string; pass?: 'race' | 'season' | null } = {}
) {
	const userId = o.userId ?? 'u1';
	await seedRace(db, userId, id);
	await db
		.update(t.race)
		.set({
			name: `Race ${id}`,
			date: o.date === undefined ? '2026-06-14' : o.date,
			timezone: o.tz ?? 'Europe/Zurich'
		})
		.where(eq(t.race.id, id));
	const pass = o.pass === undefined ? 'race' : o.pass;
	if (pass)
		await db.insert(t.entitlement).values({
			id: `e-${id}`,
			userId,
			kind: pass === 'race' ? 'race_pass' : 'season_pass',
			raceId: pass === 'race' ? id : null,
			validUntil: pass === 'season' ? NOW + 1e10 : null,
			status: 'active',
			createdAt: 1
		});
}

const run = (o: Partial<Parameters<typeof runReviewNudgeJob>[0]> = {}) =>
	runReviewNudgeJob({
		db,
		origin: 'https://pacecard.app',
		secret: SECRET,
		send: (msg, url) => {
			sent.push({ msg, url });
			return Promise.resolve();
		},
		now: NOW,
		...o
	});

beforeEach(async () => {
	db = createTestDb();
	sent = [];
	vi.spyOn(console, 'log').mockImplementation(() => {});
	await seedUser(db, 'u1');
	await seedUser(db, 'u2');
});

describe('nudgeDue / addDays', () => {
	it('is the day after race day in the race timezone', () => {
		expect(addDays('2026-06-30', 1)).toBe('2026-07-01');
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		const r = { date: '2026-06-14', timezone: 'Europe/Zurich' };
		// 23:30 UTC on the 14th is already the 15th in Zurich.
		expect(nudgeDue(r, Date.parse('2026-06-14T21:59:00Z'))).toBe(false);
		expect(nudgeDue(r, Date.parse('2026-06-14T22:01:00Z'))).toBe(true);
		expect(nudgeDue(r, Date.parse('2026-06-15T21:59:00Z'))).toBe(true);
		expect(nudgeDue(r, Date.parse('2026-06-15T22:01:00Z'))).toBe(false);
		expect(nudgeDue({ date: null, timezone: null }, NOW)).toBe(false);
	});
});

describe('runReviewNudgeJob', () => {
	it('emails paid users without a review once, with the review link and a review unsubscribe', async () => {
		await race('r1');
		const first = await run();
		expect(first.sent).toBe(1);
		expect(sent).toHaveLength(1);
		const { msg, url } = sent[0];
		expect(url).toBe('https://pacecard.app/races/r1/review');
		expect(msg.to).toBe('u1@example.com');
		expect(msg.subject).toBe('How did Race r1 go?');
		expect(msg.text).toContain('Upload your race file: https://pacecard.app/races/r1/review');
		const unsub = new URL(/Stop race review emails: (\S+)/.exec(msg.text)![1]);
		expect(unsub.searchParams.get('k')).toBe('review');
		const tok = unsub.searchParams.get('t')!;
		expect(await verifyUnsubscribeToken(SECRET, 'u1', tok, 'review')).toBe(true);
		// A review token never unsubscribes from weather emails.
		expect(await verifyUnsubscribeToken(SECRET, 'u1', tok, 'weather')).toBe(false);
		expect(msg.headers?.['List-Unsubscribe']).toBe(`<${unsub.toString()}>`);

		// Later runs the same day (and the next days) do not send again.
		expect((await run({ now: NOW + 6 * 3600 * 1000 })).sent).toBe(0);
		expect(sent).toHaveLength(1);
		expect(await db.select().from(t.reviewEmail)).toHaveLength(1);
	});

	it('skips: race day itself, two days after, free users, reviewed races, opted-out users', async () => {
		await race('today', { date: '2026-06-15' });
		await race('old', { date: '2026-06-13' });
		await race('free', { pass: null });
		await race('season', { userId: 'u2', pass: 'season' });
		await race('reviewed');
		await db.insert(t.raceResult).values({
			id: 'res',
			raceId: 'reviewed',
			source: 'manual',
			legsJson: '{}',
			importedAt: 1
		});
		const r = await run();
		expect(sent.map((s) => s.url)).toEqual(['https://pacecard.app/races/season/review']);
		expect(r).toMatchObject({ sent: 1, noAccess: 1, notDue: 2 });

		await race('later', { userId: 'u2', pass: 'season' });
		await db.update(t.user).set({ reviewEmails: false }).where(eq(t.user.id, 'u2'));
		expect((await run()).sent).toBe(0);
	});

	it('uses the race timezone: a race in Auckland is due earlier than one in Los Angeles', async () => {
		await race('nz', { tz: 'Pacific/Auckland' });
		await race('la', { tz: 'America/Los_Angeles' });
		// 2026-06-14 13:00 UTC: already the 15th in Auckland, still the 14th in Los Angeles.
		await run({ now: Date.parse('2026-06-14T13:00:00Z') });
		expect(sent.map((s) => s.url)).toEqual(['https://pacecard.app/races/nz/review']);
	});

	it('a failed send frees the claim so the next run retries', async () => {
		await race('r1');
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		const r = await run({ send: () => Promise.reject(new Error('down for u1@example.com')) });
		expect(r.failed).toBe(1);
		expect(await db.select().from(t.reviewEmail)).toHaveLength(0);
		expect(errors.mock.calls.join('\n')).toContain('review_nudge_failed');
		expect(errors.mock.calls.join('\n')).not.toContain('u1@example.com');
		expect((await run()).sent).toBe(1);
	});

	it('stays within the budget the weather job left; nothing without an origin', async () => {
		await race('a');
		await race('b');
		const r = await run({ subrequestBudget: 2 + NUDGE_RACE_COST });
		expect(r).toMatchObject({ sent: 1, budgetStop: true, skippedRaces: 1 });
		expect((await run({ subrequestBudget: 3 })).budgetStop).toBe(true);
		expect((await run({ emailsEnabled: false })).sent).toBe(0);
		expect((await run()).sent).toBe(1);
	});

	it('raceIds limits the run (dev endpoint)', async () => {
		await race('a');
		await race('b');
		await run({ raceIds: ['b'] });
		expect(sent.map((s) => s.url)).toEqual(['https://pacecard.app/races/b/review']);
		expect((await run({ raceIds: [] })).candidates).toBe(0);
	});

	it('email content escapes the race name in HTML', () => {
		const m = nudgeEmailContent({
			to: 'a@example.com',
			raceName: '<b>Ironman</b> & co',
			reviewUrl: 'https://x/r',
			unsubscribeUrl: 'https://x/u'
		});
		expect(m.html).toContain('&lt;b&gt;Ironman&lt;/b&gt; &amp; co');
		expect(m.html).not.toContain('<b>Ironman');
	});
});
