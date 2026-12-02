import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AthleteInputs, RaceSetup } from './engine/types';

const realParse = vi.fn();
const realPredict = vi.fn();

vi.mock('./engine/index', () => ({
	parseGpx: (...a: unknown[]): unknown => realParse(...a),
	analyzeCourse: () => {
		throw new Error('not implemented');
	},
	standardDistances: () => {
		throw new Error('not implemented');
	},
	predict: (...a: unknown[]): unknown => realPredict(...a)
}));

import { analyzeCourse, parseGpx, predict, standardDistances } from './engine-client';

const gpx = readFileSync('tests/fixtures/small-loop.gpx', 'utf8');
const athlete: AthleteInputs = {
	swimPaceSPer100m: 110,
	ftpW: 280,
	position: 'tt',
	runThresholdSPerKm: 265,
	weightKg: 74,
	sweatLPerH: 0.9,
	salty: false
};
const setup: RaceSetup = {
	distanceType: '70.3',
	swimM: 1900,
	bikeM: 90000,
	runM: 21097.5,
	startTime: '08:00',
	goal: { type: 'finish_strong' }
};

beforeEach(() => {
	realParse.mockReset();
	realPredict.mockReset();
});

describe('engine-client fallback', () => {
	it('uses the fake when the real function throws "not implemented"', () => {
		realParse.mockImplementation(() => {
			throw new Error('not implemented');
		});
		const parsed = parseGpx(gpx);
		expect(parsed.points.length).toBeGreaterThan(100);
		expect(parsed.waypoints).toHaveLength(3);
	});

	it('uses the real result when it works', () => {
		const sentinel = { name: 'real', points: [], waypoints: [] };
		realParse.mockReturnValue(sentinel);
		expect(parseGpx('x')).toBe(sentinel);
	});

	it('rethrows any other error', () => {
		realParse.mockImplementation(() => {
			throw new Error('bad xml');
		});
		expect(() => parseGpx('x')).toThrow('bad xml');
		realParse.mockImplementation(() => {
			throw new Error('not implemented yet');
		});
		expect(() => parseGpx('x')).toThrow('not implemented yet');
	});

	it('falls back for the whole chain', () => {
		realParse.mockImplementation(() => {
			throw new Error('not implemented');
		});
		realPredict.mockImplementation(() => {
			throw new Error('not implemented');
		});
		const course = analyzeCourse(parseGpx(gpx));
		expect(course.loops).toBe(2);
		expect(course.aidStations).toHaveLength(3);
		expect(course.gainM).toBeGreaterThan(50);
		expect(course.sections.some((s) => s.kind === 'climb')).toBe(true);
		expect(standardDistances('70.3')?.bikeM).toBe(90000);
		expect(standardDistances('custom')).toBeNull();
		const p = predict(course, setup, athlete);
		expect(p.totalS).toBeGreaterThan(3 * 3600);
		expect(p.totalS).toBeLessThan(8 * 3600);
		expect(p.rangeS[0]).toBeLessThan(p.totalS);
		expect(p.rangeS[1]).toBeGreaterThan(p.totalS);
		expect(p.swimS + p.t1S + p.bikeS + p.t2S + p.runS).toBeCloseTo(p.totalS, 3);
	});
});

describe('fake engine parsing', () => {
	it('rejects non-GPX text', () => {
		realParse.mockImplementation(() => {
			throw new Error('not implemented');
		});
		expect(() => parseGpx('hello')).toThrow(/GPX/);
	});
	it('returns no points for a GPX without track', () => {
		realParse.mockImplementation(() => {
			throw new Error('not implemented');
		});
		expect(parseGpx('<gpx version="1.1"></gpx>').points).toHaveLength(0);
	});
});
