/** Wires the weather job to the Worker env (D1, R2, Resend, MET User-Agent). */
import { getEnv } from '../bindings.ts';
import { authSecret } from '../auth.ts';
import { getDb, getFiles } from '../db/index.ts';
import { sendEmail } from '../email.ts';
import { runWeatherJob, type WeatherJobDeps } from './job.ts';
import { weatherUserAgent } from './met.ts';

export function runWeatherJobWithEnv(
	origin: string,
	overrides: Partial<
		Pick<WeatherJobDeps, 'fetchFn' | 'raceIds' | 'refresh' | 'now' | 'emailsEnabled'>
	> = {}
) {
	const env = getEnv();
	return runWeatherJob({
		db: getDb(),
		files: getFiles(),
		origin,
		secret: authSecret(env),
		userAgent: weatherUserAgent(env),
		send: (msg, raceUrl) => sendEmail(msg, env, { kind: 'weather', url: raceUrl }),
		...overrides
	});
}
