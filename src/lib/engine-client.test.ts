import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as client from './engine-client';
import * as real from './engine/index';
import type { AthleteInputs, RaceSetup } from './engine/types';

const gpx = readFileSync('tests/fixtures/bike-70.3-2loops.gpx', 'utf8');
const athlete: AthleteInputs = {
	swimPaceSPer100m: 110,
	ftpW: 280,
	position: 'tt',
	runThresholdSPerKm: 265,
	weightKg: 74,
	sweatLPerH: 0.9,
	salty: false
};

describe('engine-client', () => {
	it('is the real engine', () => {
		expect(client.parseGpx).toBe(real.parseGpx);
		expect(client.analyzeCourse).toBe(real.analyzeCourse);
		expect(client.standardDistances).toBe(real.standardDistances);
		expect(client.predict).toBe(real.predict);
	});

	it('returns the real engine results for the 90 km fixture', () => {
		const course = client.analyzeCourse(client.parseGpx(gpx));
		expect(course.loops).toBe(2);
		expect(course.distanceM / 1000).toBeGreaterThan(88);
		expect(course.distanceM / 1000).toBeLessThan(92);
		const dist = client.standardDistances('70.3');
		expect(dist?.bikeM).toBe(90000);
		expect(client.standardDistances('custom')).toBeNull();
		const setup: RaceSetup = {
			distanceType: '70.3',
			swimM: dist!.swimM,
			bikeM: dist!.bikeM,
			runM: dist!.runM,
			startTime: '08:00',
			goal: { type: 'target', timeS: 5 * 3600 }
		};
		const p = client.predict(course, setup, athlete);
		expect(p).toEqual(real.predict(real.analyzeCourse(real.parseGpx(gpx)), setup, athlete));
		expect(p.totalS).toBeGreaterThan(4 * 3600 + 54 * 60);
		expect(p.totalS).toBeLessThan(5 * 3600 + 6 * 60);
		expect(p.swimS + p.t1S + p.bikeS + p.t2S + p.runS).toBeCloseTo(p.totalS, 3);
	});
});
