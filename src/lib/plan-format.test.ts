import { describe, expect, it } from 'vitest';
import type { BikeSectionPlan, FuelItem } from '#lib/engine-client.ts';
import { bikeStartS, fuelTimeLabel, sectionKm, sectionTarget } from './plan-format';

const item = (p: Partial<FuelItem>): FuelItem => ({
	atS: 0,
	leg: 'bike',
	atM: null,
	what: 'x',
	note: '',
	carbsG: 0,
	caffeineMg: 0,
	fluidMl: 0,
	aidStation: false,
	...p
});

describe('fuelTimeLabel', () => {
	const bikeStart = bikeStartS({ swimS: 2109, t1S: 240 }); // 2349

	it('shows race morning as minus h:mm', () => {
		expect(fuelTimeLabel(item({ leg: 'pre', atS: -10800 }), bikeStart)).toBe('−3:00');
		expect(fuelTimeLabel(item({ leg: 'pre', atS: -1200 }), bikeStart)).toBe('−0:20');
	});

	it('shows the bike as time since bike start, not race clock', () => {
		expect(fuelTimeLabel(item({ atS: bikeStart + 600 }), bikeStart)).toBe('0:10');
		expect(fuelTimeLabel(item({ atS: bikeStart + 6850 }), bikeStart)).toBe('1:54');
	});

	it('shows the run as km N', () => {
		expect(fuelTimeLabel(item({ leg: 'run', atS: 15000, atM: 6000 }), bikeStart)).toBe('km 6');
		expect(fuelTimeLabel(item({ leg: 'run', atS: 15000, atM: 12400 }), bikeStart)).toBe('km 12');
	});
});

describe('section formatting', () => {
	const s = (p: Partial<BikeSectionPlan>): BikeSectionPlan => ({
		sectionIndex: 0,
		loop: 1,
		kind: 'flat',
		label: 'Flat',
		startM: 0,
		endM: 16901,
		targetW: 200,
		capW: null,
		mode: 'steady',
		speedKmh: 37,
		durationS: 1600,
		cue: '',
		...p
	});

	it('formats km ranges', () => {
		expect(sectionKm(s({}))).toBe('km 0–17');
	});

	it('formats cap, spin, steady and speed-only targets', () => {
		expect(sectionTarget(s({ mode: 'cap', targetW: null, capW: 250 }))).toEqual({
			text: 'cap 250 W',
			kind: 'cap'
		});
		expect(sectionTarget(s({ mode: 'spin', targetW: null })).text).toBe('spin');
		expect(sectionTarget(s({})).text).toBe('200 W');
		expect(sectionTarget(s({ targetW: null, speedKmh: 36.6 })).text).toBe('37 km/h');
	});
});
