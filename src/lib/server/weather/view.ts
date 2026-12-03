/** Weather card data for the race and plan pages (owner already checked by the caller). */
import { desc, eq } from 'drizzle-orm';
import type { Db } from '../db/index.ts';
import * as t from '../db/schema.ts';
import type { PlanDelta, RaceWeather, WeatherView } from '#lib/weather.ts';

const DAY_MS = 24 * 3600 * 1000;

/**
 * Latest weather check of the race, or null (none yet, or the race is over). Free users never get
 * fluid/carbs deltas, whatever was stored.
 */
export async function loadWeatherView(
	db: Db,
	raceId: string,
	paid: boolean,
	now: number = Date.now()
): Promise<WeatherView | null> {
	const row = await db
		.select()
		.from(t.weatherCheck)
		.where(eq(t.weatherCheck.raceId, raceId))
		.orderBy(desc(t.weatherCheck.fetchedAt))
		.limit(1)
		.get();
	if (!row?.conditionsJson) return null;
	const weather = JSON.parse(row.conditionsJson) as RaceWeather;
	if (now > weather.finishMs + DAY_MS) return null;
	const stored = row.deltaJson ? (JSON.parse(row.deltaJson) as PlanDelta) : null;
	const delta: PlanDelta | null = stored && {
		finishS: stored.finishS,
		fluidMlPerH: paid ? stored.fluidMlPerH : null,
		carbsGPerH: paid ? stored.carbsGPerH : null
	};
	return { weather, checkedAt: row.fetchedAt, applied: stored !== null, delta, paid };
}
