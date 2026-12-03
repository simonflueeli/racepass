/**
 * Engine text keys: in English the translation must equal the engine's own English string, so
 * the UI shows exactly what it showed before 1.3.1; in German every keyed output is translated;
 * old stored plans without keys still render (English text, legacy section labels recognised).
 */
import { describe, expect, it } from 'vitest';
import { buildPlan } from '#lib/engine/index.ts';
import {
	mockupAthlete,
	mockupCourse,
	mockupSetup,
	setupFor,
	simpleCourse
} from '#lib/engine/__fixtures__/helpers.ts';
import { withLocale } from './index.ts';
import {
	bikeCue,
	cheerLabel,
	cheerNote,
	fuelNote,
	fuelWhat,
	runBlockLabel,
	sectionLabel,
	sectionLabelKey
} from './engine-text.ts';

const plans = [
	buildPlan(mockupCourse(), mockupSetup, mockupAthlete),
	buildPlan(simpleCourse(180, 2), setupFor('full'), mockupAthlete),
	buildPlan(
		simpleCourse(40, 1),
		setupFor('olympic', { conditions: { tempC: 32, windMS: 7, windFromDeg: 200 } }),
		{ ...mockupAthlete, ftpW: null, position: 'road' as const }
	)
];

describe('engine text in English equals the engine output', () => {
	it.each(plans.map((p, i) => [i, p] as const))('plan %i', (_, plan) => {
		for (const s of plan.bike.sections) {
			expect(s.labelKey, s.label).toBeDefined();
			expect(sectionLabel(s)).toBe(s.label);
			expect(s.cueParts?.length, s.cue).toBeGreaterThan(0);
			expect(bikeCue(s)).toBe(s.cue);
		}
		for (const f of plan.fuel.items) {
			expect(f.whatKey, f.what).toBeDefined();
			expect(fuelWhat(f)).toBe(f.what);
			expect(fuelNote(f)).toBe(f.note);
		}
		for (const c of plan.cheer) {
			expect(c.labelKey, c.label).toBeDefined();
			expect(cheerLabel(c)).toBe(c.label);
			expect(cheerNote(c)).toBe(c.note);
		}
		for (const b of plan.run.blocks) expect(runBlockLabel(b.label)).toBe(b.label);
	});
});

describe('engine text in German', () => {
	it('translates every keyed output', () => {
		const plan = plans[0];
		withLocale('de', () => {
			for (const s of plan.bike.sections) {
				expect(bikeCue(s), s.cue).not.toBe(s.cue);
			}
			// "Gel" is the same word in German; everything else differs.
			for (const f of plan.fuel.items)
				if (f.whatKey?.key !== 'gel') expect(fuelWhat(f), f.what).not.toBe(f.what);
			for (const c of plan.cheer) expect(cheerLabel(c), c.label).not.toBe(c.label);
			expect(plan.cheer.map(cheerLabel)).toContain('Ziellinie');
			expect(runBlockLabel('hold back')).toBe('zurückhalten');
		});
	});
});

describe('legacy plans without keys', () => {
	it('fall back to the stored English text', () => {
		withLocale('de', () => {
			expect(bikeCue({ cue: 'Old cue text', cueParts: undefined })).toBe('Old cue text');
			expect(fuelWhat({ what: 'Gel', whatKey: undefined })).toBe('Gel');
			expect(fuelNote({ note: 'km 5 · x', noteKey: undefined })).toBe('km 5 · x');
			expect(cheerLabel({ label: 'Finish line', labelKey: undefined })).toBe('Finish line');
			// An unknown key (written by a newer engine) also falls back.
			expect(fuelWhat({ what: 'Future', whatKey: { key: 'notAKey' as 'gel', params: {} } })).toBe(
				'Future'
			);
		});
	});
	it('recognise the old English section labels', () => {
		expect(sectionLabelKey({ label: 'Climb 2' })).toEqual({ key: 'climb', n: 2 });
		expect(sectionLabelKey({ label: 'Run-in' })).toEqual({ key: 'runIn', n: undefined });
		expect(sectionLabelKey({ label: 'Lakeside' })).toBeNull();
		withLocale('de', () => {
			expect(sectionLabel({ label: 'Climb 2' })).toBe('Anstieg 2');
			expect(sectionLabel({ label: 'Descent' })).toBe('Abfahrt');
			expect(sectionLabel({ label: 'Lakeside' })).toBe('Lakeside');
		});
	});
});
