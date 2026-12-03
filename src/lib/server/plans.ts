/**
 * Full (paid) race plan. The ONLY place the full plan is computed. It is computed and returned
 * only after the owner check and `hasRaceAccess`; without access nothing but the free
 * prediction fields leave this module.
 */
import { error } from '@sveltejs/kit';
import { desc, eq } from 'drizzle-orm';
import type { Db } from './db/index';
import * as t from './db/schema';
import { hasRaceAccess } from './entitlements';
import { getOwnedRace } from './guards';
import { aidStationsFor, profileKey, readCourse, type PlanInputs } from './races';
import { ENGINE_VERSION } from '#lib/engine/index.ts';
import {
	buildPlan,
	type AidStation,
	type DistanceType,
	type Prediction,
	type RacePlan
} from '#lib/engine-client.ts';

export interface PlanRaceInfo {
	id: string;
	name: string;
	distanceType: DistanceType;
	date: string;
	startTime: string;
}

export interface LockedPlanData {
	locked: true;
	race: PlanRaceInfo;
	/** Free tier fields only. */
	prediction: Prediction;
}

export interface FullPlanData {
	locked: false;
	race: PlanRaceInfo;
	planVersion: number;
	plan: RacePlan;
	athlete: { sweatLPerH: number; ftpW: number | null; hasPower: boolean };
	distances: { swimM: number; bikeM: number; runM: number };
	course: {
		distanceM: number;
		gainM: number;
		loops: number;
		/** Downsampled profile as [distance m, elevation m]. */
		profile: [number, number][];
		aidStations: AidStation[];
	};
}

export type PlanPageData = LockedPlanData | FullPlanData;

const MAX_PROFILE_POINTS = 500;

function downsample(profile: { d: number; ele: number }[]): [number, number][] {
	const stride = Math.max(1, Math.ceil(profile.length / MAX_PROFILE_POINTS));
	const out: [number, number][] = [];
	for (let i = 0; i < profile.length; i += stride) {
		out.push([Math.round(profile[i].d), Math.round(profile[i].ele * 10) / 10]);
	}
	const last = profile[profile.length - 1];
	if (last && out[out.length - 1]?.[0] !== Math.round(last.d)) {
		out.push([Math.round(last.d), Math.round(last.ele * 10) / 10]);
	}
	return out;
}

export function freePrediction(o: Prediction): Prediction {
	return {
		engineVersion: o.engineVersion,
		totalS: o.totalS,
		rangeS: o.rangeS,
		swimS: o.swimS,
		t1S: o.t1S,
		bikeS: o.bikeS,
		t2S: o.t2S,
		runS: o.runS
	};
}

export function isFullPlan(o: unknown): o is RacePlan {
	return typeof o === 'object' && o !== null && 'bike' in o && 'fuel' in o && 'run' in o;
}

export async function getFullPlan(
	db: Db,
	files: R2Bucket,
	userId: string,
	raceId: string
): Promise<PlanPageData> {
	const race = await getOwnedRace(db, userId, raceId);
	const latest = await db
		.select()
		.from(t.plan)
		.where(eq(t.plan.raceId, race.id))
		.orderBy(desc(t.plan.version))
		.limit(1)
		.get();
	if (!latest) error(404, 'Race not found');

	const info: PlanRaceInfo = {
		id: race.id,
		name: race.name,
		distanceType: race.distanceType,
		date: race.date ?? '',
		startTime: race.startTime
	};

	if (!(await hasRaceAccess(db, userId, race.id))) {
		return {
			locked: true,
			race: info,
			prediction: freePrediction(JSON.parse(latest.outputJson) as Prediction)
		};
	}

	const inputs = JSON.parse(latest.inputsJson) as PlanInputs;
	const bike = await readCourse(files, profileKey(userId, race.bikeCourseId));
	if (!bike) error(500, 'Stored course is missing');
	bike.aidStations = await aidStationsFor(db, race.bikeCourseId);
	const run = race.runCourseId
		? await readCourse(files, profileKey(userId, race.runCourseId))
		: null;

	let planVersion = latest.version;
	let plan: RacePlan;
	const cached = JSON.parse(latest.outputJson) as unknown;
	if (isFullPlan(cached) && latest.engineVersion === ENGINE_VERSION) {
		plan = cached;
	} else {
		plan = buildPlan(bike, inputs.setup, inputs.athlete, run ?? undefined);
		planVersion = latest.version + 1;
		await db
			.insert(t.plan)
			.values({
				id: crypto.randomUUID(),
				raceId: race.id,
				version: planVersion,
				engineVersion: plan.engineVersion || ENGINE_VERSION,
				inputsJson: latest.inputsJson,
				weatherJson: latest.weatherJson,
				outputJson: JSON.stringify(plan),
				createdAt: Date.now()
			})
			// A concurrent request may have stored the same version already; the plans are identical.
			.onConflictDoNothing();
	}

	return {
		locked: false,
		race: info,
		planVersion,
		plan,
		athlete: {
			sweatLPerH: inputs.athlete.sweatLPerH,
			ftpW: inputs.athlete.ftpW,
			hasPower: inputs.athlete.ftpW !== null
		},
		distances: {
			swimM: inputs.setup.swimM,
			bikeM: inputs.setup.bikeM,
			runM: inputs.setup.runM
		},
		course: {
			distanceM: bike.distanceM,
			gainM: bike.gainM,
			loops: bike.loops,
			profile: downsample(bike.profile),
			aidStations: bike.aidStations
		}
	};
}
