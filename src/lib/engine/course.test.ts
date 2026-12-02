import { describe, expect, it } from 'vitest';
import { analyzeCourse, parseGpx } from './index';
import { isAidName } from './course';
import { mockupCourse } from './__fixtures__/helpers';
import { makeLoopGpx, piecewise } from './__fixtures__/synthetic';

describe('analyzeCourse: mockup fixture', () => {
	const c = mockupCourse();

	it('measures distance and climbing', () => {
		expect(c.distanceM).toBeGreaterThan(90000);
		expect(c.distanceM).toBeLessThan(90400);
		expect(c.gainM).toBeGreaterThan(1040);
		expect(c.gainM).toBeLessThan(1120);
		expect(Math.abs(c.gainM - c.lossM)).toBeLessThan(5);
		expect(c.warnings).toEqual([]);
	});

	it('resamples to ~50 m with monotonic distance and finite values', () => {
		const p = c.profile;
		expect(p.length).toBeGreaterThan(1790);
		expect(p.length).toBeLessThan(1820);
		for (let i = 1; i < p.length; i++) {
			const step = p[i].d - p[i - 1].d;
			expect(step).toBeGreaterThan(49);
			expect(step).toBeLessThan(51);
		}
		for (const q of p) {
			expect(Number.isFinite(q.ele + q.grade + q.heading + q.lat + q.lon)).toBe(true);
			expect(q.heading).toBeGreaterThanOrEqual(0);
			expect(q.heading).toBeLessThan(360);
		}
	});

	it('detects two loops', () => {
		expect(c.loops).toBe(2);
		expect(new Set(c.sections.map((s) => s.loop))).toEqual(new Set([1, 2]));
	});

	it('finds the sections of each loop at the right km', () => {
		for (const loop of [1, 2]) {
			const off = loop === 1 ? 0 : 45.1;
			const secs = c.sections.filter((s) => s.loop === loop);
			expect(secs.length).toBeGreaterThanOrEqual(3);
			expect(secs.length).toBeLessThanOrEqual(8);
			expect(secs.map((s) => s.label)).toEqual([
				'Flat',
				'Climb 1',
				'Descent',
				'Rolling',
				'Climb 2',
				'Run-in'
			]);
			const [flat, c1, desc, roll, c2, runIn] = secs;
			expect(flat.kind).toBe('flat');
			expect(c1.kind).toBe('climb');
			expect(c1.startM / 1000 - off).toBeCloseTo(17, 0);
			expect(c1.endM / 1000 - off).toBeCloseTo(21, 0);
			expect(c1.avgGrade).toBeGreaterThan(0.055);
			expect(c1.avgGrade).toBeLessThan(0.065);
			expect(desc.kind).toBe('descent');
			expect(desc.avgGrade).toBeLessThan(-0.03);
			expect(roll.kind).toBe('rolling');
			expect(c2.kind).toBe('climb');
			expect(c2.startM / 1000 - off).toBeCloseTo(36, 0);
			expect(c2.endM / 1000 - off).toBeCloseTo(39, 0);
			expect(c2.avgGrade).toBeGreaterThan(0.045);
			expect(runIn.kind).toBe('flat');
		}
	});

	it('sections tile the course without gaps', () => {
		expect(c.sections[0].startM).toBe(0);
		expect(c.sections[c.sections.length - 1].endM).toBeCloseTo(c.distanceM, 6);
		c.sections.forEach((s, i) => {
			expect(s.index).toBe(i);
			if (i > 0) expect(s.startM).toBe(c.sections[i - 1].endM);
		});
	});

	it('projects the aid-station waypoint onto both loops', () => {
		expect(c.aidStations.map((a) => Math.round(a.atM / 1000))).toEqual([40, 85]);
		expect(c.aidStations.every((a) => a.label === 'Aid station 1' && a.source === 'gpx')).toBe(
			true
		);
	});

	it('reports a bbox around the start', () => {
		const [minLon, minLat, maxLon, maxLat] = c.bbox;
		expect(c.start.lat).toBeCloseTo(47.23, 3);
		expect(c.start.lon).toBeCloseTo(8.82, 3);
		expect(minLon).toBeLessThanOrEqual(8.82);
		expect(maxLon).toBeGreaterThan(8.82);
		expect(minLat).toBeLessThan(maxLat);
	});
});

describe('analyzeCourse: edge cases', () => {
	it('treats a file without elevation as flat and warns', () => {
		const c = analyzeCourse(parseGpx(makeLoopGpx({ name: 'No ele', loopKm: 20, loops: 1 })));
		expect(c.gainM).toBe(0);
		expect(c.profile.every((p) => p.ele === 0 && p.grade === 0)).toBe(true);
		expect(c.warnings.join(' ')).toMatch(/No elevation/);
		expect(c.sections.every((s) => s.kind === 'flat')).toBe(true);
		expect(c.sections.length).toBeGreaterThanOrEqual(3);
	});

	it('fills partial elevation gaps', () => {
		const xml = `<gpx><trk><trkseg>
<trkpt lat="47.0" lon="8"><ele>100</ele></trkpt>
<trkpt lat="47.005" lon="8"></trkpt>
<trkpt lat="47.01" lon="8"><ele>120</ele></trkpt></trkseg></trk></gpx>`;
		const c = analyzeCourse(parseGpx(xml));
		expect(c.warnings.join(' ')).toMatch(/filled/);
		expect(c.profile[Math.floor(c.profile.length / 2)].ele).toBeGreaterThan(105);
	});

	it('a point-to-point course is one loop', () => {
		const pts = Array.from(
			{ length: 400 },
			(_, i) => `<trkpt lat="${47 + i * 0.0005}" lon="8"><ele>${400 + i * 0.1}</ele></trkpt>`
		);
		const c = analyzeCourse(parseGpx(`<gpx><trk><trkseg>${pts.join('')}</trkseg></trk></gpx>`));
		expect(c.loops).toBe(1);
		expect(c.distanceM).toBeGreaterThan(22000);
	});

	it('detects three loops and honours opts.loops', () => {
		const xml = makeLoopGpx({ name: '3 loops', loopKm: 13.3, loops: 3, eleAt: () => 400 });
		expect(analyzeCourse(parseGpx(xml)).loops).toBe(3);
		const forced = analyzeCourse(parseGpx(xml), { loops: 1 });
		expect(forced.loops).toBe(1);
		expect(new Set(forced.sections.map((s) => s.loop))).toEqual(new Set([1]));
	});

	it('limits sections per loop to 8 on a very bumpy loop', () => {
		const ele = piecewise(
			Array.from({ length: 31 }, (_, i) => [i * 2, i % 2 === 0 ? 400 : 460] as [number, number])
		);
		const c = analyzeCourse(
			parseGpx(makeLoopGpx({ name: 'Saw', loopKm: 60, loops: 1, eleAt: ele }))
		);
		expect(c.sections.length).toBeLessThanOrEqual(8);
		expect(c.sections.length).toBeGreaterThanOrEqual(3);
		expect(c.sections.some((s) => s.kind === 'climb')).toBe(true);
	});

	it('keyword matching for aid-station names', () => {
		for (const n of [
			'Aid station 3',
			'FEED ZONE',
			'Verpflegung km 40',
			'Ravitaillement',
			'Water',
			'Drinks',
			'Food stop',
			'Bike station'
		])
			expect(isAidName(n), n).toBe(true);
		for (const n of ['Turnaround', 'Start', 'Church', 'Said hello', 'Summit'])
			expect(isAidName(n), n).toBe(false);
	});

	it('with more than 10 waypoints, only aid-like names become aid stations', () => {
		const names = [
			'Aid 1',
			'Feed zone',
			...Array.from({ length: 10 }, (_, i) => `Corner ${i + 1}`)
		];
		const xml = makeLoopGpx({
			name: 'Many wpts',
			loopKm: 30,
			loops: 1,
			eleAt: () => 0,
			waypoints: names.map((name, i) => ({ loopKm: 2 + i * 2.2, name }))
		});
		const c = analyzeCourse(parseGpx(xml));
		expect(c.aidStations.map((a) => a.label)).toEqual(['Aid 1', 'Feed zone']);
	});

	it('with 10 or fewer waypoints, all of them become aid stations', () => {
		const xml = makeLoopGpx({
			name: 'Few wpts',
			loopKm: 30,
			loops: 1,
			eleAt: () => 0,
			waypoints: [
				{ loopKm: 5, name: 'Turnaround' },
				{ loopKm: 15, name: 'Aid 1' }
			]
		});
		expect(analyzeCourse(parseGpx(xml)).aidStations.map((a) => a.label)).toEqual([
			'Turnaround',
			'Aid 1'
		]);
	});

	it('ignores waypoints far from the course with a warning', () => {
		const xml = makeLoopGpx({
			name: 'Far wpt',
			loopKm: 20,
			loops: 1,
			eleAt: () => 0,
			waypoints: [{ loopKm: 5, name: 'Car park', offsetM: 2000 }]
		});
		const c = analyzeCourse(parseGpx(xml));
		expect(c.aidStations).toEqual([]);
		expect(c.warnings.join(' ')).toMatch(/Car park/);
	});

	it('rejects too-short tracks and files without points', () => {
		expect(() => analyzeCourse({ name: null, points: [], waypoints: [] })).toThrow(/at least two/);
		expect(() =>
			analyzeCourse({
				name: null,
				points: [
					{ lat: 47, lon: 8, ele: null },
					{ lat: 47.0001, lon: 8, ele: null }
				],
				waypoints: []
			})
		).toThrow(/too short/);
	});
});
