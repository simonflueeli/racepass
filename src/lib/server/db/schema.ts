/**
 * D1 schema (docs/architecture.md, "Data model and API").
 * Conventions: ids are text (random UUIDs), timestamps are integer milliseconds, JSON is text.
 * The four Better Auth tables follow the field names the Better Auth Drizzle adapter expects
 * (JS keys are Better Auth field names in camelCase; columns are snake_case).
 */
import { sql } from 'drizzle-orm';
import {
	index,
	integer,
	primaryKey,
	real,
	sqliteTable,
	text,
	uniqueIndex
} from 'drizzle-orm/sqlite-core';

const id = () => text('id').primaryKey();
const now = () => sql`(unixepoch() * 1000)`;

// ---------- Better Auth ----------

export const user = sqliteTable('user', {
	id: id(),
	name: text('name').notNull(),
	email: text('email').notNull().unique(),
	emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
	image: text('image'),
	/** Admin flag (docs: "Roles: user, admin flag"). Never settable from the client. */
	isAdmin: integer('is_admin', { mode: 'boolean' }).notNull().default(false),
	/** Race-week weather emails (M6). On by default; unsubscribe link and /account turn it off. */
	weatherEmails: integer('weather_emails', { mode: 'boolean' }).notNull().default(true),
	/** Post-race nudge email ("How did it go?"). On by default; same unsubscribe mechanism. */
	reviewEmails: integer('review_emails', { mode: 'boolean' }).notNull().default(true),
	/**
	 * UI and email language ('en' | 'de'). Set at sign-up from the page's language, changed on
	 * /account. Null (accounts from before migration 0006): cookie / browser, emails in English.
	 */
	locale: text('locale'),
	createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().default(now()),
	updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull().default(now())
});

export const session = sqliteTable(
	'session',
	{
		id: id(),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
		token: text('token').notNull().unique(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().default(now()),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull().default(now()),
		ipAddress: text('ip_address'),
		userAgent: text('user_agent'),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' })
	},
	(t) => [index('session_user_id_idx').on(t.userId)]
);

export const account = sqliteTable(
	'account',
	{
		id: id(),
		accountId: text('account_id').notNull(),
		providerId: text('provider_id').notNull(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		accessToken: text('access_token'),
		refreshToken: text('refresh_token'),
		idToken: text('id_token'),
		accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp_ms' }),
		refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp_ms' }),
		scope: text('scope'),
		password: text('password'),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().default(now()),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull().default(now())
	},
	(t) => [index('account_user_id_idx').on(t.userId)]
);

export const verification = sqliteTable(
	'verification',
	{
		id: id(),
		identifier: text('identifier').notNull(),
		value: text('value').notNull(),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().default(now()),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull().default(now())
	},
	(t) => [index('verification_identifier_idx').on(t.identifier)]
);

// ---------- App tables ----------

export const ENTITLEMENT_STATUSES = ['active', 'refunded', 'expired', 'disputed'] as const;

export const athleteProfile = sqliteTable('athlete_profile', {
	userId: text('user_id')
		.primaryKey()
		.references(() => user.id, { onDelete: 'cascade' }),
	swimPaceSPer100m: real('swim_pace_s_per_100m').notNull(),
	ftpW: real('ftp_w'),
	position: text('position', { enum: ['tt', 'road'] }).notNull(),
	runThresholdSPerKm: real('run_threshold_s_per_km').notNull(),
	weightKg: real('weight_kg').notNull(),
	sweatLPerH: real('sweat_l_per_h').notNull(),
	salty: integer('salty', { mode: 'boolean' }).notNull().default(false),
	/** Effective CdA multiplier from post-race calibration (M7); null = position default. */
	cdaFactor: real('cda_factor'),
	/** Learned from reviews (M7 follow-ups); null = engine default. See `AthleteInputs`. */
	carbsFactor: real('carbs_factor'),
	fluidFactor: real('fluid_factor'),
	runHoldBack: real('run_hold_back'),
	updatedAt: integer('updated_at').notNull()
});

export const course = sqliteTable(
	'course',
	{
		id: id(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		sport: text('sport', { enum: ['bike', 'run'] }).notNull(),
		/** Original GPX as uploaded. */
		r2GpxKey: text('r2_gpx_key').notNull(),
		/** Analysed course JSON (resampled points + sections). */
		r2ProfileKey: text('r2_profile_key').notNull(),
		distanceM: real('distance_m').notNull(),
		gainM: real('gain_m').notNull(),
		loops: integer('loops').notNull(),
		startLat: real('start_lat').notNull(),
		startLon: real('start_lon').notNull(),
		/** JSON [minLon, minLat, maxLon, maxLat]. */
		bbox: text('bbox').notNull(),
		fileName: text('file_name'),
		createdAt: integer('created_at').notNull()
	},
	(t) => [index('course_user_id_idx').on(t.userId)]
);

export const aidStation = sqliteTable(
	'aid_station',
	{
		id: id(),
		courseId: text('course_id')
			.notNull()
			.references(() => course.id, { onDelete: 'cascade' }),
		km: real('km').notNull(),
		label: text('label').notNull(),
		source: text('source', { enum: ['gpx', 'user'] }).notNull()
	},
	(t) => [index('aid_station_course_id_idx').on(t.courseId)]
);

export const race = sqliteTable(
	'race',
	{
		id: id(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		distanceType: text('distance_type', {
			enum: ['sprint', 'olympic', '70.3', 'full', 'custom']
		}).notNull(),
		/** ISO date "YYYY-MM-DD", null when unknown. */
		date: text('date'),
		/** "HH:MM" local start time. */
		startTime: text('start_time').notNull(),
		timezone: text('timezone'),
		bikeCourseId: text('bike_course_id')
			.notNull()
			.references(() => course.id),
		runCourseId: text('run_course_id').references(() => course.id),
		goalType: text('goal_type', { enum: ['finish_strong', 'target'] }).notNull(),
		goalTimeS: integer('goal_time_s'),
		status: text('status', { enum: ['active', 'done'] })
			.notNull()
			.default('active'),
		createdAt: integer('created_at').notNull(),
		updatedAt: integer('updated_at').notNull()
	},
	(t) => [index('race_user_id_idx').on(t.userId)]
);

export const plan = sqliteTable(
	'plan',
	{
		id: id(),
		raceId: text('race_id')
			.notNull()
			.references(() => race.id, { onDelete: 'cascade' }),
		version: integer('version').notNull(),
		engineVersion: text('engine_version').notNull(),
		/** JSON: { setup: RaceSetup, athlete: AthleteInputs }. */
		inputsJson: text('inputs_json').notNull(),
		weatherJson: text('weather_json'),
		/** JSON: Prediction for the free tier, RacePlan once the race is paid. */
		outputJson: text('output_json').notNull(),
		createdAt: integer('created_at').notNull()
	},
	(t) => [uniqueIndex('plan_race_version_idx').on(t.raceId, t.version)]
);

export const entitlement = sqliteTable(
	'entitlement',
	{
		id: id(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		kind: text('kind', { enum: ['race_pass', 'season_pass'] }).notNull(),
		/** Null for a season pass (and after the race was deleted). */
		raceId: text('race_id').references(() => race.id, { onDelete: 'set null' }),
		validUntil: integer('valid_until'),
		stripeCheckoutSessionId: text('stripe_checkout_session_id').unique(),
		/** `disputed`: a chargeback is open or was lost (access ends; a won dispute reactivates). */
		status: text('status', { enum: ENTITLEMENT_STATUSES }).notNull().default('active'),
		/** Amount paid in the smallest currency unit (Stripe `amount_total`); null for dev checkouts. */
		amountTotal: integer('amount_total'),
		currency: text('currency'),
		createdAt: integer('created_at').notNull()
	},
	(t) => [index('entitlement_user_id_idx').on(t.userId)]
);

/**
 * What is left of a purchase after the buyer deleted their account: no user id, email or race,
 * only what later refunds/disputes (matched by Checkout Session id) and tax records need.
 */
export const purchaseRecord = sqliteTable('purchase_record', {
	stripeCheckoutSessionId: text('stripe_checkout_session_id').primaryKey(),
	kind: text('kind', { enum: ['race_pass', 'season_pass'] }).notNull(),
	amountTotal: integer('amount_total'),
	currency: text('currency'),
	status: text('status', { enum: ENTITLEMENT_STATUSES }).notNull(),
	purchasedAt: integer('purchased_at').notNull(),
	accountDeletedAt: integer('account_deleted_at').notNull()
});

/**
 * Fixed-window counters for our own rate limits (login form) and Better Auth's `/api/auth/*`
 * limiter (`customStorage`), shared by every isolate. Stale windows are deleted opportunistically.
 */
export const rateLimit = sqliteTable(
	'rate_limit',
	{
		key: text('key').notNull(),
		/** ms, start of the fixed window. */
		windowStart: integer('window_start').notNull(),
		count: integer('count').notNull().default(0),
		/** ms, end of the window: rows past this are garbage. */
		expiresAt: integer('expires_at').notNull()
	},
	(t) => [
		primaryKey({ columns: [t.key, t.windowStart] }),
		index('rate_limit_expires_at_idx').on(t.expiresAt)
	]
);

export const cheerLink = sqliteTable('cheer_link', {
	slug: text('slug').primaryKey(),
	raceId: text('race_id')
		.notNull()
		.unique()
		.references(() => race.id, { onDelete: 'cascade' }),
	enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
	athleteDisplayName: text('athlete_display_name').notNull(),
	createdAt: integer('created_at').notNull()
});

/**
 * Post-race review (M7), one per race. Only the derived summary is stored (the raw .FIT stays on
 * the device unless the user opted in: then the files are listed in `review_file`).
 * `legsJson` = `ActualLegs` + heart rate, `climbsJson` = bike sections as ridden
 * (`ActualRace['bike']`), `runKmJson` = run blocks + per-km paces (`ActualRace['run']`).
 */
export const raceResult = sqliteTable(
	'race_result',
	{
		id: id(),
		raceId: text('race_id')
			.notNull()
			.references(() => race.id, { onDelete: 'cascade' }),
		source: text('source', { enum: ['fit', 'manual'] }).notNull(),
		legsJson: text('legs_json').notNull(),
		climbsJson: text('climbs_json'),
		runKmJson: text('run_km_json'),
		/** JSON `FuelReport` (optional self-report). */
		fuelJson: text('fuel_json'),
		/** Name of the imported file(s), shown on the review ("race_14jun.fit imported"). */
		fileName: text('file_name'),
		/** Plan version the review was compared with. */
		planVersion: integer('plan_version'),
		/** Set when the calibration of this review was applied to the athlete profile. */
		calibrationAppliedAt: integer('calibration_applied_at'),
		importedAt: integer('imported_at').notNull(),
		updatedAt: integer('updated_at')
	},
	(t) => [uniqueIndex('race_result_race_id_idx').on(t.raceId)]
);

/**
 * Opt-in copies of the original .FIT files of a review: up to 3 per race (one triathlon file, or
 * separate swim/bike/run files), each ≤ 10 MB. Slot 1 is `users/{id}/races/{raceId}/activity.fit`
 * (the key of the single kept file before), slots 2–3 `activity-2.fit` / `activity-3.fit`.
 */
export const reviewFile = sqliteTable(
	'review_file',
	{
		raceId: text('race_id')
			.notNull()
			.references(() => race.id, { onDelete: 'cascade' }),
		/** 1–3. */
		slot: integer('slot').notNull(),
		r2Key: text('r2_key').notNull(),
		fileName: text('file_name'),
		/** Sport found in the file on the device; 'multi' = a whole triathlon file. */
		sport: text('sport', { enum: ['swim', 'bike', 'run', 'multi'] }),
		bytes: integer('bytes').notNull(),
		createdAt: integer('created_at').notNull()
	},
	(t) => [primaryKey({ columns: [t.raceId, t.slot] })]
);

/** Post-race nudge emails sent: at most one per race, ever (claimed before sending). */
export const reviewEmail = sqliteTable('review_email', {
	raceId: text('race_id')
		.primaryKey()
		.references(() => race.id, { onDelete: 'cascade' }),
	sentAt: integer('sent_at').notNull()
});

export const calibration = sqliteTable('calibration', {
	userId: text('user_id')
		.primaryKey()
		.references(() => user.id, { onDelete: 'cascade' }),
	bikeFactor: real('bike_factor').notNull().default(1),
	runFadeFactor: real('run_fade_factor').notNull().default(1),
	swimFactor: real('swim_factor').notNull().default(1),
	racesCount: integer('races_count').notNull().default(0),
	updatedAt: integer('updated_at').notNull()
});

/**
 * One row per weather run and race (M6, audit + what the race page shows). `forecastJson` holds
 * the forecast points around the race window, `conditionsJson` the derived `RaceWeather`.
 */
export const weatherCheck = sqliteTable(
	'weather_check',
	{
		id: id(),
		raceId: text('race_id')
			.notNull()
			.references(() => race.id, { onDelete: 'cascade' }),
		fetchedAt: integer('fetched_at').notNull(),
		forecastJson: text('forecast_json').notNull(),
		/** True when this run stored a new plan version. */
		changedTargets: integer('changed_targets', { mode: 'boolean' }).notNull().default(false),
		conditionsJson: text('conditions_json'),
		/** Plan version in force after this run. */
		planVersion: integer('plan_version'),
		/** JSON `PlanDelta` against the plan without forecast (defaults), for the "what changed" line. */
		deltaJson: text('delta_json')
	},
	(t) => [index('weather_check_race_id_idx').on(t.raceId)]
);

/**
 * MET Norway forecast cache, one row per location (lat/lon rounded to 4 decimals). Holds the
 * normalised time series plus the `Expires` / `Last-Modified` headers for conditional requests.
 */
export const weatherForecast = sqliteTable('weather_forecast', {
	locationKey: text('location_key').primaryKey(),
	lat: real('lat').notNull(),
	lon: real('lon').notNull(),
	fetchedAt: integer('fetched_at').notNull(),
	/** ms; do not ask MET again before this (their `Expires` header). */
	expiresAt: integer('expires_at').notNull(),
	/** Raw `Last-Modified` header, sent back as `If-Modified-Since`. */
	lastModified: text('last_modified'),
	/** JSON `Forecast` (normalised series). */
	forecastJson: text('forecast_json').notNull()
});

/**
 * Weather emails sent (M6). The unique (race, day) index is the rate limit: at most one weather
 * email per race per UTC day, claimed atomically before sending.
 */
export const weatherEmail = sqliteTable(
	'weather_email',
	{
		id: id(),
		raceId: text('race_id')
			.notNull()
			.references(() => race.id, { onDelete: 'cascade' }),
		kind: text('kind', { enum: ['forecast', 'change'] }).notNull(),
		/** UTC date "YYYY-MM-DD". */
		day: text('day').notNull(),
		/** Plan version the email described: the baseline for the next "plan changed" check. */
		planVersion: integer('plan_version').notNull(),
		sentAt: integer('sent_at').notNull()
	},
	(t) => [uniqueIndex('weather_email_race_day_idx').on(t.raceId, t.day)]
);
