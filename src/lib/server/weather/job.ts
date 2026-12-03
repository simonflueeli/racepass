/**
 * Race-week weather job (M6), run by the Cron Trigger (every 6 h) and by the dev endpoint.
 * For each active race starting within 10 days: forecast for the bike course start (cached per
 * location), race-window conditions, a `weather_check` row; from 7 days out the forecast is
 * applied (new plan version when conditions moved) and emails go out (first forecast, then
 * material changes; at most one per race per UTC day).
 *
 * Paid/free split: with access the stored plan is the full plan with forecast conditions; without
 * it only the free prediction is stored and only the finish delta is shown or emailed.
 */
import { and, asc, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import type { Db } from '../db/index.ts';
import * as t from '../db/schema.ts';
import type { EmailMessage } from '../email.ts';
import { hasRaceAccess } from '../entitlements.ts';
import { ensureRaceTimezone } from '../race-timezone.ts';
import { aidStationsFor, profileKey, readCourse, type PlanInputs } from '../races.ts';
import { unsubscribeUrl } from '../unsubscribe.ts';
import { weatherEmailContent } from './email.ts';
import { storedLocale } from '#lib/i18n/resolve.ts';
import { fetchLocationforecast, locationKey, roundCoord } from './met.ts';
import {
	conditionsChanged,
	inApplyWindow,
	inLookahead,
	isMaterialChange,
	planDelta
} from './rules.ts';
import { deriveRaceWeather, legTimes, toConditions, windowPoints } from './window.ts';
import { ENGINE_VERSION } from '#lib/engine/index.ts';
import {
	buildPlan,
	predict,
	type Prediction,
	type RacePlan,
	type RaceSetup
} from '#lib/engine-client.ts';
import type { Forecast, PlanDelta, RaceWeather } from '#lib/weather.ts';
import { zonedTimeToUtc } from '#lib/zone-date.ts';

const DAY_MS = 24 * 3600 * 1000;

/** Per-run caps so one run stays within the Worker's subrequest budget (D1, R2 and MET calls). */
export const MAX_RACES_PER_RUN = 200;
export const MAX_LOCATIONS_PER_RUN = 50;
/** Candidate rows read from D1 before ordering (paid first, then by date). */
const MAX_CANDIDATES = 1000;
/** Default budget: below the 1000 subrequests of the paid Workers plan, with headroom. */
export const DEFAULT_SUBREQUEST_BUDGET = 900;
/** Rough subrequests of one race (queries, R2 reads, writes, email) and of one MET fetch + cache write. */
const RACE_COST = 15;
const FETCH_COST = 3;

export interface WeatherJobDeps {
	db: Db;
	files: R2Bucket;
	/** Public site origin for links in emails. */
	origin: string;
	/** Signs unsubscribe links (BETTER_AUTH_SECRET). */
	secret: string;
	userAgent: string;
	send: (msg: EmailMessage, raceUrl: string) => Promise<void>;
	/** Injected in tests and by the dev endpoint (fixture); defaults to global fetch. */
	fetchFn?: typeof fetch;
	now?: number;
	/** Only these races (dev endpoint). */
	raceIds?: string[];
	/** Ignore a fresh cache entry and fetch again (dev endpoint with a fixture). */
	refresh?: boolean;
	/** Estimated subrequests the run may use before it stops (default 900). */
	subrequestBudget?: number;
	/** False when the public origin is unknown (no BETTER_AUTH_URL): the forecast still runs, no emails. */
	emailsEnabled?: boolean;
	maxRaces?: number;
	maxLocations?: number;
}

export type RaceOutcome =
	'outside-window' | 'no-start' | 'no-forecast' | 'not-covered' | 'outlook' | 'applied' | 'error';

export interface WeatherJobResult {
	races: { raceId: string; outcome: RaceOutcome; email?: 'sent' | 'rate-limited' | 'failed' }[];
	fetches: number;
	throttled: boolean;
	plansUpdated: number;
	emailsSent: number;
	/** Races left for the next run because of the race cap or the subrequest budget. */
	skippedRaces: number;
	/** Locations served from the D1 cache only because the per-run location cap was reached. */
	skippedLocations: number;
	/** True when the run stopped early near the subrequest budget. */
	budgetStop: boolean;
	/** Estimated subrequests this run used (the next cron job gets the rest of the budget). */
	subrequestsUsed: number;
}

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

type Output = Prediction | RacePlan;

export async function runWeatherJob(deps: WeatherJobDeps): Promise<WeatherJobResult> {
	const { db } = deps;
	const now = deps.now ?? Date.now();
	const result: WeatherJobResult = {
		races: [],
		fetches: 0,
		throttled: false,
		plansUpdated: 0,
		emailsSent: 0,
		skippedRaces: 0,
		skippedLocations: 0,
		budgetStop: false,
		subrequestsUsed: 1
	};

	// Race dates are local; ±1 day around the UTC range covers every zone, refined per race below.
	const filters = [
		eq(t.race.status, 'active'),
		gte(t.race.date, utcDay(now - DAY_MS)),
		lte(t.race.date, utcDay(now + 11 * DAY_MS))
	];
	if (deps.raceIds) {
		if (!deps.raceIds.length) return result;
		filters.push(inArray(t.race.id, deps.raceIds));
	}
	const candidates = await db
		.select()
		.from(t.race)
		.where(and(...filters))
		.orderBy(asc(t.race.date), asc(t.race.id))
		.limit(MAX_CANDIDATES)
		.all();

	// Paid races first (earliest race first within each group): free users keep their forecast
	// card but can never starve paid ones when the caps bite.
	const paid = await paidAccess(db, now);
	const isPaid = (r: RaceRow) => paid.users.has(r.userId) || paid.races.has(r.id);
	const races = [...candidates.filter(isPaid), ...candidates.filter((r) => !isPaid(r))];
	const maxRaces = deps.maxRaces ?? MAX_RACES_PER_RUN;
	const maxLocations = deps.maxLocations ?? MAX_LOCATIONS_PER_RUN;
	const budget = deps.subrequestBudget ?? DEFAULT_SUBREQUEST_BUDGET;

	const forecasts = new Map<string, Forecast | null>();
	const getForecast = async (lat: number, lon: number) => {
		const key = locationKey(lat, lon);
		if (!forecasts.has(key)) {
			// Beyond the location cap only the D1 cache is read; no MET request.
			const allowFetch = forecasts.size < maxLocations;
			if (!allowFetch) result.skippedLocations++;
			forecasts.set(key, await loadForecast(deps, key, lat, lon, now, result, allowFetch));
		}
		return forecasts.get(key) ?? null;
	};

	let processed = 0;
	for (const row of races) {
		const used = 2 + processed * RACE_COST + result.fetches * FETCH_COST;
		if (processed >= maxRaces || used + RACE_COST > budget) {
			result.budgetStop = processed < maxRaces;
			result.skippedRaces = races.length - processed;
			break;
		}
		processed++;
		try {
			const outcome = await processRace(deps, row, now, getForecast, result);
			result.races.push({ raceId: row.id, ...outcome });
		} catch (e) {
			console.error(
				JSON.stringify({
					event: 'weather_race_failed',
					raceId: row.id,
					message: e instanceof Error ? e.message : String(e)
				})
			);
			result.races.push({ raceId: row.id, outcome: 'error' });
		}
	}
	result.subrequestsUsed = 2 + processed * RACE_COST + result.fetches * FETCH_COST;
	console.log(
		JSON.stringify({
			event: 'weather_job_summary',
			candidates: candidates.length,
			processed,
			skippedRaces: result.skippedRaces,
			locations: forecasts.size,
			skippedLocations: result.skippedLocations,
			fetches: result.fetches,
			budgetStop: result.budgetStop,
			plansUpdated: result.plansUpdated,
			emailsSent: result.emailsSent
		})
	);
	return result;
}

/** Users with an active Season Pass and races with an active Race Pass (one query). */
export async function paidAccess(db: Db, now: number) {
	const rows = await db
		.select({
			userId: t.entitlement.userId,
			kind: t.entitlement.kind,
			raceId: t.entitlement.raceId,
			validUntil: t.entitlement.validUntil
		})
		.from(t.entitlement)
		.where(eq(t.entitlement.status, 'active'))
		.all();
	const users = new Set<string>();
	const races = new Set<string>();
	for (const r of rows) {
		if (r.kind === 'season_pass' && (r.validUntil ?? 0) > now) users.add(r.userId);
		if (r.kind === 'race_pass' && r.raceId) races.add(r.raceId);
	}
	return { users, races };
}

/** Cached forecast when fresh; otherwise ask MET (conditional request) and update the cache. */
async function loadForecast(
	deps: WeatherJobDeps,
	key: string,
	lat: number,
	lon: number,
	now: number,
	result: WeatherJobResult,
	allowFetch = true
): Promise<Forecast | null> {
	const { db } = deps;
	const cached = await db
		.select()
		.from(t.weatherForecast)
		.where(eq(t.weatherForecast.locationKey, key))
		.get();
	const cachedForecast = cached ? (JSON.parse(cached.forecastJson) as Forecast) : null;
	if (cached && cached.expiresAt > now && !deps.refresh) return cachedForecast;
	if (result.throttled || !allowFetch) return cachedForecast;

	result.fetches++;
	const out = await fetchLocationforecast({
		lat,
		lon,
		userAgent: deps.userAgent,
		cached: cached ? { lastModified: cached.lastModified } : null,
		fetchFn: deps.fetchFn,
		now
	});
	if (out.kind === 'fresh') {
		const values = {
			locationKey: key,
			lat: roundCoord(lat),
			lon: roundCoord(lon),
			fetchedAt: now,
			expiresAt: out.expiresAt,
			lastModified: out.lastModified,
			forecastJson: JSON.stringify(out.forecast)
		};
		await db
			.insert(t.weatherForecast)
			.values(values)
			.onConflictDoUpdate({ target: t.weatherForecast.locationKey, set: values });
		return out.forecast;
	}
	if (out.kind === 'not-modified') {
		if (cached) {
			await db
				.update(t.weatherForecast)
				.set({ expiresAt: out.expiresAt, lastModified: out.lastModified, fetchedAt: now })
				.where(eq(t.weatherForecast.locationKey, key));
		}
		return cachedForecast;
	}
	if (out.kind === 'throttled') {
		result.throttled = true;
		console.warn(JSON.stringify({ event: 'weather_throttled', retryAfterS: out.retryAfterS }));
		return cachedForecast;
	}
	console.warn(
		JSON.stringify({ event: 'weather_fetch_failed', status: out.status, message: out.message })
	);
	// Stale data beats none; the next run tries again.
	return cachedForecast;
}

type RaceRow = typeof t.race.$inferSelect;

async function processRace(
	deps: WeatherJobDeps,
	raw: RaceRow,
	now: number,
	getForecast: (lat: number, lon: number) => Promise<Forecast | null>,
	result: WeatherJobResult
): Promise<Omit<WeatherJobResult['races'][number], 'raceId'>> {
	const { db } = deps;
	const race = await ensureRaceTimezone(db, raw);
	const startMs = race.date ? zonedTimeToUtc(race.date, race.startTime, race.timezone) : null;
	if (startMs === null) return { outcome: 'no-start' };
	if (!inLookahead(startMs, now)) return { outcome: 'outside-window' };

	const course = await db
		.select({ lat: t.course.startLat, lon: t.course.startLon })
		.from(t.course)
		.where(eq(t.course.id, race.bikeCourseId))
		.get();
	if (!course) return { outcome: 'no-start' };
	const latest = await db
		.select()
		.from(t.plan)
		.where(eq(t.plan.raceId, race.id))
		.orderBy(desc(t.plan.version))
		.limit(1)
		.get();
	if (!latest) return { outcome: 'no-start' };

	const forecast = await getForecast(course.lat, course.lon);
	if (!forecast) return { outcome: 'no-forecast' };
	const latestOut = JSON.parse(latest.outputJson) as Output;
	const weather = deriveRaceWeather(forecast, startMs, legTimes(latestOut));
	if (!weather) return { outcome: 'not-covered' };

	const record = (v: { changed: boolean; planVersion: number; delta: PlanDelta | null }) =>
		db.insert(t.weatherCheck).values({
			id: crypto.randomUUID(),
			raceId: race.id,
			fetchedAt: now,
			forecastJson: JSON.stringify(windowPoints(forecast, weather)),
			changedTargets: v.changed,
			conditionsJson: JSON.stringify(weather),
			planVersion: v.planVersion,
			deltaJson: v.delta ? JSON.stringify(v.delta) : null
		});

	if (!inApplyWindow(startMs, now)) {
		// Early outlook (7–10 days): shown, not applied, no email.
		await record({ changed: false, planVersion: latest.version, delta: null });
		return { outcome: 'outlook' };
	}

	const paid = await hasRaceAccess(db, race.userId, race.id, now);
	const inputs = JSON.parse(latest.inputsJson) as PlanInputs;
	const bike = await readCourse(deps.files, profileKey(race.userId, race.bikeCourseId));
	if (!bike) throw new Error('Stored course is missing');
	bike.aidStations = await aidStationsFor(db, race.bikeCourseId);
	const run = race.runCourseId
		? await readCourse(deps.files, profileKey(race.userId, race.runCourseId))
		: null;
	const compute = (setup: RaceSetup): Output =>
		paid
			? buildPlan(bike, setup, inputs.athlete, run ?? undefined)
			: predict(bike, setup, inputs.athlete, run ?? undefined);

	const conditions = toConditions(weather);
	let planVersion = latest.version;
	let changed = false;
	let setup = inputs.setup;
	if (conditionsChanged(inputs.setup.conditions, conditions)) {
		setup = { ...inputs.setup, conditions };
		const output = compute(setup);
		const next: PlanInputs = { ...inputs, setup };
		const inserted = await db
			.insert(t.plan)
			.values({
				id: crypto.randomUUID(),
				raceId: race.id,
				version: latest.version + 1,
				engineVersion: output.engineVersion || ENGINE_VERSION,
				inputsJson: JSON.stringify(next),
				weatherJson: JSON.stringify(weather),
				outputJson: JSON.stringify(output),
				createdAt: now
			})
			.onConflictDoNothing()
			.returning({ version: t.plan.version });
		if (inserted.length) {
			planVersion = latest.version + 1;
			changed = true;
			result.plansUpdated++;
		}
	}
	const current = compute(setup);
	const withoutForecast = { ...setup };
	delete withoutForecast.conditions;
	const delta = planDelta(compute(withoutForecast), current, paid);
	await record({ changed, planVersion, delta });

	const email = await maybeEmail(deps, race, { weather, current, delta, paid, planVersion, now });
	if (email === 'sent') result.emailsSent++;
	return { outcome: 'applied', ...(email ? { email } : {}) };
}

/** First forecast email, then "plan changed" emails; one per race per UTC day at most. */
async function maybeEmail(
	deps: WeatherJobDeps,
	race: RaceRow,
	s: {
		weather: RaceWeather;
		current: Output;
		delta: PlanDelta;
		paid: boolean;
		planVersion: number;
		now: number;
	}
): Promise<'sent' | 'rate-limited' | 'failed' | undefined> {
	const { db } = deps;
	if (deps.emailsEnabled === false) return undefined;
	const user = await db
		.select({ email: t.user.email, weatherEmails: t.user.weatherEmails, locale: t.user.locale })
		.from(t.user)
		.where(eq(t.user.id, race.userId))
		.get();
	if (!user?.weatherEmails) return undefined;

	const last = await db
		.select()
		.from(t.weatherEmail)
		.where(eq(t.weatherEmail.raceId, race.id))
		.orderBy(desc(t.weatherEmail.sentAt))
		.limit(1)
		.get();
	let kind: 'forecast' | 'change';
	let delta: PlanDelta;
	if (!last) {
		kind = 'forecast';
		delta = s.delta;
	} else {
		if (last.planVersion === s.planVersion) return undefined;
		const base = await db
			.select({ outputJson: t.plan.outputJson })
			.from(t.plan)
			.where(and(eq(t.plan.raceId, race.id), eq(t.plan.version, last.planVersion)))
			.get();
		if (!base) return undefined;
		delta = planDelta(JSON.parse(base.outputJson) as Output, s.current, s.paid);
		if (!isMaterialChange(delta)) return undefined;
		kind = 'change';
	}

	// Claim today's slot first: the unique (race, day) index makes this the rate limit.
	const claimId = crypto.randomUUID();
	const claimed = await db
		.insert(t.weatherEmail)
		.values({
			id: claimId,
			raceId: race.id,
			kind,
			day: utcDay(s.now),
			planVersion: s.planVersion,
			sentAt: s.now
		})
		.onConflictDoNothing()
		.returning({ id: t.weatherEmail.id });
	if (!claimed.length) return 'rate-limited';

	const raceUrl = `${deps.origin}/races/${race.id}`;
	try {
		await deps.send(
			weatherEmailContent({
				to: user.email,
				kind,
				raceName: race.name,
				weather: s.weather,
				delta,
				paid: s.paid,
				raceUrl,
				unsubscribeUrl: await unsubscribeUrl(deps.origin, deps.secret, race.userId),
				locale: storedLocale(user.locale)
			}),
			raceUrl
		);
		return 'sent';
	} catch (e) {
		// Free the slot so the next run can retry.
		await db.delete(t.weatherEmail).where(eq(t.weatherEmail.id, claimId));
		console.error(
			JSON.stringify({
				event: 'weather_email_failed',
				raceId: race.id,
				message: e instanceof Error ? e.message : String(e)
			})
		);
		return 'failed';
	}
}
