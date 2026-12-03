/** Race persistence: D1 rows + R2 objects. Every query is scoped by user_id. */
import { error } from '@sveltejs/kit';
import { and, count, desc, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import type { D1Db, Db } from './db/index';
import * as t from './db/schema';
import { ENGINE_VERSION } from '#lib/engine/index.ts';
import {
	predict,
	type AidStation,
	type AthleteInputs,
	type Course,
	type Prediction,
	type RaceSetup
} from '#lib/engine-client.ts';
import { timezoneFor } from '#lib/timezone.ts';
import { MAX_GPX_BYTES, courseFromText, raceDistances } from '#lib/plan-flow.ts';
import { validateAidStations } from '#lib/aid-stations.ts';
import type { CreateRaceInput, PatchRaceInput } from '#lib/race-schema.ts';
import { logEvent } from '#lib/error-log.ts';
import { MAX_FIT_FILES } from '#lib/review/limits.ts';

export interface PlanInputs {
	setup: RaceSetup;
	athlete: AthleteInputs;
}

const enc = new TextEncoder();

/** Most saved races per account (deleted races do not count). */
export const MAX_RACES_PER_USER = 25;

export const gpxKey = (userId: string, courseId: string) =>
	`users/${userId}/courses/${courseId}.gpx`;
export const profileKey = (userId: string, courseId: string) =>
	`users/${userId}/courses/${courseId}.json`;
export { MAX_FIT_FILES };
/**
 * Opt-in copy of an original .FIT file of a race review (M7). Slot 1 keeps the key of the single
 * file kept before several files were allowed; slots 2–3 add a suffix.
 */
export const fitKey = (userId: string, raceId: string, slot = 1) =>
	`users/${userId}/races/${raceId}/activity${slot > 1 ? `-${slot}` : ''}.fit`;
/** Every possible .FIT key of a race (deletion does not need to read the rows first). */
export const fitKeys = (userId: string, raceId: string) =>
	Array.from({ length: MAX_FIT_FILES }, (_, i) => fitKey(userId, raceId, i + 1));

function parseCourseOrThrow(text: string, what: string, loops?: number | null): Course {
	try {
		return courseFromText(text, { loops });
	} catch (e) {
		error(400, `${what}: ${e instanceof Error ? e.message : 'could not read this GPX file'}`);
	}
}

function toStationRows(courseId: string, stations: AidStation[]) {
	return stations.map((s) => ({
		id: crypto.randomUUID(),
		courseId,
		km: s.atM / 1000,
		label: s.label,
		source: s.source
	}));
}

/** Parse, analyse, predict and store a race from an uploaded draft. Returns the race id. */
export async function createRace(
	db: D1Db,
	files: R2Bucket,
	userId: string,
	input: CreateRaceInput
): Promise<string> {
	for (const f of [input.bikeGpx, input.runGpx]) {
		if (f && enc.encode(f.text).byteLength > MAX_GPX_BYTES)
			error(413, 'GPX file is larger than 10 MB');
	}
	const owned = await db.select({ n: count() }).from(t.race).where(eq(t.race.userId, userId)).get();
	if ((owned?.n ?? 0) >= MAX_RACES_PER_USER) {
		error(
			409,
			`You have reached the limit of ${MAX_RACES_PER_USER} saved races. Delete an old race to save a new one.`
		);
	}
	// Never trust a client-computed profile: analyse the raw GPX here.
	const bike = parseCourseOrThrow(input.bikeGpx.text, 'Bike course', input.bikeLoops);
	const run = input.runGpx ? parseCourseOrThrow(input.runGpx.text, 'Run course') : null;
	if (input.aidStations) {
		const problem = validateAidStations(input.aidStations, bike.distanceM);
		if (problem) error(400, `Bike aid stations: ${problem}`);
		bike.aidStations = input.aidStations;
	}

	const dist = raceDistances(input.race);
	if (!dist) error(400, 'Race distances are incomplete');
	const startTime = input.race.startTime;
	const setup: RaceSetup = {
		distanceType: input.race.distanceType,
		...dist,
		startTime,
		goal: input.athlete.goal
	};
	const inputs = input.athlete.inputs;
	const prediction = predict(bike, setup, inputs, run ?? undefined);

	const now = Date.now();
	const raceId = crypto.randomUUID();
	const bikeId = crypto.randomUUID();
	const runId = run ? crypto.randomUUID() : null;

	const courseRow = (
		id: string,
		sport: 'bike' | 'run',
		c: Course,
		fileName: string
	): typeof t.course.$inferInsert => ({
		id,
		userId,
		sport,
		r2GpxKey: gpxKey(userId, id),
		r2ProfileKey: profileKey(userId, id),
		distanceM: c.distanceM,
		gainM: c.gainM,
		loops: c.loops,
		startLat: c.start.lat,
		startLon: c.start.lon,
		bbox: JSON.stringify(c.bbox),
		fileName: fileName.slice(0, 255),
		createdAt: now
	});

	const written: string[] = [];
	const put = async (key: string, body: string, type: string) => {
		await files.put(key, body, { httpMetadata: { contentType: type } });
		written.push(key);
	};

	try {
		await put(gpxKey(userId, bikeId), input.bikeGpx.text, 'application/gpx+xml');
		await put(profileKey(userId, bikeId), JSON.stringify(bike), 'application/json');
		if (run && runId && input.runGpx) {
			await put(gpxKey(userId, runId), input.runGpx.text, 'application/gpx+xml');
			await put(profileKey(userId, runId), JSON.stringify(run), 'application/json');
		}

		const profile = {
			userId,
			swimPaceSPer100m: inputs.swimPaceSPer100m,
			ftpW: inputs.ftpW,
			position: inputs.position,
			runThresholdSPerKm: inputs.runThresholdSPerKm,
			weightKg: inputs.weightKg,
			sweatLPerH: inputs.sweatLPerH,
			salty: inputs.salty,
			cdaFactor: inputs.cdaFactor ?? null,
			carbsFactor: inputs.carbsFactor ?? null,
			fluidFactor: inputs.fluidFactor ?? null,
			runHoldBack: inputs.runHoldBack ?? null,
			updatedAt: now
		};
		const stations = toStationRows(bikeId, bike.aidStations);
		const planInputs: PlanInputs = { setup, athlete: inputs };

		await db.batch([
			db.insert(t.course).values(courseRow(bikeId, 'bike', bike, input.bikeGpx.fileName)),
			...(run && runId && input.runGpx
				? [db.insert(t.course).values(courseRow(runId, 'run', run, input.runGpx.fileName))]
				: []),
			...(stations.length ? [db.insert(t.aidStation).values(stations)] : []),
			db.insert(t.race).values({
				id: raceId,
				userId,
				name: input.race.name || 'My race',
				distanceType: input.race.distanceType,
				date: input.race.date || null,
				startTime,
				timezone: timezoneFor(bike.start.lat, bike.start.lon),
				bikeCourseId: bikeId,
				runCourseId: runId,
				goalType: setup.goal.type,
				goalTimeS: setup.goal.type === 'target' ? setup.goal.timeS : null,
				createdAt: now,
				updatedAt: now
			}),
			db.insert(t.plan).values({
				id: crypto.randomUUID(),
				raceId,
				version: 1,
				engineVersion: prediction.engineVersion || ENGINE_VERSION,
				inputsJson: JSON.stringify(planInputs),
				outputJson: JSON.stringify(prediction),
				createdAt: now
			}),
			db
				.insert(t.athleteProfile)
				.values(profile)
				.onConflictDoUpdate({ target: t.athleteProfile.userId, set: profile })
		] as unknown as Parameters<typeof db.batch>[0]);
	} catch (e) {
		await Promise.allSettled(written.map((k) => files.delete(k)));
		throw e;
	}
	return raceId;
}

export async function latestPlan(db: Db, raceId: string) {
	return db
		.select()
		.from(t.plan)
		.where(eq(t.plan.raceId, raceId))
		.orderBy(desc(t.plan.version))
		.limit(1)
		.get();
}

export async function readCourse(files: R2Bucket, key: string): Promise<Course | null> {
	const obj = await files.get(key);
	return obj ? await obj.json<Course>() : null;
}

export async function aidStationsFor(db: Db, courseId: string): Promise<AidStation[]> {
	const rows = await db
		.select()
		.from(t.aidStation)
		.where(eq(t.aidStation.courseId, courseId))
		.orderBy(t.aidStation.km);
	return rows.map((r) => ({ atM: r.km * 1000, label: r.label, source: r.source }));
}

/** Run-course aid stations live in the stored course profile (R2), not in the aid_station table. */
export async function runAidStationsFor(
	files: R2Bucket,
	userId: string,
	r: typeof t.race.$inferSelect
): Promise<AidStation[]> {
	if (!r.runCourseId) return [];
	return (await readCourse(files, profileKey(userId, r.runCourseId)))?.aidStations ?? [];
}

/**
 * Applies edits. Aid-station or start-time changes recompute the prediction as a new plan version.
 * That version holds only the free prediction, so a cached full plan is never served for stale
 * aid stations: `getFullPlan` rebuilds the full plan from the stored courses on the next read.
 */
export async function patchRace(
	db: D1Db,
	files: R2Bucket,
	userId: string,
	r: typeof t.race.$inferSelect,
	patch: PatchRaceInput
): Promise<void> {
	const now = Date.now();
	const set: Partial<typeof t.race.$inferInsert> = { updatedAt: now };
	if (patch.name !== undefined) set.name = patch.name;
	if (patch.date !== undefined) set.date = patch.date || null;
	if (patch.startTime !== undefined) set.startTime = patch.startTime;

	const recompute =
		patch.aidStations !== undefined ||
		patch.runAidStations !== undefined ||
		(patch.startTime !== undefined && patch.startTime !== r.startTime);

	const ops: unknown[] = [
		db
			.update(t.race)
			.set(set)
			.where(and(eq(t.race.id, r.id), eq(t.race.userId, userId)))
	];

	let restoreRun: (() => Promise<void>) | null = null;

	if (recompute) {
		const prev = await latestPlan(db, r.id);
		if (!prev) error(409, 'This race has no plan to recompute');
		const inputs = JSON.parse(prev.inputsJson) as PlanInputs;
		inputs.setup.startTime = patch.startTime ?? r.startTime;
		const bike = await readCourse(files, profileKey(userId, r.bikeCourseId));
		if (!bike) error(500, 'Stored course is missing');
		const run = r.runCourseId ? await readCourse(files, profileKey(userId, r.runCourseId)) : null;

		if (patch.aidStations !== undefined) {
			const problem = validateAidStations(patch.aidStations, bike.distanceM);
			if (problem) error(400, `Bike aid stations: ${problem}`);
			bike.aidStations = patch.aidStations;
			ops.push(db.delete(t.aidStation).where(eq(t.aidStation.courseId, r.bikeCourseId)));
			if (patch.aidStations.length) {
				ops.push(db.insert(t.aidStation).values(toStationRows(r.bikeCourseId, patch.aidStations)));
			}
		} else {
			bike.aidStations = await aidStationsFor(db, r.bikeCourseId);
		}

		if (patch.runAidStations !== undefined) {
			if (!run || !r.runCourseId) error(400, 'This race has no run course');
			const problem = validateAidStations(patch.runAidStations, run.distanceM);
			if (problem) error(400, `Run aid stations: ${problem}`);
			const key = profileKey(userId, r.runCourseId);
			const before = JSON.stringify(run);
			run.aidStations = patch.runAidStations;
			// R2 first (the DB batch is atomic, R2 is not): undone below if the batch fails.
			await files.put(key, JSON.stringify(run), {
				httpMetadata: { contentType: 'application/json' }
			});
			restoreRun = () =>
				files
					.put(key, before, { httpMetadata: { contentType: 'application/json' } })
					.then(() => {});
		}

		const prediction: Prediction = predict(bike, inputs.setup, inputs.athlete, run ?? undefined);
		ops.push(
			db.insert(t.plan).values({
				id: crypto.randomUUID(),
				raceId: r.id,
				version: prev.version + 1,
				engineVersion: prediction.engineVersion || ENGINE_VERSION,
				inputsJson: JSON.stringify(inputs),
				// Forecast conditions stay in the inputs; keep the forecast they came from.
				weatherJson: prev.weatherJson,
				outputJson: JSON.stringify(prediction),
				createdAt: now
			})
		);
	}
	try {
		await db.batch(ops as unknown as Parameters<typeof db.batch>[0]);
	} catch (e) {
		await restoreRun?.().catch(() => {});
		throw e;
	}
}

async function deleteKeys(files: R2Bucket, keys: string[]) {
	for (let i = 0; i < keys.length; i += 1000) await files.delete(keys.slice(i, i + 1000));
}

export async function deleteRace(
	db: D1Db,
	files: R2Bucket,
	userId: string,
	r: typeof t.race.$inferSelect
): Promise<void> {
	const ids = [r.bikeCourseId, r.runCourseId].filter((x): x is string => Boolean(x));
	await db.batch([
		db.delete(t.race).where(and(eq(t.race.id, r.id), eq(t.race.userId, userId))),
		db.delete(t.course).where(and(inArray(t.course.id, ids), eq(t.course.userId, userId)))
	]);
	await deleteKeys(files, [
		...ids.flatMap((id) => [gpxKey(userId, id), profileKey(userId, id)]),
		// Review rows cascade with the race; the opt-in .FIT copies are removed here.
		...fitKeys(userId, r.id)
	]);
}

/**
 * Deletes the account: D1 first in one atomic batch (so a failure never leaves a half-deleted
 * account behind files that are already gone), then every R2 object under users/{id}/ (best
 * effort: a failure is logged without PII and leaves orphaned objects, never a live account).
 * Purchases survive only as anonymised `purchase_record` rows (Checkout Session id, kind, amount,
 * date, status: no user, email or race) so later refunds/disputes still match and for VAT records.
 * Pending magic-link/verification rows for the address are removed too.
 */
export async function deleteAccountData(db: D1Db, files: R2Bucket, userId: string): Promise<void> {
	const u = await db
		.select({ email: t.user.email })
		.from(t.user)
		.where(eq(t.user.id, userId))
		.get();
	const now = Date.now();
	const ops: unknown[] = [
		db
			.insert(t.purchaseRecord)
			.select(
				db
					.select({
						stripeCheckoutSessionId: sql<string>`${t.entitlement.stripeCheckoutSessionId}`.as(
							'stripe_checkout_session_id'
						),
						kind: t.entitlement.kind,
						amountTotal: t.entitlement.amountTotal,
						currency: t.entitlement.currency,
						status: t.entitlement.status,
						purchasedAt: t.entitlement.createdAt,
						accountDeletedAt: sql<number>`${now}`.as('account_deleted_at')
					})
					.from(t.entitlement)
					.where(
						and(eq(t.entitlement.userId, userId), isNotNull(t.entitlement.stripeCheckoutSessionId))
					)
			)
			.onConflictDoNothing(),
		db.delete(t.race).where(eq(t.race.userId, userId)),
		db.delete(t.course).where(eq(t.course.userId, userId)),
		// Cascades: sessions, accounts, profile, entitlements, calibration.
		db.delete(t.user).where(eq(t.user.id, userId))
	];
	if (u) {
		const email = u.email.toLowerCase();
		// Magic-link rows are keyed by token with the address inside the JSON value.
		ops.push(
			db
				.delete(t.verification)
				.where(
					or(
						eq(sql`lower(${t.verification.identifier})`, email),
						eq(
							sql`lower(case when json_valid(${t.verification.value}) then json_extract(${t.verification.value}, '$.email') end)`,
							email
						)
					)
				)
		);
	}
	await db.batch(ops as unknown as Parameters<typeof db.batch>[0]);

	const prefix = `users/${userId}/`;
	try {
		let cursor: string | undefined;
		do {
			const page = await files.list({ prefix, cursor });
			await deleteKeys(
				files,
				page.objects.map((o) => o.key)
			);
			cursor = page.truncated ? page.cursor : undefined;
		} while (cursor);
	} catch (e) {
		logEvent('error', 'account_files_delete_failed', {}, e);
	}
}

function toBase64(bytes: Uint8Array): string {
	let bin = '';
	for (let i = 0; i < bytes.length; i += 0x8000) {
		bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return btoa(bin);
}

/** GDPR export: every row the user owns (no session tokens or OAuth secrets) plus stored GPX and opt-in .FIT files. */
export async function exportUserData(db: D1Db, files: R2Bucket, userId: string) {
	const [u] = await db
		.select({
			id: t.user.id,
			name: t.user.name,
			email: t.user.email,
			emailVerified: t.user.emailVerified,
			weatherEmails: t.user.weatherEmails,
			reviewEmails: t.user.reviewEmails,
			createdAt: t.user.createdAt
		})
		.from(t.user)
		.where(eq(t.user.id, userId));
	const profile = await db
		.select()
		.from(t.athleteProfile)
		.where(eq(t.athleteProfile.userId, userId));
	const courses = await db.select().from(t.course).where(eq(t.course.userId, userId));
	const races = await db.select().from(t.race).where(eq(t.race.userId, userId));
	const raceIds = races.map((r) => r.id);
	const courseIds = courses.map((c) => c.id);
	const some = <T>(ids: string[], q: (ids: string[]) => Promise<T[]>) =>
		ids.length ? q(ids) : Promise.resolve([] as T[]);
	const [aid, plans, cheer, results, weather, weatherEmails, keptFiles, reviewEmails] =
		await Promise.all([
			some(courseIds, (ids) =>
				db.select().from(t.aidStation).where(inArray(t.aidStation.courseId, ids))
			),
			some(raceIds, (ids) => db.select().from(t.plan).where(inArray(t.plan.raceId, ids))),
			some(raceIds, (ids) => db.select().from(t.cheerLink).where(inArray(t.cheerLink.raceId, ids))),
			some(raceIds, (ids) =>
				db.select().from(t.raceResult).where(inArray(t.raceResult.raceId, ids))
			),
			some(raceIds, (ids) =>
				db.select().from(t.weatherCheck).where(inArray(t.weatherCheck.raceId, ids))
			),
			some(raceIds, (ids) =>
				db.select().from(t.weatherEmail).where(inArray(t.weatherEmail.raceId, ids))
			),
			some(raceIds, (ids) =>
				db.select().from(t.reviewFile).where(inArray(t.reviewFile.raceId, ids))
			),
			some(raceIds, (ids) =>
				db.select().from(t.reviewEmail).where(inArray(t.reviewEmail.raceId, ids))
			)
		]);
	const entitlements = await db
		.select()
		.from(t.entitlement)
		.where(eq(t.entitlement.userId, userId));
	const calibration = await db.select().from(t.calibration).where(eq(t.calibration.userId, userId));
	const accounts = await db
		.select({ providerId: t.account.providerId, createdAt: t.account.createdAt })
		.from(t.account)
		.where(eq(t.account.userId, userId));
	const gpx: Record<string, string | null> = {};
	for (const c of courses) gpx[c.id] = (await (await files.get(c.r2GpxKey))?.text()) ?? null;
	// Opt-in .FIT copies (M7, up to 3 per race), base64 so the export stays one JSON file.
	const activityFiles: Record<
		string,
		{ slot: number; fileName: string | null; sport: string | null; base64: string | null }[]
	> = {};
	for (const f of [...keptFiles].sort((a, b) => a.slot - b.slot)) {
		const obj = await files.get(f.r2Key);
		(activityFiles[f.raceId] ??= []).push({
			slot: f.slot,
			fileName: f.fileName,
			sport: f.sport,
			base64: obj ? toBase64(new Uint8Array(await obj.arrayBuffer())) : null
		});
	}
	return {
		exportedAt: new Date().toISOString(),
		user: u,
		linkedAccounts: accounts,
		athleteProfile: profile,
		races,
		plans,
		courses,
		aidStations: aid,
		courseGpx: gpx,
		entitlements,
		cheerLinks: cheer,
		raceResults: results,
		activityFiles,
		calibration,
		reviewEmails,
		weatherChecks: weather,
		weatherEmails
	};
}
