/** Review API (M7): access rules, validation, size limits, storage, calibration, export, deletion. */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { buildPlan, predict } from '#lib/engine/index.ts';
import { mockupAthlete, mockupCourse, mockupSetup } from '#lib/engine/__fixtures__/helpers.ts';
import { decodeFit } from '#lib/review/fit-decode.ts';
import { summarizeActivity } from '#lib/review/fit-summary.ts';
import { planShapeOf } from '#lib/review/shape.ts';
import { isFitFile, MAX_FIT_UPLOAD_BYTES, MAX_REVIEW_BODY_BYTES } from '#lib/review-schema.ts';
import type { Db } from './db/index';
import * as t from './db/schema';
import { createTestDb, seedRace, seedUser } from './testing/db';
import { deleteAccountData, deleteRace, exportUserData, fitKey, profileKey } from './races';
import { readFileSync as readFixture } from 'node:fs';
import { loadReviewPage, reviewOpen } from './review';

const h = vi.hoisted((): { db: unknown; files: unknown } => ({ db: null, files: null }));
vi.mock('$app/env', () => ({ dev: false }));
vi.mock('#lib/server/bindings.ts', () => ({ getEnv: () => ({}) }));
vi.mock('#lib/server/db/index.ts', () => ({ getDb: () => h.db, getFiles: () => h.files }));

const reviewRoute = await import('../../routes/api/races/[id]/review/+server');
const fileRoute = await import('../../routes/api/races/[id]/review/file/+server');
const calRoute = await import('../../routes/api/races/[id]/review/calibration/+server');
const profileRoute = await import('../../routes/api/me/profile/+server');

const fitBytes = new Uint8Array(
	readFileSync(new URL('../../../tests/fixtures/fit/multisport-70.3.fit', import.meta.url))
);
const course = mockupCourse();
const plan = buildPlan(course, mockupSetup, mockupAthlete);
const summary = summarizeActivity(decodeFit(fitBytes), planShapeOf(plan, mockupSetup.runM)).actual;

/** In-memory R2: text or bytes bodies, list by prefix, delete one or many. */
function memoryFiles() {
	const objects = new Map<string, Uint8Array>();
	const enc = new TextEncoder();
	const bucket = {
		objects,
		get: (key: string) => {
			const b = objects.get(key);
			if (!b) return Promise.resolve(null);
			return Promise.resolve({
				body: b,
				json: () => Promise.resolve(JSON.parse(new TextDecoder().decode(b)) as unknown),
				text: () => Promise.resolve(new TextDecoder().decode(b)),
				arrayBuffer: () => Promise.resolve(b.slice().buffer)
			});
		},
		put: (key: string, body: string | Uint8Array) => {
			objects.set(key, typeof body === 'string' ? enc.encode(body) : body.slice());
			return Promise.resolve();
		},
		delete: (keys: string | string[]) => {
			for (const k of Array.isArray(keys) ? keys : [keys]) objects.delete(k);
			return Promise.resolve();
		},
		list: ({ prefix }: { prefix: string }) =>
			Promise.resolve({
				objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })),
				truncated: false
			})
	};
	return bucket;
}

let db: Db;
let files: ReturnType<typeof memoryFiles>;
const user = { id: 'u1', email: 'u1@example.com', name: 'U', isAdmin: false };

function ev(request: Request, opts: { signedIn?: boolean; raceId?: string } = {}) {
	return {
		request,
		url: new URL(request.url),
		locals: { user: opts.signedIn === false ? null : user, session: null },
		params: { id: opts.raceId ?? 'r1' }
	} as never;
}

const url = 'http://localhost/api/races/r1/review';
const jsonReq = (method: string, body: unknown, path = url) =>
	new Request(path, {
		method,
		headers: { 'content-type': 'application/json' },
		body: typeof body === 'string' ? body : JSON.stringify(body)
	});
const putReview = (body: unknown = { ...summary, fileName: 'race.fit' }) => jsonReq('PUT', body);

async function status(p: unknown): Promise<number> {
	try {
		return (await (p as Promise<Response>)).status;
	} catch (e) {
		return (e as { status: number }).status;
	}
}

async function grant(raceId = 'r1') {
	await db.insert(t.entitlement).values({
		id: `e-${raceId}`,
		userId: 'u1',
		kind: 'race_pass',
		raceId,
		status: 'active',
		createdAt: 1
	});
}

beforeEach(async () => {
	db = Object.assign(createTestDb(), {
		batch: async (ops: PromiseLike<unknown>[]) => {
			for (const op of ops) await op;
		}
	});
	files = memoryFiles();
	h.db = db;
	h.files = files;
	await seedUser(db, 'u1');
	await seedUser(db, 'u2');
	await seedRace(db, 'u1', 'r1');
	await seedRace(db, 'u2', 'r2');
	await db.update(t.race).set({ date: '2026-06-14', timezone: 'Europe/Zurich' });
	await db.insert(t.plan).values({
		id: 'p1',
		raceId: 'r1',
		version: 1,
		engineVersion: plan.engineVersion,
		inputsJson: JSON.stringify({ setup: mockupSetup, athlete: mockupAthlete }),
		outputJson: JSON.stringify(predict(course, mockupSetup, mockupAthlete)),
		createdAt: 1
	});
	await files.put(profileKey('u1', 'c-r1'), JSON.stringify(course));
	await db.insert(t.athleteProfile).values({ userId: 'u1', ...mockupAthlete, updatedAt: 1 });
});

describe('reviewOpen', () => {
	it('opens on race day in the race timezone; closed without a date', () => {
		const r = { date: '2027-06-14', timezone: 'Europe/Zurich' };
		expect(reviewOpen(r, new Date('2027-06-13T21:59:00Z'))).toBe(false);
		expect(reviewOpen(r, new Date('2027-06-13T22:01:00Z'))).toBe(true);
		expect(reviewOpen({ date: null, timezone: null })).toBe(false);
	});
});

describe('PUT /api/races/[id]/review: access', () => {
	it('401 signed out', async () => {
		expect(await status(reviewRoute.PUT(ev(putReview(), { signedIn: false })))).toBe(401);
	});

	it('404 for another user’s race (never 403)', async () => {
		await grant();
		expect(await status(reviewRoute.PUT(ev(putReview(), { raceId: 'r2' })))).toBe(404);
		expect(await status(reviewRoute.PUT(ev(putReview(), { raceId: 'nope' })))).toBe(404);
	});

	it('403 without a Race Pass', async () => {
		expect(await status(reviewRoute.PUT(ev(putReview())))).toBe(403);
	});

	it('409 before race day', async () => {
		await grant();
		await db.update(t.race).set({ date: '2099-06-14' }).where(eq(t.race.id, 'r1'));
		expect(await status(reviewRoute.PUT(ev(putReview())))).toBe(409);
	});

	it('200 stores the summary only', async () => {
		await grant();
		expect(await status(reviewRoute.PUT(ev(putReview())))).toBe(200);
		const row = (await db.select().from(t.raceResult))[0];
		expect(row.source).toBe('fit');
		expect(row.fileName).toBe('race.fit');
		expect(await db.select().from(t.reviewFile)).toHaveLength(0);
		expect(row.legsJson.length + (row.climbsJson ?? '').length).toBeLessThan(4000);
		expect([...files.objects.keys()].some((k) => k.endsWith('.fit'))).toBe(false);
	});
});

describe('PUT /api/races/[id]/review: validation', () => {
	beforeEach(() => grant());

	it('400 for invalid JSON, unknown fields, out-of-range values, no splits', async () => {
		expect(await status(reviewRoute.PUT(ev(jsonReq('PUT', '{nope'))))).toBe(400);
		expect(await status(reviewRoute.PUT(ev(putReview({ ...summary, extra: 1 }))))).toBe(400);
		const badPower = structuredClone(summary);
		badPower.bike.sections[0].avgW = 99999;
		expect(await status(reviewRoute.PUT(ev(putReview(badPower))))).toBe(400);
		const noLegs = {
			...summary,
			legs: { swimS: null, t1S: null, bikeS: null, t2S: null, runS: null }
		};
		expect(await status(reviewRoute.PUT(ev(putReview(noLegs))))).toBe(400);
		// Raw records are not a summary.
		const records = { ...summary, records: [{ t: 1 }] };
		expect(await status(reviewRoute.PUT(ev(putReview(records))))).toBe(400);
	});

	it('413 above the body limit (declared or actual)', async () => {
		const big = { ...summary, fileName: 'x'.repeat(MAX_REVIEW_BODY_BYTES) };
		expect(await status(reviewRoute.PUT(ev(putReview(big))))).toBe(413);
		const declared = new Request(url, {
			method: 'PUT',
			headers: { 'content-type': 'application/json', 'content-length': '999999' },
			body: '{}'
		});
		expect(await status(reviewRoute.PUT(ev(declared)))).toBe(413);
	});

	it('manual splits are accepted', async () => {
		const manual = {
			source: 'manual',
			fileName: null,
			legs: { swimS: 2000, t1S: 240, bikeS: 9000, t2S: null, runS: 6200 },
			bike: { avgW: null, npW: null, sections: [] },
			run: { blocks: [], kmPaces: [] },
			hr: { swim: null, bike: null, run: null }
		};
		expect(await status(reviewRoute.PUT(ev(putReview(manual))))).toBe(200);
	});

	it('drops sections the plan does not have', async () => {
		const extra = structuredClone(summary);
		extra.bike.sections.push({ ...extra.bike.sections[0], sectionIndex: 499 });
		expect(await status(reviewRoute.PUT(ev(putReview(extra))))).toBe(200);
		const row = (await db.select().from(t.raceResult))[0];
		const stored = JSON.parse(row.climbsJson!) as { sections: { sectionIndex: number }[] };
		expect(stored.sections.some((s) => s.sectionIndex === 499)).toBe(false);
	});
});

describe('opt-in .FIT file', () => {
	const putFile = (body: Uint8Array, headers: Record<string, string> = {}) =>
		new Request(`${url}/file`, {
			method: 'PUT',
			headers: { 'content-type': 'application/octet-stream', ...headers },
			body: body as unknown as BodyInit
		});

	beforeEach(() => grant());

	it('content check: header, signature and size must match', () => {
		expect(isFitFile(fitBytes)).toBe(true);
		expect(isFitFile(fitBytes.slice(0, fitBytes.length - 1))).toBe(false);
		expect(isFitFile(new TextEncoder().encode('<?xml version="1.0"?><gpx></gpx>'))).toBe(false);
	});

	it('409 without a review, 415 for non-FIT, 413 above 10 MB, 200 stores under the user', async () => {
		expect(await status(fileRoute.PUT(ev(putFile(fitBytes))))).toBe(409);
		await reviewRoute.PUT(ev(putReview()));
		expect(
			await status(fileRoute.PUT(ev(putFile(new TextEncoder().encode('x'.repeat(100))))))
		).toBe(415);
		const huge = putFile(new Uint8Array(16), {
			'content-length': String(MAX_FIT_UPLOAD_BYTES + 1)
		});
		expect(await status(fileRoute.PUT(ev(huge)))).toBe(413);
		expect(
			await status(fileRoute.PUT(ev(putFile(fitBytes, { 'x-file-name': 'race%2014jun.fit' }))))
		).toBe(200);
		expect(files.objects.get(fitKey('u1', 'r1'))?.byteLength).toBe(fitBytes.byteLength);
		const kept = (await db.select().from(t.reviewFile))[0];
		expect(kept).toMatchObject({
			slot: 1,
			r2Key: 'users/u1/races/r1/activity.fit',
			fileName: 'race 14jun.fit',
			bytes: fitBytes.byteLength,
			sport: null
		});
	});

	it('keeps up to 3 files (swim, bike, run) in slots 1–3, each with its sport', async () => {
		const part = (name: string) =>
			new Uint8Array(readFixture(new URL(`../../../tests/fixtures/fit/${name}`, import.meta.url)));
		const parts = [part('swim.fit'), part('bike.fit'), part('run.fit')];
		const put = (slot: string, body: Uint8Array, sport: string) =>
			fileRoute.PUT(
				ev(
					new Request(`${url}/file?slot=${slot}`, {
						method: 'PUT',
						headers: {
							'content-type': 'application/octet-stream',
							'x-file-name': `${sport}.fit`,
							'x-file-sport': sport
						},
						body: body as unknown as BodyInit
					})
				)
			);
		await reviewRoute.PUT(ev(putReview()));
		expect(await status(put('1', parts[0], 'swim'))).toBe(200);
		expect(await status(put('2', parts[1], 'bike'))).toBe(200);
		expect(await status(put('3', parts[2], 'run'))).toBe(200);
		expect(await status(put('4', parts[2], 'run'))).toBe(400);
		expect(await status(put('0', parts[2], 'run'))).toBe(400);
		const keys = [1, 2, 3].map((s) => fitKey('u1', 'r1', s));
		expect(keys).toEqual([
			'users/u1/races/r1/activity.fit',
			'users/u1/races/r1/activity-2.fit',
			'users/u1/races/r1/activity-3.fit'
		]);
		expect(keys.every((k) => files.objects.has(k))).toBe(true);
		const rows = await db.select().from(t.reviewFile).orderBy(t.reviewFile.slot);
		expect(rows.map((r) => r.sport)).toEqual(['swim', 'bike', 'run']);

		// Download by slot; the page lists all three.
		const got = await fileRoute.GET(ev(new Request(`${url}/file?slot=2`)));
		expect(Buffer.from(await got.arrayBuffer()).equals(Buffer.from(parts[1]))).toBe(true);
		expect(got.headers.get('content-disposition')).toContain('activity-2.fit');
		const page = await loadReviewPage(db, files as never, 'u1', 'r1');
		if (page.locked || !page.result) throw new Error('expected a review');
		expect(page.result.files.map((f) => f.slot)).toEqual([1, 2, 3]);

		// Export holds all three.
		const data = await exportUserData(db as never, files as never, 'u1');
		expect(data.activityFiles.r1.map((f) => f.sport)).toEqual(['swim', 'bike', 'run']);
		expect(
			Buffer.from(data.activityFiles.r1[2].base64!, 'base64').equals(Buffer.from(parts[2]))
		).toBe(true);

		// Removing one keeps the others.
		await fileRoute.DELETE(ev(new Request(`${url}/file?slot=2`, { method: 'DELETE' })));
		expect(files.objects.has(keys[1])).toBe(false);
		expect(files.objects.has(keys[0]) && files.objects.has(keys[2])).toBe(true);
		expect(await status(fileRoute.GET(ev(new Request(`${url}/file?slot=2`))))).toBe(404);

		// Deleting the review removes the rest.
		await reviewRoute.DELETE(ev(new Request(url, { method: 'DELETE' })));
		expect(keys.some((k) => files.objects.has(k))).toBe(false);
		expect(await db.select().from(t.reviewFile)).toHaveLength(0);
	});

	it('race and account deletion remove every slot', async () => {
		await reviewRoute.PUT(ev(putReview()));
		for (const slot of [1, 2, 3])
			await fileRoute.PUT(
				ev(
					new Request(`${url}/file?slot=${slot}`, {
						method: 'PUT',
						headers: { 'content-type': 'application/octet-stream' },
						body: fitBytes as unknown as BodyInit
					})
				)
			);
		const race = (await db.select().from(t.race).where(eq(t.race.id, 'r1')))[0];
		await deleteRace(db as never, files as never, 'u1', race);
		expect([1, 2, 3].some((s) => files.objects.has(fitKey('u1', 'r1', s)))).toBe(false);
		expect(await db.select().from(t.reviewFile)).toHaveLength(0);
	});

	it('access rules apply to the file too', async () => {
		expect(await status(fileRoute.PUT(ev(putFile(fitBytes), { signedIn: false })))).toBe(401);
		expect(await status(fileRoute.PUT(ev(putFile(fitBytes), { raceId: 'r2' })))).toBe(404);
	});

	it('is in the data export, and deleted with the race and with the account', async () => {
		await reviewRoute.PUT(ev(putReview()));
		await fileRoute.PUT(ev(putFile(fitBytes)));
		const data = await exportUserData(db as never, files as never, 'u1');
		expect(data.raceResults).toHaveLength(1);
		const exported = data.activityFiles.r1[0];
		expect(Buffer.from(exported.base64!, 'base64').equals(Buffer.from(fitBytes))).toBe(true);

		await deleteAccountData(db as never, files as never, 'u1');
		expect(files.objects.has(fitKey('u1', 'r1'))).toBe(false);
		expect(await db.select().from(t.raceResult)).toHaveLength(0);
	});

	it('race deletion removes the review row and the file', async () => {
		await reviewRoute.PUT(ev(putReview()));
		await fileRoute.PUT(ev(putFile(fitBytes)));
		const race = (await db.select().from(t.race).where(eq(t.race.id, 'r1')))[0];
		await deleteRace(db as never, files as never, 'u1', race);
		expect(files.objects.has(fitKey('u1', 'r1'))).toBe(false);
		expect(await db.select().from(t.raceResult)).toHaveLength(0);
	});

	it('a new upload replaces the review and drops the old file', async () => {
		await reviewRoute.PUT(ev(putReview()));
		await fileRoute.PUT(ev(putFile(fitBytes)));
		await reviewRoute.PUT(ev(putReview()));
		expect(files.objects.has(fitKey('u1', 'r1'))).toBe(false);
		expect(await db.select().from(t.raceResult)).toHaveLength(1);
	});
});

describe('review page data + calibration', () => {
	beforeEach(() => grant());

	it('page: locked without access, closed before race day, review + suggestions after', async () => {
		await db.delete(t.entitlement);
		expect((await loadReviewPage(db, files as never, 'u1', 'r1')).locked).toBe(true);
		await grant();
		const before = await loadReviewPage(db, files as never, 'u1', 'r1', new Date('2026-06-01'));
		expect(!before.locked && before.open).toBe(false);
		await reviewRoute.PUT(ev(putReview()));
		const after = await loadReviewPage(db, files as never, 'u1', 'r1');
		if (after.locked || !after.result) throw new Error('expected a review');
		expect(after.result.review.headline).toMatch(/^Bike: rode climbs \d+% over cap/);
		// The fixture rode the climbs over the cap and faded: the run blocks get more hold back.
		expect(after.result.calibration.suggestions.map((s) => s.key).sort()).toEqual([
			'bike',
			'runSplit',
			'swim'
		]);
		expect(after.racesCount).toBe(0);
	});

	it('fuel self-report: 409 without review, 400 invalid, 200 stored', async () => {
		const patch = (fuel: unknown) => reviewRoute.PATCH(ev(jsonReq('PATCH', { fuel })));
		const ok = { carbs: 'most', fluid: 'planned', stomach: 'none' };
		expect(await status(patch(ok))).toBe(409);
		await reviewRoute.PUT(ev(putReview()));
		expect(await status(patch({ ...ok, carbs: 'loads' }))).toBe(400);
		expect(await status(patch(ok))).toBe(200);
		const row = (await db.select().from(t.raceResult))[0];
		expect(JSON.parse(row.fuelJson!)).toEqual(ok);
	});

	it('applies only on confirm, recomputed server-side; counts the race once', async () => {
		await reviewRoute.PUT(ev(putReview()));
		const calReq = (keys: unknown) =>
			jsonReq('POST', { keys }, 'http://localhost/api/races/r1/review/calibration');
		expect(await status(calRoute.POST(ev(calReq([]))))).toBe(400);
		expect(await status(calRoute.POST(ev(calReq(['swim']), { signedIn: false })))).toBe(401);
		// Profile unchanged until confirmed.
		let profile = (await db.select().from(t.athleteProfile))[0];
		expect(profile.swimPaceSPer100m).toBe(110);

		const res = await calRoute.POST(ev(calReq(['swim', 'bike', 'run'])));
		const body = await res.json<{
			applied: string[];
			racesCount: number;
			athlete: { swimPaceSPer100m: number; cdaFactor: number };
		}>();
		expect(body.applied.sort()).toEqual(['bike', 'swim']);
		expect(body.racesCount).toBe(1);
		profile = (await db.select().from(t.athleteProfile))[0];
		expect(profile.swimPaceSPer100m).toBeLessThan(110);
		expect(profile.cdaFactor).toBeGreaterThan(1);
		expect(profile.runThresholdSPerKm).toBe(265);
		expect(body.athlete.swimPaceSPer100m).toBe(profile.swimPaceSPer100m);

		// Again: same numbers, still one race.
		const again = await (
			await calRoute.POST(ev(calReq(['swim', 'bike'])))
		).json<{
			racesCount: number;
		}>();
		expect(again.racesCount).toBe(1);
		expect((await db.select().from(t.athleteProfile))[0]).toEqual({
			...profile,
			updatedAt: expect.any(Number) as number
		});

		const me = await (
			await profileRoute.GET(ev(new Request('http://localhost/api/me/profile')))
		).json<{ profile: { inputs: { cdaFactor?: number } } }>();
		expect(me.profile.inputs.cdaFactor).toBe(profile.cdaFactor);
	});

	it('fuel self-report and FTP estimate reach the profile only on confirm', async () => {
		// The plan was made without an FTP; the race file has power.
		await db.update(t.plan).set({
			inputsJson: JSON.stringify({
				setup: mockupSetup,
				athlete: { ...mockupAthlete, ftpW: null }
			})
		});
		await db.update(t.athleteProfile).set({ ftpW: null });
		await reviewRoute.PUT(ev(putReview()));
		await reviewRoute.PATCH(
			ev(jsonReq('PATCH', { fuel: { carbs: 'all', fluid: 'planned', stomach: 'bad' } }))
		);
		const page = await loadReviewPage(db, files as never, 'u1', 'r1');
		if (page.locked || !page.result) throw new Error('expected a review');
		const keys = page.result.calibration.suggestions.map((s) => s.key);
		expect(keys).toEqual(expect.arrayContaining(['carbs', 'ftp']));
		const ftp = page.result.calibration.suggestions.find((s) => s.key === 'ftp')!;
		expect(ftp.from).toBeNull();
		expect(ftp.reason).toMatch(/^Estimate:/);
		expect((await db.select().from(t.athleteProfile))[0].carbsFactor).toBeNull();

		const calReq = (k: string[]) =>
			jsonReq('POST', { keys: k }, 'http://localhost/api/races/r1/review/calibration');
		const res = await calRoute.POST(ev(calReq(['carbs', 'ftp'])));
		const body = await res.json<{ applied: string[]; athlete: { ftpW: number | null } }>();
		expect(body.applied.sort()).toEqual(['carbs', 'ftp']);
		const profile = (await db.select().from(t.athleteProfile))[0];
		expect(profile.carbsFactor).toBe(0.9);
		expect(profile.ftpW).toBe(ftp.to);
		const me = await (
			await profileRoute.GET(ev(new Request('http://localhost/api/me/profile')))
		).json<{ profile: { inputs: { carbsFactor?: number; ftpW: number | null } } }>();
		expect(me.profile.inputs.carbsFactor).toBe(0.9);

		// An FTP entered since then is never replaced by the estimate.
		await db.update(t.athleteProfile).set({ ftpW: 300 });
		expect(await status(calRoute.POST(ev(calReq(['ftp']))))).toBe(409);
		expect((await db.select().from(t.athleteProfile))[0].ftpW).toBe(300);
	});

	it('DELETE removes the review', async () => {
		await reviewRoute.PUT(ev(putReview()));
		expect(await status(reviewRoute.DELETE(ev(new Request(url, { method: 'DELETE' }))))).toBe(200);
		expect(await db.select().from(t.raceResult)).toHaveLength(0);
	});
});

describe('after the Race Pass ended (lapsed owner)', () => {
	const fileReq = (method: string, body?: Uint8Array) =>
		new Request(`${url}/file`, {
			method,
			headers: { 'content-type': 'application/octet-stream' },
			body: body as unknown as BodyInit
		});

	beforeEach(async () => {
		await grant();
		await reviewRoute.PUT(ev(putReview()));
		await fileRoute.PUT(ev(fileReq('PUT', fitBytes)));
		await db.update(t.entitlement).set({ status: 'refunded' });
	});

	it('can still read, download and delete their own data, but not create or change it', async () => {
		const got = await reviewRoute.GET(ev(new Request(url)));
		expect(got.status).toBe(200);
		expect(await got.json()).toMatchObject({ fileName: 'race.fit', hasFile: true });
		expect(await status(fileRoute.GET(ev(new Request(`${url}/file`))))).toBe(200);

		expect(await status(reviewRoute.PUT(ev(putReview())))).toBe(403);
		expect(await status(fileRoute.PUT(ev(fileReq('PUT', fitBytes))))).toBe(403);
		expect(await status(reviewRoute.PATCH(ev(jsonReq('PATCH', { fuel: {} }))))).toBe(403);

		const page = await loadReviewPage(db, files as never, 'u1', 'r1');
		expect(page).toMatchObject({ locked: true, saved: { hasFile: true, fileName: 'race.fit' } });

		expect(await status(fileRoute.DELETE(ev(fileReq('DELETE'))))).toBe(200);
		expect(files.objects.has(fitKey('u1', 'r1'))).toBe(false);
		expect(await status(reviewRoute.DELETE(ev(new Request(url, { method: 'DELETE' }))))).toBe(200);
		expect(await db.select().from(t.raceResult)).toHaveLength(0);
		expect(await status(reviewRoute.GET(ev(new Request(url))))).toBe(404);
	});

	it('stays owner-only: another user gets 404 for every method', async () => {
		const other = (r: Request) =>
			({
				request: r,
				url: new URL(r.url),
				locals: { user: { ...user, id: 'u2' }, session: null },
				params: { id: 'r1' }
			}) as never;
		expect(await status(reviewRoute.GET(other(new Request(url))))).toBe(404);
		expect(await status(reviewRoute.DELETE(other(new Request(url, { method: 'DELETE' }))))).toBe(
			404
		);
		expect(await status(fileRoute.GET(other(new Request(`${url}/file`))))).toBe(404);
		expect(await status(fileRoute.DELETE(other(fileReq('DELETE'))))).toBe(404);
		expect(await db.select().from(t.raceResult)).toHaveLength(1);
	});
});

describe('account deletion', () => {
	beforeEach(async () => {
		await db.insert(t.entitlement).values([
			{
				id: 'e1',
				userId: 'u1',
				kind: 'race_pass',
				raceId: 'r1',
				stripeCheckoutSessionId: 'cs_test_paid',
				status: 'active',
				amountTotal: 1900,
				currency: 'eur',
				createdAt: 123
			},
			{
				id: 'e2',
				userId: 'u2',
				kind: 'season_pass',
				stripeCheckoutSessionId: 'cs_test_other',
				status: 'active',
				createdAt: 5
			}
		]);
		await db.insert(t.verification).values([
			{
				id: 'v1',
				identifier: 'magic-token-1',
				value: JSON.stringify({ type: 'magic-link', email: 'U1@example.com' }),
				expiresAt: new Date(Date.now() + 60_000)
			},
			{
				id: 'v2',
				identifier: 'magic-token-2',
				value: JSON.stringify({ type: 'magic-link', email: 'u2@example.com' }),
				expiresAt: new Date(Date.now() + 60_000)
			},
			{ id: 'v3', identifier: 'not-json', value: 'plain', expiresAt: new Date(0) }
		]);
		await files.put('users/u1/courses/x.gpx', '<gpx/>');
		await files.put('users/u2/courses/y.gpx', '<gpx/>');
	});

	it('removes rows and files, keeps an anonymised purchase record, removes pending magic links', async () => {
		await deleteAccountData(db as never, files as never, 'u1');
		expect(await db.select().from(t.user).where(eq(t.user.id, 'u1'))).toHaveLength(0);
		expect(await db.select().from(t.entitlement)).toHaveLength(1);
		expect(await db.select().from(t.purchaseRecord)).toEqual([
			{
				stripeCheckoutSessionId: 'cs_test_paid',
				kind: 'race_pass',
				amountTotal: 1900,
				currency: 'eur',
				status: 'active',
				purchasedAt: 123,
				accountDeletedAt: expect.any(Number) as number
			}
		]);
		expect((await db.select().from(t.verification)).map((v) => v.id).sort()).toEqual(['v2', 'v3']);
		expect(files.objects.has('users/u1/courses/x.gpx')).toBe(false);
		expect(files.objects.has('users/u2/courses/y.gpx')).toBe(true);
	});

	it('a later refund still matches the anonymised record', async () => {
		const { markSessionRefunded } = await import('./payments');
		await deleteAccountData(db as never, files as never, 'u1');
		expect(await markSessionRefunded(db, 'cs_test_paid')).toBe(1);
		expect((await db.select().from(t.purchaseRecord))[0].status).toBe('refunded');
	});

	it('deletes D1 rows first: an R2 failure is logged without PII and does not undo it', async () => {
		const logged: string[] = [];
		vi.spyOn(console, 'error').mockImplementation((m: string) => void logged.push(m));
		files.list = () => Promise.reject(new Error('R2 down for u1@example.com'));
		await deleteAccountData(db as never, files as never, 'u1');
		expect(await db.select().from(t.user).where(eq(t.user.id, 'u1'))).toHaveLength(0);
		expect(logged.join('\n')).toContain('account_files_delete_failed');
		expect(logged.join('\n')).not.toContain('u1@example.com');
	});

	it('a D1 failure leaves files untouched', async () => {
		(db as unknown as { batch: () => Promise<never> }).batch = () =>
			Promise.reject(new Error('D1 down'));
		await expect(deleteAccountData(db as never, files as never, 'u1')).rejects.toThrow('D1 down');
		expect(files.objects.has('users/u1/courses/x.gpx')).toBe(true);
	});
});
