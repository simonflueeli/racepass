import { describe, expect, it } from 'vitest';
import type { BikeSectionPlan, FuelItem } from '#lib/engine-client.ts';
import {
	bikeStartS,
	fuelTimeLabel,
	fuelTotals,
	sectionKm,
	sectionLabelShort,
	sectionTarget,
	sectionTargetCompact,
	sectionTerrain
} from './plan-format';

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
		avgGrade: 0,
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

	it('adds the rounded grade to climbs only', () => {
		const c = s({ kind: 'climb', label: 'Climb 1', avgGrade: 0.061, mode: 'cap', capW: 255 });
		expect(sectionTerrain(c)).toBe('Climb 1 · 6%');
		expect(sectionTerrain(s({ avgGrade: 0.01 }))).toBe('Flat');
		expect(sectionTerrain({ ...c, avgGrade: 0.004 })).toBe('Climb 1');
		expect(sectionTerrain({ ...c, avgGrade: undefined as unknown as number })).toBe('Climb 1');
	});

	it('shortens labels and targets for narrow chart sections', () => {
		const c = s({ kind: 'climb', label: 'Climb 1', mode: 'cap', capW: 255, targetW: null });
		expect(sectionLabelShort(c)).toBe('C1');
		expect(sectionLabelShort({ kind: 'descent', label: 'Descent 2' })).toBe('↓2');
		expect(sectionLabelShort({ kind: 'flat', label: 'Flat' })).toBe('Flat');
		expect(sectionTargetCompact(c)).toBe('≤255');
		expect(sectionTargetCompact(s({ targetW: null, speedKmh: 18 }))).toBe('18');
	});
});

describe('fuelTotals', () => {
	it('sums per phase and overall', () => {
		const t = fuelTotals([
			item({ leg: 'pre', carbsG: 100, fluidMl: 500 }),
			item({ leg: 'bike', carbsG: 60, fluidMl: 700, caffeineMg: 75 }),
			item({ leg: 'bike', carbsG: 25 }),
			item({ leg: 'run', carbsG: 30, fluidMl: 200 })
		]);
		expect(t.bike).toEqual({ carbsG: 85, fluidMl: 700, caffeineMg: 75 });
		expect(t.all).toEqual({ carbsG: 215, fluidMl: 1400, caffeineMg: 75 });
		expect(t.pre.carbsG).toBe(100);
	});
});
