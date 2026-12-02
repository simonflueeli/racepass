import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import committed from './__fixtures__/bike-70.3-2loops.gpx?raw';
import { mockupCourseGpx } from './__fixtures__/synthetic';

describe('fixtures', () => {
	it.runIf(process.env.UPDATE_FIXTURES)('regenerates the committed GPX', () => {
		writeFileSync(
			new URL('./__fixtures__/bike-70.3-2loops.gpx', import.meta.url),
			mockupCourseGpx()
		);
		expect(true).toBe(true);
	});

	it('committed mockup GPX matches its generator', () => {
		expect(committed.replace(/\r\n/g, '\n')).toBe(mockupCourseGpx());
	});
});
