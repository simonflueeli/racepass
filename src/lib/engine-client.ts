/**
 * The only engine entry point for UI code. Calls the real engine; while a function there still
 * throws the placeholder `Error('not implemented')`, falls back to the dev fake. Remove the
 * fallback (and `dev/fake-engine.ts`) once the engine has landed.
 */
import * as real from './engine/index';
import * as fake from './dev/fake-engine';

export type * from './engine/types';

function withFallback<A extends unknown[], R>(
	realFn: (...args: A) => R,
	fakeFn: (...args: A) => R
): (...args: A) => R {
	return (...args: A): R => {
		try {
			return realFn(...args);
		} catch (e) {
			if (e instanceof Error && e.message === 'not implemented') return fakeFn(...args);
			throw e;
		}
	};
}

export const parseGpx = withFallback(real.parseGpx, fake.parseGpx);
export const analyzeCourse = withFallback(real.analyzeCourse, fake.analyzeCourse);
export const standardDistances = withFallback(real.standardDistances, fake.standardDistances);
export const predict = withFallback(real.predict, fake.predict);
