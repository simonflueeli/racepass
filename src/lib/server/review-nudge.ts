/**
 * Post-race nudge (M7 follow-up): the day after race day (race timezone), one "How did it go?"
 * email per race to users with access to the full plan (Race Pass for the race or a Season Pass)
 * who have not added a review yet and did not turn these emails off (`user.review_emails`).
 * Runs from the 6-hourly cron after the weather job, within what is left of the subrequest budget;
 * the dev endpoint runs it for one race. Claimed in `review_email` (one row per race, ever) before
 * sending; the claim is released when the send fails so the next run retries.
 */
import { and, asc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import type { Db } from './db/index.ts';
import * as t from './db/schema.ts';
import type { EmailMessage } from './email.ts';
import { ensureRaceTimezone } from './race-timezone.ts';
import { unsubscribeUrl } from './unsubscribe.ts';
import { paidAccess } from './weather/job.ts';
import { logEvent } from '#lib/error-log.ts';
import { todayIn } from '#lib/zone-date.ts';
import { m, storedLocale, withLocale, type Locale } from '#lib/i18n/index.ts';

const DAY_MS = 24 * 3600 * 1000;
/** Candidate rows read per run (races of the last few days without a review or nudge). */
const MAX_CANDIDATES = 500;
/** Rough subrequests of one nudged race: timezone backfill, claim, send, maybe a release. */
export const NUDGE_RACE_COST = 5;
/** Queries before the loop (candidates, entitlements). */
const BASE_COST = 2;

export interface NudgeDeps {
	db: Db;
	/** Public site origin for the review link. */
	origin: string;
	/** Signs unsubscribe links (BETTER_AUTH_SECRET). */
	secret: string;
	send: (msg: EmailMessage, reviewUrl: string) => Promise<void>;
	now?: number;
	/** Only these races (dev endpoint). */
	raceIds?: string[];
	/** Estimated subrequests the job may use (the cron passes what the weather job left). */
	subrequestBudget?: number;
	/** False when the public origin is unknown: nothing is sent (and nothing claimed). */
	emailsEnabled?: boolean;
}

export interface NudgeResult {
	candidates: number;
	sent: number;
	failed: number;
	/** Candidates whose day after race day is not today in the race timezone. */
	notDue: number;
	/** Candidates without a Race Pass / Season Pass. */
	noAccess: number;
	/** Due races left for the next run because of the budget. */
	skippedRaces: number;
	budgetStop: boolean;
	subrequestsUsed: number;
}

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** "YYYY-MM-DD" + n days. */
export function addDays(isoDate: string, n: number): string {
	const [y, m, d] = isoDate.split('-').map(Number);
	return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** True on the day after race day in the race timezone. */
export function nudgeDue(
	r: { date: string | null; timezone: string | null },
	now: number
): boolean {
	return Boolean(r.date) && addDays(r.date as string, 1) === todayIn(r.timezone, new Date(now));
}

const esc = (s: string) =>
	s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function nudgeEmailContent(i: {
	to: string;
	raceName: string;
	reviewUrl: string;
	unsubscribeUrl: string;
	/** Recipient's language; English when omitted. */
	locale?: Locale;
}): EmailMessage {
	return withLocale(i.locale ?? 'en', () => nudgeContent(i));
}

function nudgeContent(i: {
	to: string;
	raceName: string;
	reviewUrl: string;
	unsubscribeUrl: string;
}): EmailMessage {
	const subject = m.nudge_subject({ race: i.raceName });
	const intro = m.nudge_intro({ race: i.raceName });
	const privacy = m.nudge_privacy();
	const text = [
		m.email_hi(),
		'',
		intro,
		'',
		`${m.nudge_upload()}: ${i.reviewUrl}`,
		'',
		privacy,
		`${m.nudge_stop()}: ${i.unsubscribeUrl}`,
		'',
		'Pacecard'
	].join('\n');
	const html = [
		`<p>${esc(m.email_hi())}</p>`,
		`<p>${esc(intro)}</p>`,
		`<p><a href="${esc(i.reviewUrl)}" style="display:inline-block;background:#FF5A1F;color:#0E1116;font-weight:700;padding:14px 22px;border-radius:12px;text-decoration:none">${esc(m.nudge_upload())}</a></p>`,
		`<p style="color:#5C6170">${esc(privacy)}</p>`,
		`<p style="color:#5C6170"><a href="${esc(i.unsubscribeUrl)}" style="color:#5C6170">${esc(m.nudge_stop())}</a></p>`
	].join('');
	return {
		to: i.to,
		subject,
		text,
		html,
		headers: { 'List-Unsubscribe': `<${i.unsubscribeUrl}>` }
	};
}

export async function runReviewNudgeJob(deps: NudgeDeps): Promise<NudgeResult> {
	const { db } = deps;
	const now = deps.now ?? Date.now();
	const budget = deps.subrequestBudget ?? Infinity;
	const result: NudgeResult = {
		candidates: 0,
		sent: 0,
		failed: 0,
		notDue: 0,
		noAccess: 0,
		skippedRaces: 0,
		budgetStop: false,
		subrequestsUsed: 0
	};
	if (deps.emailsEnabled === false || (deps.raceIds && !deps.raceIds.length)) return result;
	if (budget < BASE_COST + NUDGE_RACE_COST) {
		result.budgetStop = true;
		return result;
	}

	// Race dates are local: [today − 2, today] in UTC covers "yesterday" in every zone.
	const filters = [
		gte(t.race.date, utcDay(now - 2 * DAY_MS)),
		lte(t.race.date, utcDay(now)),
		isNull(t.raceResult.id),
		isNull(t.reviewEmail.raceId),
		eq(t.user.reviewEmails, true)
	];
	if (deps.raceIds) filters.push(inArray(t.race.id, deps.raceIds));
	const rows = await db
		.select({
			id: t.race.id,
			userId: t.race.userId,
			name: t.race.name,
			date: t.race.date,
			timezone: t.race.timezone,
			bikeCourseId: t.race.bikeCourseId,
			email: t.user.email,
			locale: t.user.locale
		})
		.from(t.race)
		.innerJoin(t.user, eq(t.user.id, t.race.userId))
		.leftJoin(t.raceResult, eq(t.raceResult.raceId, t.race.id))
		.leftJoin(t.reviewEmail, eq(t.reviewEmail.raceId, t.race.id))
		.where(and(...filters))
		.orderBy(asc(t.race.date), asc(t.race.id))
		.limit(MAX_CANDIDATES)
		.all();
	result.candidates = rows.length;
	const paid = rows.length ? await paidAccess(db, now) : null;

	let used = BASE_COST;
	for (let i = 0; i < rows.length; i++) {
		const row = rows[i];
		if (!paid?.users.has(row.userId) && !paid?.races.has(row.id)) {
			result.noAccess++;
			continue;
		}
		if (used + NUDGE_RACE_COST > budget) {
			result.budgetStop = true;
			result.skippedRaces = rows.length - i;
			break;
		}
		used += NUDGE_RACE_COST;
		const race = await ensureRaceTimezone(db, row);
		if (!nudgeDue(race, now)) {
			result.notDue++;
			continue;
		}
		const outcome = await nudge(deps, race, now);
		if (outcome === 'sent') result.sent++;
		if (outcome === 'failed') result.failed++;
	}
	result.subrequestsUsed = used;
	console.log(JSON.stringify({ event: 'review_nudge_summary', ...result }));
	return result;
}

async function nudge(
	deps: NudgeDeps,
	race: { id: string; userId: string; name: string; email: string; locale: string | null },
	now: number
): Promise<'sent' | 'claimed' | 'failed'> {
	const { db } = deps;
	const claimed = await db
		.insert(t.reviewEmail)
		.values({ raceId: race.id, sentAt: now })
		.onConflictDoNothing()
		.returning({ raceId: t.reviewEmail.raceId });
	if (!claimed.length) return 'claimed';
	const reviewUrl = `${deps.origin}/races/${race.id}/review`;
	try {
		await deps.send(
			nudgeEmailContent({
				to: race.email,
				raceName: race.name,
				reviewUrl,
				unsubscribeUrl: await unsubscribeUrl(deps.origin, deps.secret, race.userId, 'review'),
				locale: storedLocale(race.locale)
			}),
			reviewUrl
		);
		return 'sent';
	} catch (e) {
		await db.delete(t.reviewEmail).where(eq(t.reviewEmail.raceId, race.id));
		logEvent('error', 'review_nudge_failed', { raceId: race.id }, e);
		return 'failed';
	}
}
