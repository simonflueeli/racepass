/**
 * Full race plan PDF: A4 portrait. Page 1: summary, splits and bike sections; page 2: run blocks
 * and the fuel timeline. Tables continue on a new page (with their header repeated) when a long
 * course does not fit, so the usual plan is exactly two pages and nothing overflows the margins.
 */
import { formatDate, formatDuration, formatHM, formatKm, formatPace } from '#lib/format.ts';
import { Builder, COLORS, type Face, type Measure, type Page } from './draw.ts';
import { clockAt, hasPower, km, km1, type ExportPlan } from './data.ts';
import { sectionTargetShort, sectionTerrain } from '#lib/plan-format.ts';

export const A4_PORTRAIT = { width: 210, height: 297 } as const;

const M = 14;
const CW = A4_PORTRAIT.width - 2 * M;
const FOOTER_Y = A4_PORTRAIT.height - 8;
const BOTTOM = A4_PORTRAIT.height - M - 4;
const ROW_SIZE = 2.9;
const LINE_H = 3.6;

interface Col {
	title: string;
	w: number;
	align?: 'end';
	face?: Face;
	/** Wrap into up to two lines instead of truncating. */
	wrap?: boolean;
}

interface Row {
	cells: string[];
	fill?: string;
	/** Colour per cell (default ink). */
	colors?: (string | undefined)[];
}

class Flow {
	pages: Builder[] = [];
	b!: Builder;
	y = M;
	constructor(private measure: Measure) {
		this.newPage();
	}
	newPage() {
		this.b = new Builder(this.measure);
		this.pages.push(this.b);
		this.y = M;
	}
	get page() {
		return this.pages.length - 1;
	}
	ensure(h: number): boolean {
		if (this.y + h <= BOTTOM) return false;
		this.newPage();
		return true;
	}

	heading(title: string, sub = '') {
		this.ensure(9 + 6 + 7);
		const b = this.b;
		const w = b.text({
			x: M,
			y: this.y + 6,
			text: title,
			size: 6,
			face: 'numx',
			upper: true,
			maxW: CW * 0.6
		});
		if (sub) {
			b.text({
				x: M + w + 3,
				y: this.y + 6,
				text: sub,
				size: 3,
				fill: COLORS.muted,
				maxW: CW - w - 3
			});
		}
		this.y += 9;
	}

	private header(cols: Col[]) {
		const b = this.b;
		let x = M;
		for (const c of cols) {
			const pad = 1.5;
			b.text({
				x: c.align === 'end' ? x + c.w - pad : x + pad,
				y: this.y + 4,
				text: c.title,
				size: 2.4,
				face: 'bold',
				fill: COLORS.muted,
				upper: true,
				tracking: 0.04,
				anchor: c.align === 'end' ? 'end' : 'start',
				maxW: c.w - 2 * pad
			});
			x += c.w;
		}
		b.line(M, this.y + 6, M + CW, this.y + 6, COLORS.ink, 0.35);
		this.y += 6;
	}

	table(title: string, sub: string, cols: Col[], rows: Row[]) {
		this.heading(title, sub);
		this.header(cols);
		for (const r of rows) {
			const lines = cols.map((c, i) =>
				c.wrap
					? this.b.wrap(r.cells[i] ?? '', c.face ?? 'text', ROW_SIZE, c.w - 3, 2)
					: [r.cells[i] ?? '']
			);
			const n = Math.max(1, ...lines.map((l) => l.length));
			const h = 3 + n * LINE_H + 0.6;
			if (this.ensure(h)) {
				this.heading(`${title} (continued)`);
				this.header(cols);
			}
			const b = this.b;
			if (r.fill) b.rect(M, this.y, CW, h, { fill: r.fill });
			let x = M;
			cols.forEach((c, i) => {
				const pad = 1.5;
				lines[i].forEach((ln, li) => {
					b.text({
						x: c.align === 'end' ? x + c.w - pad : x + pad,
						y: this.y + 2 + (li + 1) * LINE_H,
						text: ln,
						size: c.face === 'numx' ? 3.9 : ROW_SIZE,
						face: c.face ?? 'text',
						fill: r.colors?.[i] ?? COLORS.ink,
						anchor: c.align === 'end' ? 'end' : 'start',
						maxW: c.w - 2 * pad,
						minSize: 2.3
					});
				});
				x += c.w;
			});
			b.line(M, this.y + h, M + CW, this.y + h, COLORS.line, 0.25);
			this.y += h;
		}
		this.y += 6;
	}
}

function summary(f: Flow, d: ExportPlan) {
	const b = f.b;
	const p = d.plan;
	b.text({
		x: M,
		y: M + 3,
		text: 'PACECARD · RACE PLAN',
		size: 2.7,
		face: 'bold',
		fill: COLORS.accentDark,
		tracking: 0.08
	});
	b.text({
		x: M + CW,
		y: M + 3,
		text: `Race Pass · plan v${d.planVersion}`,
		size: 2.7,
		fill: COLORS.muted,
		anchor: 'end'
	});
	b.text({
		x: M,
		y: M + 14,
		text: d.race.name,
		size: 10,
		face: 'numx',
		upper: true,
		maxW: CW,
		minSize: 6
	});
	const meta = [
		formatDate(d.race.date),
		`start ${d.race.startTime}`,
		d.race.distanceType === 'custom' ? 'custom distance' : d.race.distanceType,
		`swim ${formatKm(d.distances.swimM)} km · bike ${formatKm(d.distances.bikeM)} km · run ${formatKm(d.distances.runM)} km`,
		`+${Math.round(d.course.gainM)} m`
	]
		.filter(Boolean)
		.join(' · ');
	b.text({ x: M, y: M + 20, text: meta, size: 3.2, fill: COLORS.muted, maxW: CW });
	b.line(M, M + 24, M + CW, M + 24, COLORS.line, 0.3);

	const top = M + 28;
	b.text({
		x: M,
		y: top + 3,
		text: 'PREDICTED FINISH',
		size: 2.5,
		face: 'bold',
		fill: COLORS.muted,
		tracking: 0.06
	});
	b.text({ x: M, y: top + 20, text: formatDuration(p.totalS), size: 22, face: 'num', maxW: 78 });
	b.text({
		x: M,
		y: top + 26,
		text: `Likely ${formatHM(p.rangeS[0])} – ${formatHM(p.rangeS[1])}`,
		size: 3.2,
		fill: COLORS.muted
	});

	const power = hasPower(p);
	const stats: [string, string][] = [
		['Swim', `${formatPace(p.swim.paceSPer100m)} /100 m`],
		power
			? ['Bike average', `${Math.round(p.bike.avgW ?? 0)} W`]
			: ['Bike average', `${p.bike.avgKmh.toFixed(1)} km/h`],
		power
			? [
					'NP · IF',
					`${Math.round(p.bike.npW ?? 0)} W · ${p.bike.intensityFactor?.toFixed(2) ?? '–'}`
				]
			: ['Bike targets', 'speed (no power)'],
		['Run average', `${formatPace(p.run.avgPaceSPerKm)} /km`],
		['Carbs', `${Math.round(p.fuel.carbsGPerH)} g / h`],
		[
			'Fluid · sodium',
			`${Math.round(p.fuel.fluidMlPerH)} ml · ${Math.round(p.fuel.sodiumMgPerH)} mg`
		]
	];
	const gx = M + 84;
	const colW = (CW - 84) / 3;
	stats.forEach(([label, value], i) => {
		const x = gx + (i % 3) * colW;
		const y = top + Math.floor(i / 3) * 14;
		b.text({
			x,
			y: y + 3,
			text: label,
			size: 2.3,
			face: 'bold',
			fill: COLORS.muted,
			upper: true,
			maxW: colW - 2
		});
		b.text({ x, y: y + 10, text: value, size: 5.6, face: 'numx', maxW: colW - 3, minSize: 3.5 });
	});

	// Splits bar
	const sy = top + 34;
	b.text({
		x: M,
		y: sy + 3,
		text: 'SPLITS',
		size: 2.5,
		face: 'bold',
		fill: COLORS.muted,
		tracking: 0.06
	});
	const legs: [string, number, string][] = [
		[`Swim ${km1(d.distances.swimM)} km`, p.swimS, COLORS.swim],
		['T1', p.t1S, '#C9CCD3'],
		[`Bike ${km1(d.distances.bikeM)} km`, p.bikeS, COLORS.accent],
		['T2', p.t2S, '#C9CCD3'],
		[`Run ${km1(d.distances.runM)} km`, p.runS, COLORS.ink]
	];
	let bx = M;
	for (const [, s, color] of legs) {
		const w = (CW * s) / p.totalS;
		b.rect(bx, sy + 5, w, 3.5, { fill: color });
		bx += w;
	}
	let clock = 0;
	const cw = CW / legs.length;
	legs.forEach(([label, s], i) => {
		clock += s;
		const x = M + i * cw;
		b.text({ x, y: sy + 14, text: label, size: 2.6, face: 'bold', maxW: cw - 2, upper: true });
		b.text({
			x,
			y: sy + 21,
			text: formatDuration(s, s < 3600 ? 'ms' : 'hms'),
			size: 5.5,
			face: 'numx',
			maxW: cw - 2
		});
		b.text({
			x,
			y: sy + 25.5,
			text: `done ${clockAt(d.race.startTime, clock)}`,
			size: 2.6,
			fill: COLORS.muted,
			maxW: cw - 2
		});
	});
	f.y = sy + 33;
}

function bikeTable(f: Flow, d: ExportPlan) {
	const p = d.plan;
	const multi = d.course.loops > 1 || p.bike.sections.some((s) => s.loop > 1);
	const sub = [
		hasPower(p) && p.bike.npW !== null ? `NP ${Math.round(p.bike.npW)} W` : '',
		p.bike.intensityFactor !== null ? `IF ${p.bike.intensityFactor.toFixed(2)}` : '',
		`${p.bike.avgKmh.toFixed(1)} km/h average`,
		hasPower(p) ? '' : 'no power data: speed targets'
	]
		.filter(Boolean)
		.join(' · ');
	const loops = Math.max(1, d.course.loops);
	f.table(
		`Bike · ${km1(d.distances.bikeM)} km${multi ? ` · ${loops} loops` : ''}`,
		sub,
		[
			{ title: 'Km', w: 18, face: 'semi' },
			{ title: 'Section', w: 38 },
			{ title: 'Target', w: 22, face: 'numx', align: 'end' },
			{ title: 'Speed', w: 18, align: 'end' },
			{ title: 'Time', w: 16, align: 'end' },
			{ title: 'Cue', w: CW - 112, wrap: true }
		],
		p.bike.sections.map((s) => {
			const t = sectionTargetShort(s);
			return {
				cells: [
					`${km(s.startM)}–${km(s.endM)}`,
					multi ? `L${s.loop} · ${sectionTerrain(s)}` : sectionTerrain(s),
					t.text,
					`${s.speedKmh.toFixed(1)} km/h`,
					formatDuration(s.durationS, 'ms'),
					s.cue
				],
				colors: [undefined, undefined, t.kind === 'cap' ? COLORS.accentDark : undefined],
				fill: s.kind === 'climb' ? COLORS.ground : undefined
			};
		})
	);
}

function runTable(f: Flow, d: ExportPlan) {
	const p = d.plan;
	let t = p.swimS + p.t1S + p.bikeS + p.t2S;
	f.table(
		`Run · ${km1(d.distances.runM)} km`,
		`average ${formatPace(p.run.avgPaceSPerKm)} /km`,
		[
			{ title: 'Km', w: 30, face: 'semi' },
			{ title: 'Block', w: 50 },
			{ title: 'Pace', w: 30, face: 'numx', align: 'end' },
			{ title: 'Time', w: 30, align: 'end' },
			{ title: 'Clock at end', w: CW - 140, align: 'end' }
		],
		p.run.blocks.map((bl) => {
			const s = (bl.paceSPerKm * (bl.endM - bl.startM)) / 1000;
			t += s;
			return {
				cells: [
					`${km1(bl.startM)}–${km1(bl.endM)}`,
					bl.label[0].toUpperCase() + bl.label.slice(1),
					`${formatPace(bl.paceSPerKm)} /km`,
					formatDuration(s, 'ms'),
					clockAt(d.race.startTime, t)
				]
			};
		})
	);
}

function fuelTable(f: Flow, d: ExportPlan) {
	const fuel = d.plan.fuel;
	f.table(
		`Fuel · ${Math.round(fuel.carbsGPerH)} g carbs / h`,
		`${Math.round(fuel.fluidMlPerH)} ml fluid · ${Math.round(fuel.sodiumMgPerH)} mg sodium per hour`,
		[
			{ title: 'Race', w: 14, face: 'semi' },
			{ title: 'Clock', w: 14 },
			{ title: 'Where', w: 18 },
			{ title: 'What', w: 46, face: 'semi', wrap: true },
			{ title: 'Note', w: CW - 134, wrap: true },
			{ title: 'Carbs', w: 12, align: 'end' },
			{ title: 'Caff.', w: 13, align: 'end' },
			{ title: 'Fluid', w: 15, align: 'end' }
		],
		[...fuel.items]
			.sort((a, b) => a.atS - b.atS)
			.map((i) => ({
				cells: [
					i.atS < 0 ? `−${formatHM(-i.atS)}` : formatHM(i.atS),
					clockAt(d.race.startTime, i.atS),
					i.leg === 'pre' ? 'Morning' : `${i.leg === 'bike' ? 'Bike' : 'Run'} km ${km(i.atM ?? 0)}`,
					i.aidStation ? `${i.what} (aid)` : i.what,
					i.note,
					i.carbsG ? `${Math.round(i.carbsG)} g` : '',
					i.caffeineMg ? `${Math.round(i.caffeineMg)} mg` : '',
					i.fluidMl ? `${Math.round(i.fluidMl)} ml` : ''
				],
				fill: i.aidStation ? COLORS.ground : undefined
			}))
	);
	const note =
		"Test this in a long brick session first. Don't drink more than you sweat: your sweat rate is " +
		`about ${d.athlete.sweatLPerH.toFixed(1)} L per hour, and this plan stays at or below it.`;
	const lines = f.b.wrap(note, 'text', 2.9, CW, 3);
	f.ensure(lines.length * 4 + 2);
	lines.forEach((ln, i) => {
		f.b.text({ x: M, y: f.y + 3 + i * 4, text: ln, size: 2.9, fill: COLORS.muted });
	});
	f.y += lines.length * 4 + 2;
}

export function layoutPlanPdf(d: ExportPlan, measure: Measure): Page[] {
	const f = new Flow(measure);
	summary(f, d);
	bikeTable(f, d);
	// Run and fuel start on page 2 unless the bike table already spilled over.
	if (f.page === 0) f.newPage();
	runTable(f, d);
	fuelTable(f, d);
	const total = f.pages.length;
	return f.pages.map((b, i) => {
		b.text({
			x: M,
			y: FOOTER_Y,
			text: `Pacecard · ${d.race.name}`,
			size: 2.5,
			fill: COLORS.muted,
			maxW: CW - 30
		});
		b.text({
			x: M + CW,
			y: FOOTER_Y,
			text: `Page ${i + 1} of ${total}`,
			size: 2.5,
			fill: COLORS.muted,
			anchor: 'end'
		});
		return { ...A4_PORTRAIT, ops: b.ops };
	});
}
