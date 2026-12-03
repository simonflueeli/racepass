/**
 * Post-race review + calibration (M7). Paid feature: creating or changing a review checks the
 * owner (404), `hasRaceAccess` (403) and that race day has come (409). Reading, downloading and
 * deleting what was already stored is the owner's own data and needs only the owner check, so it
 * keeps working after the access ended (refund, dispute, expired pass). Only the derived summary is
 * stored; the original .FIT files (up to 3: separate swim/bike/run) only when the user opted in
 * (R2 `fitKey`, listed in `review_file`).
 */
import { error } from '@sveltejs/kit';
import { and, asc, eq } from 'drizzle-orm';
import type { D1Db, Db } from './db/index';
import * as t from './db/schema';
import { hasRaceAccess } from './entitlements';
import { getOwnedRace } from './guards';
import { getFullPlan, type FullPlanData, type LockedPlanData } from './plans';
import {
	fitKey,
	fitKeys,
	latestPlan,
	MAX_FIT_FILES,
	profileKey,
	readCourse,
	type PlanInputs
} from './races';
import { calibrate, reviewRace } from '#lib/engine/index.ts';
import type {
	ActualRace,
	AthleteInputs,
	Calibration,
	CalibrationKey,
	FuelReport,
	RacePlan,
	RaceReview
} from '#lib/engine-client.ts';
import type { ReviewInput } from '#lib/review-schema.ts';
import { todayIn } from '#lib/zone-date.ts';

export { fitKey, MAX_FIT_FILES };

type RaceRow = typeof t.race.$inferSelect;
type ResultRow = typeof t.raceResult.$inferSelect;
type ProfileRow = typeof t.athleteProfile.$inferSelect;

/** One kept original file, as shown on the review page. */
export interface KeptFile {
	slot: number;
	fileName: string | null;
	sport: 'swim' | 'bike' | 'run' | 'multi' | null;
	bytes: number;
}

export type FileSport = KeptFile['sport'];

/** Kept original files of a review, by slot. */
export async function listFitFiles(db: Db, raceId: string): Promise<KeptFile[]> {
	return db
		.select({
			slot: t.reviewFile.slot,
			fileName: t.reviewFile.fileName,
			sport: t.reviewFile.sport,
			bytes: t.reviewFile.bytes
		})
		.from(t.reviewFile)
		.where(eq(t.reviewFile.raceId, raceId))
		.orderBy(asc(t.reviewFile.slot))
		.all();
}

export async function getFitFile(db: Db, raceId: string, slot: number) {
	return db
		.select()
		.from(t.reviewFile)
		.where(and(eq(t.reviewFile.raceId, raceId), eq(t.reviewFile.slot, slot)))
		.get();
}

/** Removes every kept file of a race (rows and R2 objects). */
async function dropFitFiles(db: Db, files: R2Bucket, userId: string, raceId: string) {
	await db.delete(t.reviewFile).where(eq(t.reviewFile.raceId, raceId));
	await files.delete(fitKeys(userId, raceId));
}

/** Athlete inputs stored in the profile (calibrated extras only when set). */
export function athleteFromProfile(p: ProfileRow): AthleteInputs {
	return {
		swimPaceSPer100m: p.swimPaceSPer100m,
		ftpW: p.ftpW,
		position: p.position,
		runThresholdSPerKm: p.runThresholdSPerKm,
		weightKg: p.weightKg,
		sweatLPerH: p.sweatLPerH,
		salty: p.salty,
		...(p.cdaFactor !== null ? { cdaFactor: p.cdaFactor } : {}),
		...(p.carbsFactor !== null ? { carbsFactor: p.carbsFactor } : {}),
		...(p.fluidFactor !== null ? { fluidFactor: p.fluidFactor } : {}),
		...(p.runHoldBack !== null ? { runHoldBack: p.runHoldBack } : {})
	};
}

/** Review opens on race day (race timezone). Races without a date stay closed. */
export function reviewOpen(r: Pick<RaceRow, 'date' | 'timezone'>, now: Date = new Date()): boolean {
	return Boolean(r.date) && (r.date as string) <= todayIn(r.timezone, now);
}

/** Owner (404) → Race Pass (403) → race day reached (409). Returns the race row. */
export async function requireReviewAccess(db: Db, userId: string, raceId: string, now?: Date) {
	const race = await getOwnedRace(db, userId, raceId);
	if (!(await hasRaceAccess(db, userId, race.id))) error(403, 'Race Pass required');
	if (!reviewOpen(race, now)) error(409, 'The review opens after race day');
	return race;
}

/** Owner only (404): reading/deleting stored review data never needs an active pass. */
export function requireReviewOwner(db: Db, userId: string, raceId: string) {
	return getOwnedRace(db, userId, raceId);
}

export async function getResult(db: Db, raceId: string): Promise<ResultRow | undefined> {
	return db.select().from(t.raceResult).where(eq(t.raceResult.raceId, raceId)).get();
}

export function actualFromRow(row: ResultRow): ActualRace {
	const legs = JSON.parse(row.legsJson) as { legs: ActualRace['legs']; hr: ActualRace['hr'] };
	return {
		source: row.source,
		legs: legs.legs,
		hr: legs.hr,
		bike: row.climbsJson
			? (JSON.parse(row.climbsJson) as ActualRace['bike'])
			: { avgW: null, npW: null, sections: [] },
		run: row.runKmJson
			? (JSON.parse(row.runKmJson) as ActualRace['run'])
			: { blocks: [], kmPaces: [] },
		fuel: row.fuelJson ? (JSON.parse(row.fuelJson) as FuelReport) : null
	};
}

/**
 * Store (or replace) the review. Sections and blocks that do not exist in the plan are dropped.
 * A replaced review loses the old opt-in files (they belonged to the previous upload).
 */
export async function saveReview(
	db: Db,
	files: R2Bucket,
	race: RaceRow,
	plan: { version: number; plan: RacePlan },
	input: ReviewInput
): Promise<void> {
	const sectionIds = new Set(plan.plan.bike.sections.map((s) => s.sectionIndex));
	const blocks = plan.plan.run.blocks.length;
	const bike: ActualRace['bike'] = {
		avgW: input.bike.avgW,
		npW: input.bike.npW,
		sections: input.bike.sections.filter((s) => sectionIds.has(s.sectionIndex))
	};
	const run: ActualRace['run'] = {
		blocks: input.run.blocks.filter((b) => b.index < blocks),
		kmPaces: input.run.kmPaces
	};
	const old = await getResult(db, race.id);
	const now = Date.now();
	const values = {
		source: input.source,
		legsJson: JSON.stringify({ legs: input.legs, hr: input.hr }),
		climbsJson: JSON.stringify(bike),
		runKmJson: JSON.stringify(run),
		fuelJson: input.fuel ? JSON.stringify(input.fuel) : (old?.fuelJson ?? null),
		fileName: input.fileName,
		planVersion: plan.version,
		importedAt: now,
		updatedAt: now
	};
	await db
		.insert(t.raceResult)
		.values({ id: crypto.randomUUID(), raceId: race.id, ...values })
		.onConflictDoUpdate({ target: t.raceResult.raceId, set: values });
	if (old) await dropFitFiles(db, files, race.userId, race.id);
}

export async function saveFuelReport(db: Db, raceId: string, fuel: FuelReport): Promise<void> {
	const row = await getResult(db, raceId);
	if (!row) error(409, 'Add your race first');
	await db
		.update(t.raceResult)
		.set({ fuelJson: JSON.stringify(fuel), updatedAt: Date.now() })
		.where(eq(t.raceResult.raceId, raceId));
}

export async function deleteReview(
	db: Db,
	files: R2Bucket,
	userId: string,
	raceId: string
): Promise<void> {
	const row = await getResult(db, raceId);
	if (!row) return;
	await db.delete(t.raceResult).where(eq(t.raceResult.raceId, raceId));
	await dropFitFiles(db, files, userId, raceId);
}

/** Store (or replace) the kept file in `slot` (1–3). 400 bad slot, 409 without a review. */
export async function storeFitFile(
	db: Db,
	files: R2Bucket,
	userId: string,
	raceId: string,
	slot: number,
	bytes: Uint8Array,
	fileName: string | null,
	sport: FileSport
): Promise<void> {
	if (!Number.isInteger(slot) || slot < 1 || slot > MAX_FIT_FILES) error(400, 'Invalid file slot');
	const row = await getResult(db, raceId);
	if (!row) error(409, 'Add your race first');
	const key = fitKey(userId, raceId, slot);
	await files.put(key, bytes, {
		httpMetadata: { contentType: 'application/vnd.ant.fit' },
		customMetadata: fileName ? { fileName: encodeURIComponent(fileName) } : undefined
	});
	const values = { r2Key: key, fileName, sport, bytes: bytes.byteLength, createdAt: Date.now() };
	await db
		.insert(t.reviewFile)
		.values({ raceId, slot, ...values })
		.onConflictDoUpdate({ target: [t.reviewFile.raceId, t.reviewFile.slot], set: values });
}

/** Remove one kept file, or all of them when `slot` is null. The review stays. */
export async function removeFitFile(
	db: Db,
	files: R2Bucket,
	userId: string,
	raceId: string,
	slot: number | null = null
): Promise<void> {
	if (slot === null) return dropFitFiles(db, files, userId, raceId);
	const f = await getFitFile(db, raceId, slot);
	if (!f) return;
	await files.delete(f.r2Key);
	await db
		.delete(t.reviewFile)
		.where(and(eq(t.reviewFile.raceId, raceId), eq(t.reviewFile.slot, slot)));
}

/** Inputs of the plan the review compares with, plus the bike course for calibration. */
async function calibrationFor(
	db: Db,
	files: R2Bucket,
	userId: string,
	race: RaceRow,
	plan: RacePlan,
	actual: ActualRace
): Promise<{ calibration: Calibration; inputs: PlanInputs }> {
	const row = await latestPlan(db, race.id);
	if (!row) error(404, 'Race not found');
	const inputs = JSON.parse(row.inputsJson) as PlanInputs;
	const course = await readCourse(files, profileKey(userId, race.bikeCourseId));
	if (!course) error(500, 'Stored course is missing');
	return { calibration: calibrate(course, inputs.setup, inputs.athlete, plan, actual), inputs };
}

export interface ReviewView {
	actual: ActualRace;
	source: 'fit' | 'manual';
	fileName: string | null;
	hasFile: boolean;
	/** Kept original files (opt-in), by slot. */
	files: KeptFile[];
	importedAt: number;
	review: RaceReview;
	calibration: Calibration;
	/** Values the plan used ("from" of the suggestions). */
	athlete: AthleteInputs;
	appliedAt: number | null;
}

/** What a user without access still has stored (so they can download or delete it). */
export interface SavedReview {
	source: 'fit' | 'manual';
	fileName: string | null;
	hasFile: boolean;
	files: KeptFile[];
	importedAt: number;
}

export type ReviewPageData =
	| (LockedPlanData & { open: boolean; saved: SavedReview | null })
	| (Omit<FullPlanData, 'course'> & {
			open: boolean;
			runM: number;
			result: ReviewView | null;
			racesCount: number;
	  });

/** Everything the review page needs; the full plan only with access (via `getFullPlan`). */
export async function loadReviewPage(
	db: Db,
	files: R2Bucket,
	userId: string,
	raceId: string,
	now: Date = new Date()
): Promise<ReviewPageData> {
	const data = await getFullPlan(db, files, userId, raceId);
	const race = await getOwnedRace(db, userId, raceId);
	const open = reviewOpen(race, now);
	if (data.locked) {
		const row = await getResult(db, race.id);
		const kept = row ? await listFitFiles(db, race.id) : [];
		const saved: SavedReview | null = row
			? {
					source: row.source,
					fileName: row.fileName,
					hasFile: kept.length > 0,
					files: kept,
					importedAt: row.importedAt
				}
			: null;
		return { ...data, open, saved };
	}
	const { course: _course, ...rest } = data;
	void _course;
	const row = open ? await getResult(db, race.id) : undefined;
	let result: ReviewView | null = null;
	if (row) {
		const actual = actualFromRow(row);
		const { calibration, inputs } = await calibrationFor(
			db,
			files,
			userId,
			race,
			data.plan,
			actual
		);
		const kept = await listFitFiles(db, race.id);
		result = {
			actual,
			source: row.source,
			fileName: row.fileName,
			hasFile: kept.length > 0,
			files: kept,
			importedAt: row.importedAt,
			review: reviewRace(data.plan, actual),
			calibration,
			athlete: inputs.athlete,
			appliedAt: row.calibrationAppliedAt
		};
	}
	const cal = await db.select().from(t.calibration).where(eq(t.calibration.userId, userId)).get();
	return {
		...rest,
		open,
		runM: data.distances.runM,
		result,
		racesCount: cal?.racesCount ?? 0
	};
}

/**
 * Apply the chosen suggestions to the athlete profile (recomputed here, never taken from the
 * client). Idempotent per race: suggestions start from the plan's inputs, so applying twice
 * writes the same numbers; the race counts once towards "learns from N races".
 */
export async function applyCalibration(
	db: D1Db,
	files: R2Bucket,
	userId: string,
	race: RaceRow,
	keys: CalibrationKey[]
): Promise<{ athlete: AthleteInputs; applied: CalibrationKey[]; racesCount: number }> {
	const row = await getResult(db, race.id);
	if (!row) error(409, 'Add your race first');
	const full = await getFullPlan(db, files, userId, race.id);
	if (full.locked) error(403, 'Race Pass required');
	const actual = actualFromRow(row);
	const { calibration, inputs } = await calibrationFor(db, files, userId, race, full.plan, actual);
	const current = await db
		.select()
		.from(t.athleteProfile)
		.where(eq(t.athleteProfile.userId, userId))
		.get();
	const base: AthleteInputs = current ? athleteFromProfile(current) : { ...inputs.athlete };
	// An FTP estimate never replaces an FTP the athlete entered since that race.
	const chosen = calibration.suggestions.filter(
		(s) => keys.includes(s.key) && !(s.field === 'ftpW' && base.ftpW !== null)
	);
	if (!chosen.length) error(409, 'Nothing to apply');
	const next: AthleteInputs = { ...base };
	for (const s of chosen) next[s.field] = s.to;

	const now = Date.now();
	const profile = {
		userId,
		swimPaceSPer100m: next.swimPaceSPer100m,
		ftpW: next.ftpW,
		position: next.position,
		runThresholdSPerKm: next.runThresholdSPerKm,
		weightKg: next.weightKg,
		sweatLPerH: next.sweatLPerH,
		salty: next.salty,
		cdaFactor: next.cdaFactor ?? null,
		carbsFactor: next.carbsFactor ?? null,
		fluidFactor: next.fluidFactor ?? null,
		runHoldBack: next.runHoldBack ?? null,
		updatedAt: now
	};
	const first = row.calibrationAppliedAt === null;
	const ratio = (k: CalibrationKey) => {
		const s = chosen.find((x) => x.key === k);
		return s?.from ? s.to / s.from : 1;
	};
	const prev = await db.select().from(t.calibration).where(eq(t.calibration.userId, userId)).get();
	const racesCount = (prev?.racesCount ?? 0) + (first ? 1 : 0);
	const cal = {
		userId,
		bikeFactor: next.cdaFactor ?? 1,
		swimFactor: ratio('swim'),
		runFadeFactor: ratio('run'),
		racesCount,
		updatedAt: now
	};
	await db.batch([
		db
			.insert(t.athleteProfile)
			.values(profile)
			.onConflictDoUpdate({ target: t.athleteProfile.userId, set: profile }),
		db
			.insert(t.calibration)
			.values(cal)
			.onConflictDoUpdate({ target: t.calibration.userId, set: cal }),
		db
			.update(t.raceResult)
			.set({ calibrationAppliedAt: now })
			.where(eq(t.raceResult.raceId, race.id))
	] as unknown as Parameters<typeof db.batch>[0]);
	return { athlete: next, applied: chosen.map((s) => s.key), racesCount };
}

/** Server copy of the athlete profile (prefill on another device). */
export async function getProfile(db: Db, userId: string) {
	const p = await db
		.select()
		.from(t.athleteProfile)
		.where(eq(t.athleteProfile.userId, userId))
		.get();
	if (!p) return null;
	return { inputs: athleteFromProfile(p), updatedAt: p.updatedAt };
}
