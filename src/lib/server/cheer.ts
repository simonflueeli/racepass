/**
 * Public cheer link (F10). Privacy contract: the public loader returns ONLY the keys of
 * `PublicCheer` (first name, race name/date, distances, optional target time, spot label/note/clock
 * time and their text keys, the athlete's language). Never weight, power, paces, email or ids. Keep
 * it that way: tests assert the exact keys.
 */
import { error } from '@sveltejs/kit';
import { and, desc, eq } from 'drizzle-orm';
import type { Db } from './db/index';
import * as t from './db/schema';
import { hasRaceAccess } from './entitlements';
import { ensureRaceTimezone } from './race-timezone';
import { getFullPlan, isFullPlan } from './plans';
import type { PlanInputs } from './races';
import type { CheerView } from '#lib/cheer-format.ts';
import { ENGINE_VERSION } from '#lib/engine/index.ts';
import type { CheerSpot } from '#lib/engine-client.ts';
import { storedLocale, type Locale } from '#lib/i18n/index.ts';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const MAX_NAME = 30;
const MAX_SLUG_NAME = 16;
const MAX_ATTEMPTS = 8;

/** First word of a name, control characters removed, at most 30 characters. */
export function firstName(input: string): string {
	// eslint-disable-next-line no-control-regex
	const clean = input.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
	return Array.from(clean.split(/\s+/)[0] ?? '')
		.slice(0, MAX_NAME)
		.join('');
}

/** ASCII, lowercase, letters and digits only, at most 16 characters ("Zoë" -> "zoe"). */
export function slugifyName(name: string): string {
	const folded = name
		.replace(/ß/g, 'ss')
		.replace(/[æÆ]/g, 'ae')
		.replace(/[øØ]/g, 'o')
		.replace(/[łŁ]/g, 'l')
		.replace(/[đĐ]/g, 'd')
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '');
	return folded.slice(0, MAX_SLUG_NAME) || 'athlete';
}

/** Random part of new cheer slugs. Older 4-character slugs keep working (lookup is by full slug). */
export const SLUG_SUFFIX_LENGTH = 8;

/** Random lowercase alphanumerics from crypto.getRandomValues (rejection sampling, no bias). */
export function randomSuffix(length: number = SLUG_SUFFIX_LENGTH): string {
	let out = '';
	const buf = new Uint8Array(16);
	while (out.length < length) {
		crypto.getRandomValues(buf);
		for (const b of buf) {
			if (b < 252 && out.length < length) out += ALPHABET[b % 36];
		}
	}
	return out;
}

export const makeSlug = (displayName: string, suffix: string) =>
	`${slugifyName(displayName)}-${suffix}`;

export interface CheerState {
	slug: string;
	enabled: boolean;
	displayName: string;
}

/** What the owner sees for a race (null: never enabled). */
export async function getCheerState(db: Db, raceId: string): Promise<CheerState | null> {
	const row = await db.select().from(t.cheerLink).where(eq(t.cheerLink.raceId, raceId)).get();
	return row ? { slug: row.slug, enabled: row.enabled, displayName: row.athleteDisplayName } : null;
}

/** First name suggested before the first enable. */
export function defaultDisplayName(user: { name: string; email: string }): string {
	return firstName(user.name) || firstName(user.email.split('@')[0] ?? '') || 'Athlete';
}

export async function setCheerLink(
	db: Db,
	user: { id: string; name: string; email: string },
	raceId: string,
	enabled: boolean,
	displayName?: string,
	suffix: () => string = () => randomSuffix()
): Promise<CheerState | null> {
	const existing = await db.select().from(t.cheerLink).where(eq(t.cheerLink.raceId, raceId)).get();
	const name = firstName(displayName ?? '') || existing?.athleteDisplayName;

	if (existing) {
		// Disabling keeps the slug, so re-enabling gives family the same link.
		await db
			.update(t.cheerLink)
			.set({ enabled, athleteDisplayName: name ?? defaultDisplayName(user) })
			.where(eq(t.cheerLink.raceId, raceId));
		return getCheerState(db, raceId);
	}
	if (!enabled) return null;

	const display = name || defaultDisplayName(user);
	for (let i = 0; i < MAX_ATTEMPTS; i++) {
		const slug = makeSlug(display, suffix());
		const inserted = await db
			.insert(t.cheerLink)
			.values({
				slug,
				raceId,
				enabled: true,
				athleteDisplayName: display,
				createdAt: Date.now()
			})
			.onConflictDoNothing({ target: t.cheerLink.slug })
			.returning({ slug: t.cheerLink.slug });
		if (inserted.length) return { slug, enabled: true, displayName: display };
	}
	error(503, 'Could not create a cheer link, please try again');
}

export interface PublicCheer {
	displayName: string;
	raceName: string;
	/** "YYYY-MM-DD" or null. */
	date: string | null;
	/** IANA zone of the race (from the course start), null when unknown. */
	timezone: string | null;
	distances: { swimM: number; bikeM: number; runM: number };
	/** Target finish time in seconds when the athlete set one. */
	targetS: number | null;
	spots: Pick<CheerSpot, 'label' | 'note' | 'clockTime' | 'labelKey' | 'noteKey'>[];
	/** The athlete's language: the cheer page and .ics are written in it. */
	locale: Locale;
}

function notActive(): never {
	error(404, 'This cheer link is not active');
}

/**
 * Loads the public cheer data for a slug, or throws 404 (unknown slug, disabled, or the owner no
 * longer has access, e.g. after a refund).
 *
 * The plan is NOT recomputed per visit. We read the latest stored plan row and use its `cheer`
 * array when that row is a full plan from the current engine version. Only when it is not (a paid
 * race whose latest row is still a free prediction, e.g. after an edit or an engine bump) do we call
 * `getFullPlan` once as the owner, which computes AND stores a new full-plan version, so every
 * later visit takes the stored path. Taking the latest row (not the latest full one) guarantees the
 * times match the current start time.
 */
export async function loadPublicCheer(
	db: Db,
	getFiles: () => R2Bucket,
	slug: string
): Promise<PublicCheer> {
	const row = await db
		.select({
			enabled: t.cheerLink.enabled,
			displayName: t.cheerLink.athleteDisplayName,
			raceId: t.race.id,
			ownerId: t.race.userId,
			raceName: t.race.name,
			date: t.race.date,
			timezone: t.race.timezone,
			bikeCourseId: t.race.bikeCourseId,
			goalType: t.race.goalType,
			goalTimeS: t.race.goalTimeS,
			locale: t.user.locale
		})
		.from(t.cheerLink)
		.innerJoin(t.race, eq(t.race.id, t.cheerLink.raceId))
		.leftJoin(t.user, eq(t.user.id, t.race.userId))
		.where(and(eq(t.cheerLink.slug, slug)))
		.get();
	if (!row || !row.enabled) notActive();
	if (!(await hasRaceAccess(db, row.ownerId, row.raceId))) notActive();
	const { timezone } = await ensureRaceTimezone(db, {
		id: row.raceId,
		timezone: row.timezone,
		bikeCourseId: row.bikeCourseId
	});

	const latest = await db
		.select()
		.from(t.plan)
		.where(eq(t.plan.raceId, row.raceId))
		.orderBy(desc(t.plan.version))
		.limit(1)
		.get();
	if (!latest) notActive();

	let cheer: CheerSpot[];
	const stored = JSON.parse(latest.outputJson) as unknown;
	if (isFullPlan(stored) && latest.engineVersion === ENGINE_VERSION) {
		cheer = stored.cheer;
	} else {
		const full = await getFullPlan(db, getFiles(), row.ownerId, row.raceId);
		if (full.locked) notActive();
		cheer = full.plan.cheer;
	}
	if (!Array.isArray(cheer) || cheer.length === 0) notActive();

	const { setup } = JSON.parse(latest.inputsJson) as PlanInputs;
	return {
		displayName: row.displayName,
		raceName: row.raceName,
		date: row.date,
		timezone,
		distances: { swimM: setup.swimM, bikeM: setup.bikeM, runM: setup.runM },
		targetS: row.goalType === 'target' && row.goalTimeS ? row.goalTimeS : null,
		spots: cheer.map((s) => ({
			label: s.label,
			note: s.note,
			clockTime: s.clockTime,
			...(s.labelKey ? { labelKey: s.labelKey } : {}),
			...(s.noteKey ? { noteKey: s.noteKey } : {})
		})),
		locale: storedLocale(row.locale)
	};
}

/** Owner-side view for the race and plan pages. */
export async function loadCheerView(
	db: Db,
	user: { name: string; email: string },
	raceId: string,
	origin: string
): Promise<CheerView> {
	const s = await getCheerState(db, raceId);
	return {
		link: s && { ...s, url: `${origin}/c/${s.slug}` },
		defaultName: defaultDisplayName(user)
	};
}
