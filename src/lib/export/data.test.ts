import { describe, expect, it } from 'vitest';
import type { BikeSectionPlan, FuelItem } from '#lib/engine/types.ts';
import { allocWidths, slugify } from './draw.ts';
import {
	bikeFuelLine,
	bikeSticker,
	bikeSubtitle,
	cellValue,
	clockAt,
	exportFilename,
	fuelChip,
	loopsRepeat,
	runFuelLine,
	shortCue
} from './data.ts';
import { exportPlan } from './__fixtures__/plans.ts';

const sec = (o: Partial<BikeSectionPlan>): BikeSectionPlan => ({
	sectionIndex: 0,
	loop: 1,
	kind: 'flat',
	label: 'Flat',
	startM: 0,
	endM: 10000,
	avgGrade: 0,
	targetW: 210,
	capW: null,
	mode: 'steady',
	speedKmh: 36.4,
	durationS: 1000,
	cue: 'Stay aero, steady pressure',
	...o
});

describe('cell values', () => {
	it('prints watts, caps, spin, and speeds without power', () => {
		expect(cellValue(sec({}))).toEqual({ text: '210', accent: false });
		expect(cellValue(sec({ kind: 'climb', mode: 'cap', targetW: null, capW: 254.6 }))).toEqual({
			text: '≤255',
			accent: true
		});
		expect(cellValue(sec({ kind: 'descent', mode: 'spin', targetW: null }))).toEqual({
			text: 'SPIN',
			accent: false
		});
		expect(cellValue(sec({ targetW: null }))).toEqual({ text: '36', accent: false });
		expect(cellValue(sec({ kind: 'climb', mode: 'cap', targetW: null, speedKmh: 12.2 }))).toEqual({
			text: '12',
			accent: true
		});
	});

	it('shortens engine cues', () => {
		expect(shortCue(sec({ cue: 'Settle, water only first 10 min' }))).toBe('Settle');
		expect(
			shortCue(sec({ cue: 'Loop 2: same targets, −5 W if HR drifts. Stay aero, steady pressure' }))
		).toBe('Stay aero');
		expect(
			shortCue(
				sec({
					cue: "Easy gear, breathe steady. Seated, don't chase riders. No power meter: hold about 11 km/h"
				})
			)
		).toBe('Seated');
		expect(shortCue(sec({ cue: 'Smooth, eat and drink. Aid station 1 at km 40' }))).toBe(
			'Aid 1 km 40'
		);
	});
});

describe('loops', () => {
	it('detects repeated loops within 5 W', () => {
		const l1 = [sec({}), sec({ kind: 'climb', mode: 'cap', capW: 250, targetW: null })];
		const l2 = l1.map((s) => ({ ...s, loop: 2, targetW: s.targetW && s.targetW - 4 }));
		expect(loopsRepeat([...l1, ...l2])).toBe(true);
		expect(loopsRepeat(l1)).toBe(false);
		expect(loopsRepeat([...l1, { ...l2[0], targetW: 190 }, l2[1]])).toBe(false);
		expect(loopsRepeat([...l1, l2[0]])).toBe(false);
	});

	it('collapses the mockup course to loop 1 + LOOP 2 SAME', () => {
		const s = bikeSticker(exportPlan());
		expect(s.repeatLoops).toBe(1);
		expect(s.cells).toHaveLength(6);
		expect(s.cells[0].km).toBe('KM 0–17');
		expect(s.cells.map((c) => c.value.text)).toContain('SPIN');
		expect(s.cells.some((c) => c.value.text.startsWith('≤'))).toBe(true);
		expect(s.headline.unit).toBe('W');
	});

	it('uses km/h when there is no power data', () => {
		const d = exportPlan({ power: false });
		const s = bikeSticker(d);
		expect(s.headline.unit).toBe('km/h');
		expect(s.cells.every((c) => /^(\d+|SPIN)$/.test(c.value.text))).toBe(true);
		expect(bikeSubtitle(d.plan)).toMatch(/^\d+ km\/h average$/);
	});
});

describe('fuel text', () => {
	const item = (o: Partial<FuelItem>): FuelItem => ({
		atS: 0,
		leg: 'run',
		atM: 17000,
		what: 'Gel',
		note: '',
		carbsG: 25,
		caffeineMg: 0,
		fluidMl: 0,
		aidStation: false,
		...o
	});
	it('makes chips', () => {
		expect(fuelChip(item({ what: 'Cola from here to the finish' }))).toEqual({
			km: 'KM 17+',
			text: 'Cola',
			aid: false
		});
		expect(
			fuelChip(
				item({ leg: 'bike', atM: 40004, what: 'Aid station 1: swap bottle', aidStation: true })
			)
		).toEqual({ km: 'KM 40', text: 'Aid 1: swap bottle', aid: true });
	});
	it('summarises fuel for the lock screen', () => {
		const d = exportPlan();
		expect(bikeFuelLine(d)).toMatch(/^80 g carbs \/ h · aid km \d+/);
		expect(runFuelLine(d)).toMatch(/gel km \d+ · caffeine gel km \d+ · cola from km \d+/);
	});
});

describe('misc', () => {
	it('clock times wrap', () => {
		expect(clockAt('07:00', 3 * 3600 + 29 * 60 + 40)).toBe('10:30');
		expect(clockAt('07:00', -3 * 3600)).toBe('04:00');
		expect(clockAt('23:30', 3600)).toBe('00:30');
	});
	it('file names', () => {
		expect(exportFilename({ name: 'IRONMAN 70.3 Zürich!' }, 'stickers')).toBe(
			'pacecard-ironman-70-3-zurich-stickers.pdf'
		);
		expect(exportFilename({ name: '***' }, 'lockscreen')).toBe('pacecard-race-lockscreen.png');
		expect(slugify('a'.repeat(80))).toHaveLength(60);
	});
	it('allocWidths keeps a minimum and the total', () => {
		const w = allocWidths([100, 1, 1, 50], 200, 20);
		expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(200);
		expect(Math.min(...w)).toBeGreaterThanOrEqual(20);
		expect(allocWidths([1, 1, 1], 30, 20)).toEqual([10, 10, 10]);
	});
});
