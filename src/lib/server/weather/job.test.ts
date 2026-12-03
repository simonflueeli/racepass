import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { and, desc, eq } from 'drizzle-orm';
import { analyzeCourse, parseGpx, predict, standardDistances } from '#lib/engine/index.ts';
import type { Course, RacePlan } from '#lib/engine-client.ts';
import type { RaceWeather } from '#lib/weather.ts';
import type { D1Db, Db } from '../db/index.ts';
import * as t from '../db/schema.ts';
import type { EmailMessage } from '../email.ts';
import { getFullPlan } from '../plans.ts';
import { patchRace, profileKey, type PlanInputs } from '../races.ts';
import { createTestDb, seedUser } from '../testing/db.ts';
import { verifyUnsubscribeToken } from '../unsubscribe.ts';
import { fixtureFetch, type FixtureName } from './fixtures.ts';
import { runWeatherJob, type WeatherJobDeps } from './job.ts';
import { loadWeatherView } from './view.ts';

const course: Course = analyzeCourse(
	parseGpx(readFileSync('tests/fixtures/bike-70.3-2loops.gpx', 'utf8'))
);
const athlete = {
	swimPaceSPer100m: 110,
	ftpW: 280,
	position: 'tt' as const,
	runThresholdSPerKm: 265,
	weightKg: 74,
	sweatLPerH: 0.9,
	salty: false
};
const setup = {
	distanceType: '70.3' as const,
	...standardDistances('70.3')!,
	startTime: '07:00',
	goal: { type: 'finish_strong' as const }
};

const DAY = 24 * 3600 * 1000;
/** Wednesday 9 June 2027, 12:00 UTC. */
const NOW = Date.parse('2027-06-09T12:00:00Z');
const SECRET = 'test-secret';

function memoryFiles(objects: Record<string, string>) {
	return {
		get: (key: string) =>
			Promise.resolve(
				key in objects ? { json: () => Promise.resolve(JSON.parse(objects[key])) } : null
			),
		put: (key: string, body: string) => {
			objects[key] = body;
			return Promise.resolve();
		}
	} as unknown as R2Bucket;
}

async function addRace(
	db: Db,
	objects: Record<string, string>,
	o: { id: string; userId?: string; date: string; lat?: number; lon?: number }
) {
	const userId = o.userId ?? 'u1';
	const courseId = `c-${o.id}`;
	await db.insert(t.course).values({
		id: courseId,
		userId,
		sport: 'bike',
		r2GpxKey: 'k.gpx',
		r2ProfileKey: 'k.json',
		distanceM: course.distanceM,
		gainM: course.gainM,
		loops: course.loops,
		startLat: o.lat ?? 47.22674,
		startLon: o.lon ?? 8.81826,
		bbox: '[0,0,0,0]',
		createdAt: 1
	});
	await db.insert(t.race).values({
		id: o.id,
		userId,
		name: `Race ${o.id}`,
		distanceType: '70.3',
		date: o.date,
		startTime: '07:00',
		timezone: 'Europe/Zurich',
		bikeCourseId: courseId,
		goalType: 'finish_strong',
		createdAt: 1,
		updatedAt: 1
	});
	const inputs: PlanInputs = { setup, athlete };
	await db.insert(t.plan).values({
		id: `p-${o.id}`,
		raceId: o.id,
		version: 1,
		engineVersion: '1.1.0',
		inputsJson: JSON.stringify(inputs),
		outputJson: JSON.stringify(predict(course, setup, athlete)),
		createdAt: 1
	});
	objects[profileKey(userId, courseId)] = JSON.stringify(course);
}

const grant = (db: Db, raceId: string, userId = 'u1') =>
	db.insert(t.entitlement).values({
		id: `e-${raceId}`,
		userId,
		kind: 'race_pass',
		raceId,
		status: 'active',
		createdAt: 1
	});

let db: Db;
let objects: Record<string, string>;
let sent: EmailMessage[];

function deps(over: Partial<WeatherJobDeps> & { fixture?: FixtureName } = {}): WeatherJobDeps {
	const now = over.now ?? NOW;
	return {
		db,
		files: memoryFiles(objects),
		origin: 'https://pacecard.test',
		secret: SECRET,
		userAgent: 'Pacecard/1.0 https://pacecard.test',
		send: (m) => {
			sent.push(m);
			return Promise.resolve();
		},
		fetchFn: vi.fn(fixtureFetch(over.fixture ?? 'hot-windy', now)),
		now,
		...over
	};
}

const plans = (raceId: string) =>
	db.select().from(t.plan).where(eq(t.plan.raceId, raceId)).orderBy(desc(t.plan.version)).all();

beforeEach(async () => {
	db = createTestDb();
	objects = {};
	sent = [];
	await seedUser(db, 'u1');
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('weather job: free user', () => {
	it('stores the forecast prediction, finish delta only, and emails once', async () => {
		await addRace(db, objects, { id: 'r1', date: '2027-06-14' });
		const res = await runWeatherJob(deps());
		expect(res.races).toEqual([{ raceId: 'r1', outcome: 'applied', email: 'sent' }]);
		expect(res.plansUpdated).toBe(1);

		const [latest, first] = await plans('r1');
		expect(latest.version).toBe(2);
		// Free: never a full plan in storage.
		expect(latest.outputJson).not.toContain('"fuel"');
		const inputs = JSON.parse(latest.inputsJson) as PlanInputs;
		expect(inputs.setup.conditions!.tempC).toBeGreaterThan(23);
		expect(inputs.setup.conditions!.runTempC).toBeGreaterThan(27);
		expect(inputs.setup.conditions!.windMS).toBe(8);
		const total = (json: string) => (JSON.parse(json) as { totalS: number }).totalS;
		expect(total(latest.outputJson)).toBeGreaterThan(total(first.outputJson));

		const view = (await loadWeatherView(db, 'r1', false, NOW))!;
		expect(view.applied).toBe(true);
		expect(view.delta!.finishS).toBeGreaterThan(0);
		expect(view.delta!.fluidMlPerH).toBeNull();
		expect(view.delta!.carbsGPerH).toBeNull();

		expect(sent).toHaveLength(1);
		expect(sent[0].to).toBe('u1@example.com');
		expect(sent[0].subject).toMatch(/^Race-week forecast for Race r1: \d+ °C, 29 km\/h from SW$/);
		expect(sent[0].text).toContain('Finish: +');
		expect(sent[0].text).not.toMatch(/Fluid|Carbs/);
		expect(sent[0].text).toContain('Race Pass');
	});
});

describe('weather job: paid user', () => {
	it('stores the full plan with forecast conditions; fluid and finish deltas', async () => {
		await addRace(db, objects, { id: 'r1', date: '2027-06-14' });
		await grant(db, 'r1');
		await runWeatherJob(deps());

		const [latest] = await plans('r1');
		const plan = JSON.parse(latest.outputJson) as RacePlan;
		expect(plan.fuel.fluidMlPerH).toBe(800);
		expect(JSON.parse(latest.weatherJson!) as RaceWeather).toMatchObject({ bike: { windMS: 8 } });

		const view = (await loadWeatherView(db, 'r1', true, NOW))!;
		expect(view.delta).toMatchObject({ fluidMlPerH: 100 });
		expect(view.delta!.finishS).toBeGreaterThan(120);
		// The same stored row seen as free (e.g. after a refund) hides the paid deltas.
		expect((await loadWeatherView(db, 'r1', false, NOW))!.delta!.fluidMlPerH).toBeNull();

		// getFullPlan serves the stored forecast plan as is.
		const full = await getFullPlan(db, memoryFiles(objects), 'u1', 'r1');
		if (full.locked) throw new Error('expected full plan');
		expect(full.planVersion).toBe(2);
		expect(full.plan.fuel.fluidMlPerH).toBe(800);

		expect(sent[0].text).toContain('Fluid: +100 ml/h');
		expect(sent[0].text).toContain('We updated your race plan for the forecast');
		const unsub = /Stop weather emails: (\S+)/.exec(sent[0].text)![1];
		const u = new URL(unsub);
		expect(u.origin + u.pathname).toBe('https://pacecard.test/unsubscribe');
		expect(
			await verifyUnsubscribeToken(SECRET, u.searchParams.get('u')!, u.searchParams.get('t')!)
		).toBe(true);
		expect(sent[0].headers!['List-Unsubscribe']).toBe(`<${unsub}>`);
	});

	it('works with the aid-station invalidation: a later free version keeps the conditions', async () => {
		await addRace(db, objects, { id: 'r1', date: '2027-06-14' });
		await grant(db, 'r1');
		await runWeatherJob(deps());
		const d1 = Object.assign(db, {
			batch: async (ops: PromiseLike<unknown>[]) => {
				for (const op of ops) await op;
			}
		}) as unknown as D1Db;
		const race = (await db.select().from(t.race).where(eq(t.race.id, 'r1')).get())!;
		await patchRace(d1, memoryFiles(objects), 'u1', race, {
			aidStations: [{ atM: 20_000, label: 'New', source: 'user' }]
		});
		const [v3] = await plans('r1');
		expect(v3.version).toBe(3);
		expect(v3.outputJson).not.toContain('"fuel"');
		expect(v3.weatherJson).not.toBeNull();
		const full = await getFullPlan(db, memoryFiles(objects), 'u1', 'r1');
		if (full.locked) throw new Error('expected full plan');
		// Rebuilt from the stored inputs, which still carry the forecast.
		expect(full.planVersion).toBe(4);
		expect(full.plan.fuel.fluidMlPerH).toBe(800);
		// Same conditions on the next run: no new version, no email.
		const res = await runWeatherJob(deps({ now: NOW + DAY }));
		expect(res.plansUpdated).toBe(0);
		expect(res.races[0].email).toBeUndefined();
	});
});

describe('weather job: emails', () => {
	it('rate limit: at most one per race per UTC day; material change emails next day', async () => {
		await addRace(db, objects, { id: 'r1', date: '2027-06-14' });
		await grant(db, 'r1');
		expect((await runWeatherJob(deps())).races[0].email).toBe('sent');

		// Forecast swings to mild the same day: new plan version, material change, but rate limited.
		const later = await runWeatherJob(
			deps({ fixture: 'mild', refresh: true, now: NOW + 3600_000 })
		);
		expect(later.plansUpdated).toBe(1);
		expect(later.races[0].email).toBe('rate-limited');
		expect(sent).toHaveLength(1);

		// Next UTC day: the change against the emailed plan is still material → one email.
		const next = await runWeatherJob(deps({ fixture: 'mild', refresh: true, now: NOW + DAY }));
		expect(next.races[0].email).toBe('sent');
		expect(sent).toHaveLength(2);
		expect(sent[1].subject).toBe('Your Race r1 plan changed with the forecast');
		expect(sent[1].text).toContain('since our last email');

		// Same forecast again: nothing new to say.
		const again = await runWeatherJob(deps({ fixture: 'mild', refresh: true, now: NOW + 2 * DAY }));
		expect(again.races[0].email).toBeUndefined();
		const rows = await db
			.select()
			.from(t.weatherEmail)
			.where(eq(t.weatherEmail.raceId, 'r1'))
			.all();
		expect(rows.map((r) => [r.kind, r.day])).toEqual([
			['forecast', '2027-06-09'],
			['change', '2027-06-10']
		]);
	});

	it('small changes do not email', async () => {
		await addRace(db, objects, { id: 'r1', date: '2027-06-14' });
		await runWeatherJob(deps());
		// Same fixture a day later: conditions identical → no new version, no email.
		const res = await runWeatherJob(deps({ refresh: true, now: NOW + DAY }));
		expect(res.races[0].email).toBeUndefined();
		expect(sent).toHaveLength(1);
	});

	it('respects weatherEmails = off (plan still updates); failed sends free the slot', async () => {
		await addRace(db, objects, { id: 'r1', date: '2027-06-14' });
		await db.update(t.user).set({ weatherEmails: false }).where(eq(t.user.id, 'u1'));
		const off = await runWeatherJob(deps());
		expect(off.plansUpdated).toBe(1);
		expect(sent).toHaveLength(0);

		await db.update(t.user).set({ weatherEmails: true }).where(eq(t.user.id, 'u1'));
		const failing = await runWeatherJob(
			deps({ send: () => Promise.reject(new Error('resend down')), now: NOW + 3600_000 })
		);
		expect(failing.races[0].email).toBe('failed');
		expect(await db.select().from(t.weatherEmail).all()).toHaveLength(0);
		expect((await runWeatherJob(deps({ now: NOW + 7200_000 }))).races[0].email).toBe('sent');
	});
});

describe('weather job: windows, cache and MET errors', () => {
	it('outlook 7–10 days out (no plan change, no email); nothing beyond 10 days or after the start', async () => {
		await addRace(db, objects, { id: 'soon', date: '2027-06-17' });
		await addRace(db, objects, { id: 'far', date: '2027-06-21', lat: 46, lon: 7 });
		await addRace(db, objects, { id: 'past', date: '2027-06-08', lat: 45, lon: 6 });
		const d = deps();
		const res = await runWeatherJob(d);
		expect(res.races).toEqual(expect.arrayContaining([{ raceId: 'soon', outcome: 'outlook' }]));
		// 'far' and 'past' are outside the query or the window: no request for their locations.
		expect(res.races.find((r) => r.raceId === 'far')?.outcome ?? 'outside-window').toBe(
			'outside-window'
		);
		expect(res.races.find((r) => r.raceId === 'past')?.outcome ?? 'outside-window').toBe(
			'outside-window'
		);
		expect(d.fetchFn).toHaveBeenCalledTimes(1);
		expect(await plans('soon')).toHaveLength(1);
		const view = (await loadWeatherView(db, 'soon', true, NOW))!;
		expect(view.applied).toBe(false);
		expect(view.delta).toBeNull();
		expect(sent).toHaveLength(0);
	});

	it('one request per location per run; cached until Expires; If-Modified-Since afterwards', async () => {
		await addRace(db, objects, { id: 'a', date: '2027-06-14' });
		await addRace(db, objects, { id: 'b', userId: 'u1', date: '2027-06-13', lat: 47.226741 });
		const first = deps();
		const r1 = await runWeatherJob(first);
		expect(r1.fetches).toBe(1);
		expect(first.fetchFn).toHaveBeenCalledTimes(1);

		const cachedRun = deps({ now: NOW + 10 * 60 * 1000 });
		const r2 = await runWeatherJob(cachedRun);
		expect(r2.fetches).toBe(0);
		expect(cachedRun.fetchFn).not.toHaveBeenCalled();

		const notModified = vi.fn().mockResolvedValue(new Response(null, { status: 304 }));
		const r3 = await runWeatherJob(deps({ now: NOW + 6 * 3600_000, fetchFn: notModified }));
		expect(r3.fetches).toBe(1);
		const init = notModified.mock.calls[0][1] as RequestInit;
		expect((init.headers as Record<string, string>)['if-modified-since']).toBeTruthy();
		expect(r3.races.every((r) => r.outcome === 'applied')).toBe(true);
	});

	it('429 stops asking MET for the rest of the run; 5xx falls back to the cached forecast', async () => {
		await addRace(db, objects, { id: 'a', date: '2027-06-14', lat: 47 });
		await addRace(db, objects, { id: 'b', date: '2027-06-14', lat: 48 });
		const throttled = vi.fn().mockResolvedValue(new Response(null, { status: 429 }));
		const res = await runWeatherJob(deps({ fetchFn: throttled }));
		expect(res.throttled).toBe(true);
		expect(throttled).toHaveBeenCalledTimes(1);
		expect(res.races.map((r) => r.outcome)).toEqual(['no-forecast', 'no-forecast']);

		await runWeatherJob(deps());
		const down = vi.fn().mockResolvedValue(new Response('oops', { status: 503 }));
		const later = await runWeatherJob(deps({ now: NOW + 6 * 3600_000, fetchFn: down }));
		expect(later.races.map((r) => r.outcome)).toEqual(['applied', 'applied']);
	});

	it('raceIds limits the run (dev endpoint)', async () => {
		await addRace(db, objects, { id: 'a', date: '2027-06-14' });
		await addRace(db, objects, { id: 'b', date: '2027-06-14' });
		const res = await runWeatherJob(deps({ raceIds: ['b'] }));
		expect(res.races.map((r) => r.raceId)).toEqual(['b']);
		const checks = await db
			.select()
			.from(t.weatherCheck)
			.where(and(eq(t.weatherCheck.raceId, 'a')))
			.all();
		expect(checks).toHaveLength(0);
	});
});

describe('weather job: caps', () => {
	it('processes paid races first, then by date, and leaves the rest for the next run', async () => {
		await seedUser(db, 'u2');
		// Free races on earlier dates would starve the paid one without the ordering.
		await addRace(db, objects, { id: 'free1', date: '2027-06-10' });
		await addRace(db, objects, { id: 'free2', date: '2027-06-11', userId: 'u2' });
		await addRace(db, objects, { id: 'paid', date: '2027-06-14' });
		await grant(db, 'paid');
		const res = await runWeatherJob(deps({ maxRaces: 2 }));
		expect(res.races.map((r) => r.raceId)).toEqual(['paid', 'free1']);
		expect(res.skippedRaces).toBe(1);
		expect(res.budgetStop).toBe(false);
	});

	it('stops near the subrequest budget', async () => {
		for (const id of ['a', 'b', 'c']) await addRace(db, objects, { id, date: '2027-06-14' });
		const res = await runWeatherJob(deps({ subrequestBudget: 40 }));
		expect(res.races.length).toBeLessThan(3);
		expect(res.skippedRaces).toBe(3 - res.races.length);
		expect(res.budgetStop).toBe(true);
	});

	it('makes no MET request beyond the location cap, using cached data only', async () => {
		await addRace(db, objects, { id: 'a', date: '2027-06-14', lat: 47.1 });
		await addRace(db, objects, { id: 'b', date: '2027-06-14', lat: 48.1 });
		const res = await runWeatherJob(deps({ maxLocations: 1 }));
		expect(res.fetches).toBe(1);
		expect(res.skippedLocations).toBe(1);
		expect(res.races.find((r) => r.raceId === 'b')!.outcome).toBe('no-forecast');
	});
});

describe('weather job: no public origin', () => {
	it('still applies the forecast but sends no email and claims no slot', async () => {
		await addRace(db, objects, { id: 'r1', date: '2027-06-14' });
		const res = await runWeatherJob(deps({ emailsEnabled: false }));
		expect(res.races).toEqual([{ raceId: 'r1', outcome: 'applied' }]);
		expect(res.plansUpdated).toBe(1);
		expect(sent).toHaveLength(0);
		expect(await db.select().from(t.weatherEmail)).toHaveLength(0);
	});
});
