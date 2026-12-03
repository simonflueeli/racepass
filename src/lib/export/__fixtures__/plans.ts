/** Test fixtures: real engine plans as the export page receives them, and real font metrics. */
import fs from 'node:fs';
import path from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { buildPlan } from '#lib/engine/index.ts';
import type { BikeSectionPlan, FuelItem } from '#lib/engine/types.ts';
import { mockupAthlete, mockupCourse, mockupSetup } from '#lib/engine/__fixtures__/helpers.ts';
import { FACES, FACE_LIST, type Face, type Measure } from '../draw.ts';
import type { ExportPlan } from '../data.ts';

const FONT_DIR = path.resolve('static/fonts');

export function fontBytes(): Record<Face, Uint8Array> {
	return Object.fromEntries(
		FACE_LIST.map((f) => [f, new Uint8Array(fs.readFileSync(path.join(FONT_DIR, FACES[f].file)))])
	) as Record<Face, Uint8Array>;
}

type FkFont = {
	unitsPerEm: number;
	layout: (t: string) => { advanceWidth: number };
	hasGlyphForCodePoint: (c: number) => boolean;
};

let fkFonts: Record<Face, FkFont> | null = null;
export function fkFont(face: Face): FkFont {
	fkFonts ??= Object.fromEntries(
		Object.entries(fontBytes()).map(([f, b]) => [f, fontkit.create(b) as unknown as FkFont])
	) as Record<Face, FkFont>;
	return fkFonts[face];
}

/** Same metrics pdf-lib uses (fontkit layout advance widths). */
export const measure: Measure = (text, face, size) => {
	const f = fkFont(face);
	return (f.layout(text).advanceWidth / f.unitsPerEm) * size;
};

export function exportPlan(opts: { power?: boolean; name?: string } = {}): ExportPlan {
	const course = mockupCourse();
	const athlete = opts.power === false ? { ...mockupAthlete, ftpW: null } : mockupAthlete;
	const plan = buildPlan(course, mockupSetup, athlete);
	return {
		race: {
			id: 'r1',
			name: opts.name ?? 'IRONMAN 70.3 Rapperswil-Jona',
			distanceType: '70.3',
			date: '2027-06-14',
			startTime: '07:00'
		},
		planVersion: 1,
		plan,
		athlete: { sweatLPerH: 0.9, ftpW: athlete.ftpW, hasPower: athlete.ftpW !== null },
		distances: { swimM: 1900, bikeM: 90000, runM: 21100 },
		course: {
			distanceM: course.distanceM,
			gainM: course.gainM,
			loops: course.loops,
			profile: course.profile.filter((_, i) => i % 4 === 0).map((p) => [p.d, p.ele]),
			aidStations: course.aidStations
		},
		firstName: 'Simon'
	};
}

/** A long single-loop course: `n` sections and many fuel items (stress test for pagination). */
export function longPlan(n: number): ExportPlan {
	const base = exportPlan();
	const len = 180000 / n;
	const kinds = ['flat', 'climb', 'descent', 'rolling'] as const;
	const sections: BikeSectionPlan[] = Array.from({ length: n }, (_, i) => {
		const kind = kinds[i % 4];
		return {
			sectionIndex: i,
			loop: 1,
			kind,
			label: `${kind[0].toUpperCase()}${kind.slice(1)} ${i + 1} with a rather long name`,
			startM: i * len,
			endM: (i + 1) * len,
			avgGrade: kind === 'climb' ? 0.06 : kind === 'descent' ? -0.05 : 0.005,
			targetW: kind === 'climb' || kind === 'descent' ? null : 200 + (i % 7),
			capW: kind === 'climb' ? 250 + (i % 9) : null,
			mode: kind === 'climb' ? 'cap' : kind === 'descent' ? 'spin' : 'steady',
			speedKmh: 30 + (i % 10),
			durationS: 600,
			cue: "Seated, don't chase riders, keep the cadence high and the shoulders relaxed all the way"
		};
	});
	const items: FuelItem[] = Array.from({ length: 40 }, (_, i) => ({
		atS: 3000 + i * 600,
		leg: i < 30 ? 'bike' : 'run',
		atM: i < 30 ? i * 6000 : (i - 30) * 4000,
		what: 'Caffeine gel with a long description of what to take',
		note: 'with water at the next aid station, sip slowly and keep the bottle in the cage',
		carbsG: 25,
		caffeineMg: i % 3 ? 0 : 75,
		fluidMl: 0,
		aidStation: i % 5 === 0
	}));
	return {
		...base,
		race: { ...base.race, name: 'An Extremely Long Race Name '.repeat(6).trim() },
		course: { ...base.course, loops: 1 },
		plan: {
			...base.plan,
			bike: { ...base.plan.bike, sections },
			fuel: { ...base.plan.fuel, items }
		}
	};
}
