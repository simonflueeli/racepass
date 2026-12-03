/**
 * Sticker sheet (mockup "Print · Sticker sheet"): A4 landscape, every sticker at its real size in
 * millimetres. Top tube 230 × 30 mm (+ bike fuel cues by km), run 150 × 28 mm (+ run fuel cues),
 * stem 50 × 50 mm, transition box lids 120 × 30 mm. Stickers flow onto further pages when a long
 * course needs more strips than fit, so nothing is ever drawn outside the printable area.
 */
import { formatDuration, formatDate, formatPace } from '#lib/format.ts';
import { m } from '#lib/i18n/index.ts';
import { runBlockLabel } from '#lib/i18n/engine-text.ts';
import { Builder, COLORS, allocWidths, roundedRectPath, type Measure, type Page } from './draw.ts';
import {
	bikeSticker,
	fuelChips,
	km,
	km1,
	legTimes,
	hasPower,
	type ExportPlan,
	type FuelChip,
	type StickerCell
} from './data.ts';

export const A4_LANDSCAPE = { width: 297, height: 210 } as const;

export const STICKER = {
	topTube: { w: 230, h: 30 },
	run: { w: 150, h: 28 },
	stem: { w: 50, h: 50 },
	lid: { w: 120, h: 30 }
} as const;

const MARGIN = 10;
const GAP = 5;
const LABEL_H = 4.5;
/** Space between a sticker and its dashed cut line. */
const CUT = 2;
const STRIP_GAP = 1.5;
const CHIP_H = 7;
const BORDER = 0.5;
const MIN_CELL = 16;
const BIKE_HEAD_W = 30;
const LOOP_W = 22;
const MAX_STRIPS = 4;
const BIKE_CHIPS_PER_ROW = 4;
const RUN_CHIPS_PER_ROW = 4;
const MAX_CHIP_ROWS = 3;

interface Item {
	label: string;
	/** Sticker area (without the cut margin). */
	w: number;
	h: number;
	draw: (b: Builder, x: number, y: number) => void;
}

const ink = COLORS.ink;

function stickerFrame(b: Builder, x: number, y: number, w: number, h: number, r = 1.5) {
	b.rect(x, y, w, h, { fill: COLORS.white, r });
}

function stickerBorder(b: Builder, x: number, y: number, w: number, h: number, r = 1.5) {
	b.rect(x, y, w, h, { stroke: ink, sw: BORDER, r });
}

/** Text block of a strip cell: km label (top), big value (middle), cue (bottom). */
function cellText(
	b: Builder,
	x: number,
	y: number,
	w: number,
	h: number,
	o: {
		top: string;
		big: string;
		bottom: string;
		bigSize: number;
		fg?: string;
		topFg?: string;
		tri?: 'up' | 'down';
		unit?: string;
	}
) {
	const pad = Math.min(2.4, w * 0.12);
	const inner = w - 2 * pad;
	const fg = o.fg ?? ink;
	const triW = o.tri ? 2.6 : 0;
	const topW = b.text({
		x: x + pad,
		y: y + 5,
		text: o.top,
		size: 2.7,
		face: 'bold',
		fill: o.topFg ?? fg,
		maxW: inner - triW,
		minSize: 2
	});
	if (o.tri) b.triangle(x + pad + topW + 1.5, y + 4.05, 1.8, o.tri, o.topFg ?? fg);
	const bigY = y + h * 0.66;
	if (o.unit) {
		const unitW = b.width(` ${o.unit}`, 'numx', 4.2);
		const vw = b.text({
			x: x + pad,
			y: bigY,
			text: o.big,
			size: o.bigSize,
			face: 'num',
			fill: fg,
			maxW: inner - unitW,
			minSize: o.bigSize * 0.5
		});
		b.text({ x: x + pad + vw, y: bigY, text: ` ${o.unit}`, size: 4.2, face: 'numx', fill: fg });
	} else {
		b.text({
			x: x + pad,
			y: bigY,
			text: o.big,
			size: o.bigSize,
			face: 'num',
			fill: fg,
			maxW: inner,
			minSize: o.bigSize * 0.5
		});
	}
	b.text({
		x: x + pad,
		y: y + h - 2.6,
		text: o.bottom,
		size: 2.4,
		face: 'bold',
		fill: fg,
		maxW: inner,
		minSize: 1.8,
		upper: true,
		tracking: 0.03
	});
}

/** Splits cells into strips of at least MIN_CELL mm per cell; caps at MAX_STRIPS. */
export function chunkCells(
	cells: StickerCell[],
	withLoopCell: boolean
): { strips: StickerCell[][]; hidden: number } {
	const avail = STICKER.topTube.w - BIKE_HEAD_W;
	const per = Math.floor(avail / MIN_CELL);
	const perLast = Math.floor((avail - (withLoopCell ? LOOP_W : 0)) / MIN_CELL);
	const strips: StickerCell[][] = [];
	let rest = cells;
	while (rest.length) {
		if (rest.length <= perLast) {
			strips.push(rest);
			rest = [];
		} else {
			// Keep the strips balanced so the last one is not a stub.
			const remainingStrips = Math.ceil((rest.length - perLast) / per) + 1;
			const take = Math.min(per, Math.ceil(rest.length / remainingStrips));
			strips.push(rest.slice(0, take));
			rest = rest.slice(take);
		}
	}
	if (strips.length <= MAX_STRIPS) return { strips, hidden: 0 };
	const kept = strips.slice(0, MAX_STRIPS);
	const shown = kept.reduce((a, s) => a + s.length, 0) - 1;
	const hidden = cells.length - shown;
	const last = kept[MAX_STRIPS - 1];
	last[last.length - 1] = {
		km: `+${hidden}`,
		kind: 'flat',
		value: { text: m.sticker_more(), accent: false },
		cue: m.sticker_see_pdf(),
		weight: last[last.length - 1].weight
	};
	return { strips: kept, hidden };
}

/** Chips in rows; when there are more than fit, the last chip says how many are left out. */
export function chipRows(chips: FuelChip[], perRow: number, maxRows: number): FuelChip[][] {
	let list = chips;
	const max = perRow * maxRows;
	if (list.length > max) {
		const keep = list.slice(0, max - 1);
		list = [
			...keep,
			{ km: `+${list.length - keep.length}`, text: m.sticker_more_in_pdf(), aid: false }
		];
	}
	const rows: FuelChip[][] = [];
	for (let i = 0; i < list.length; i += perRow) rows.push(list.slice(i, i + perRow));
	return rows;
}

function drawChips(b: Builder, x: number, y: number, w: number, rows: FuelChip[][], per: number) {
	const cw = (w - STRIP_GAP * (per - 1)) / per;
	rows.forEach((row, r) => {
		row.forEach((c, i) => {
			const cx = x + i * (cw + STRIP_GAP);
			const cy = y + r * (CHIP_H + STRIP_GAP);
			b.rect(cx, cy, cw, CHIP_H, {
				fill: c.aid ? COLORS.accent : COLORS.white,
				stroke: ink,
				sw: BORDER,
				r: 1.2
			});
			b.text({
				x: cx + 2,
				y: cy + CHIP_H / 2 + 0.95,
				text: `${c.km} · ${c.text}`,
				size: 2.6,
				face: 'bold',
				maxW: cw - 4,
				minSize: 2,
				upper: true
			});
		});
	});
}

const chipsHeight = (rows: number) =>
	rows ? STRIP_GAP + rows * CHIP_H + (rows - 1) * STRIP_GAP : 0;

function bikeItem(d: ExportPlan): Item {
	const s = bikeSticker(d);
	const { strips } = chunkCells(s.cells, s.repeatLoops > 0);
	const rows = chipRows(fuelChips(d.plan.fuel.items, 'bike'), BIKE_CHIPS_PER_ROW, MAX_CHIP_ROWS);
	const { w, h: sh } = STICKER.topTube;
	const h = strips.length * sh + (strips.length - 1) * STRIP_GAP + chipsHeight(rows.length);
	const power = hasPower(d.plan);
	const label =
		(strips.length > 1
			? m.sticker_top_tube_strips({ n: strips.length, w, h: sh })
			: m.sticker_top_tube({ w, h: sh })) + (rows.length ? ` · ${m.sticker_fuel_cues()}` : '');

	return {
		label,
		w,
		h,
		draw(b, x, y) {
			strips.forEach((cells, si) => {
				const sy = y + si * (sh + STRIP_GAP);
				const last = si === strips.length - 1;
				const loopW = last && s.repeatLoops ? LOOP_W : 0;
				stickerFrame(b, x, sy, w, sh);
				b.path(roundedRectPath(x, sy, BIKE_HEAD_W, sh, [1.5, 0, 0, 1.5]), { fill: ink });
				cellText(b, x, sy, BIKE_HEAD_W, sh, {
					top:
						strips.length > 1
							? m.sticker_bike_strip({ i: si + 1, n: strips.length })
							: s.loops === 1
								? m.sticker_bike_loop({ n: s.loops })
								: m.sticker_bike_loops({ n: s.loops }),
					big: s.headline.value,
					unit: s.headline.unit,
					bottom: s.carbsLine,
					bigSize: 10.5,
					fg: COLORS.white,
					topFg: COLORS.accentSoft
				});
				const widths = allocWidths(
					cells.map((c) => c.weight),
					w - BIKE_HEAD_W - loopW,
					Math.min(MIN_CELL, (w - BIKE_HEAD_W - loopW) / cells.length)
				);
				let cx = x + BIKE_HEAD_W;
				cells.forEach((c, i) => {
					const cw = widths[i];
					if (c.value.accent) b.rect(cx, sy, cw, sh, { fill: COLORS.accent });
					if (i > 0) b.line(cx, sy, cx, sy + sh, ink, BORDER);
					cellText(b, cx, sy, cw, sh, {
						top: c.km,
						big: c.value.text,
						bottom: c.cue,
						bigSize: 11,
						tri: c.kind === 'climb' ? 'up' : c.kind === 'descent' ? 'down' : undefined
					});
					cx += cw;
				});
				if (loopW) {
					b.path(roundedRectPath(cx, sy, loopW, sh, [0, 1.5, 1.5, 0]), { fill: COLORS.ground });
					b.line(cx, sy, cx, sy + sh, ink, BORDER);
					cellText(b, cx, sy, loopW, sh, {
						top:
							s.repeatLoops === 1
								? m.sticker_loop_2()
								: m.sticker_loops_2_n({ n: s.repeatLoops + 1 }),
						big: m.sticker_same(),
						bottom: power ? m.sticker_hr_power() : m.sticker_hr_ease(),
						bigSize: 7.5
					});
				}
				stickerBorder(b, x, sy, w, sh);
				if (!last) cutLine(b, x - CUT, sy + sh + STRIP_GAP / 2, x + w + CUT);
			});
			if (rows.length) {
				const cy = y + strips.length * sh + (strips.length - 1) * STRIP_GAP + STRIP_GAP;
				drawChips(b, x, cy, w, rows, BIKE_CHIPS_PER_ROW);
			}
		}
	};
}

function runItem(d: ExportPlan): Item {
	const { w, h: bh } = STICKER.run;
	const run = d.plan.run;
	const rows = chipRows(fuelChips(d.plan.fuel.items, 'run'), RUN_CHIPS_PER_ROW, 2);
	const headW = 26;
	return {
		label: m.sticker_run_label({ w, h: bh }),
		w,
		h: bh + chipsHeight(rows.length),
		draw(b, x, y) {
			stickerFrame(b, x, y, w, bh);
			b.path(roundedRectPath(x, y, headW, bh, [1.5, 0, 0, 1.5]), { fill: ink });
			cellText(b, x, y, headW, bh, {
				top: m.sticker_run_head({ km: km1(d.distances.runM) }),
				big: legTimes(d.plan).run,
				bottom: m.sticker_pace_avg({ pace: formatPace(run.avgPaceSPerKm) }),
				bigSize: 9,
				fg: COLORS.white,
				topFg: COLORS.accentSoft
			});
			const blocks = run.blocks;
			const cw = (w - headW) / Math.max(1, blocks.length);
			blocks.forEach((bl, i) => {
				const cx = x + headW + i * cw;
				const last = i === blocks.length - 1;
				if (last) {
					b.path(roundedRectPath(cx, y, cw, bh, [0, 1.5, 1.5, 0]), { fill: COLORS.accent });
				}
				if (i > 0) b.line(cx, y, cx, y + bh, ink, BORDER);
				cellText(b, cx, y, cw, bh, {
					top: `${i === 0 ? m.sticker_km_prefix() : ''}${km(bl.startM)}–${km(bl.endM)}`,
					big: formatPace(bl.paceSPerKm),
					bottom: runBlockLabel(bl.label),
					bigSize: 10
				});
			});
			stickerBorder(b, x, y, w, bh);
			if (rows.length) drawChips(b, x, y + bh + STRIP_GAP, w, rows, RUN_CHIPS_PER_ROW);
		}
	};
}

function stemItem(d: ExportPlan): Item {
	const { w, h } = STICKER.stem;
	const legs = legTimes(d.plan);
	return {
		label: m.sticker_stem_label({ w, h }),
		w,
		h,
		draw(b, x, y) {
			stickerFrame(b, x, y, w, h, 2.5);
			const pad = 3.2;
			b.text({ x: x + pad, y: y + 6.5, text: m.sticker_target_caps(), size: 2.9, face: 'bold' });
			b.text({
				x: x + pad,
				y: y + 27,
				text: legs.total,
				size: 17,
				face: 'num',
				maxW: w - 2 * pad,
				minSize: 9
			});
			b.line(x + pad, y + 33, x + w - pad, y + 33, ink, BORDER);
			const colW = (w - 2 * pad - 2 * 1.2) / 3;
			const cols: [string, string][] = [
				[COLORS.swim, legs.swim],
				[COLORS.accent, legs.bike],
				[ink, legs.run]
			];
			cols.forEach(([color, t], i) => {
				const cx = x + pad + i * (colW + 1.2);
				b.rect(cx, y + 35.5, colW, 1.4, { fill: color, r: 0.5 });
				b.text({ x: cx, y: y + 43.5, text: t, size: 5.2, face: 'numx', maxW: colW, minSize: 3.5 });
			});
			stickerBorder(b, x, y, w, h, 2.5);
		}
	};
}

const T1_LIST = () => [m.sticker_t1_1(), m.sticker_t1_2(), m.sticker_t1_3(), m.sticker_t1_4()];
const T2_LIST = () => [m.sticker_t2_1(), m.sticker_t2_2(), m.sticker_t2_3(), m.sticker_t2_4()];

function lidItem(which: 'T1' | 'T2', seconds: number, list: string[]): Item {
	const { w, h } = STICKER.lid;
	return {
		label: m.sticker_lid_label({ which, w, h }),
		w,
		h,
		draw(b, x, y) {
			stickerFrame(b, x, y, w, h);
			b.text({ x: x + 4, y: y + 15, text: which, size: 12, face: 'num' });
			b.text({
				x: x + 4,
				y: y + 22,
				text: formatDuration(seconds, 'ms'),
				size: 3.2,
				face: 'bold',
				fill: COLORS.muted
			});
			b.line(x + 22, y + 4, x + 22, y + h - 4, ink, BORDER);
			const colW = (w - 22 - 4 - 4) / 2;
			list.slice(0, 4).forEach((item, i) => {
				const cx = x + 26 + (i % 2) * (colW + 2);
				const cy = y + 9 + Math.floor(i / 2) * 11;
				b.rect(cx, cy - 3, 3.4, 3.4, { stroke: ink, sw: 0.4, r: 0.4 });
				b.text({
					x: cx + 5.2,
					y: cy - 0.1,
					text: item,
					size: 3.2,
					face: 'semi',
					maxW: colW - 6,
					minSize: 2.4
				});
			});
			stickerBorder(b, x, y, w, h);
		}
	};
}

function cutLine(b: Builder, x1: number, y: number, x2: number) {
	b.ops.push({
		t: 'path',
		d: `M${x1} ${y}L${x2} ${y}`,
		stroke: COLORS.cut,
		sw: 0.3
	});
}

function sheetHeader(b: Builder, d: ExportPlan, first: boolean): number {
	const { width } = A4_LANDSCAPE;
	const right = width - MARGIN;
	const meta = [m.sticker_sheet_title(), d.race.name, formatDate(d.race.date)]
		.filter(Boolean)
		.join(' · ');
	if (!first) {
		b.text({
			x: MARGIN,
			y: MARGIN + 4,
			text: `${meta} · ${m.sticker_continued()}`,
			size: 3,
			face: 'semi',
			fill: COLORS.muted,
			maxW: width - 2 * MARGIN
		});
		b.line(MARGIN, MARGIN + 7, right, MARGIN + 7, COLORS.line, 0.3);
		return MARGIN + 7;
	}
	b.text({
		x: MARGIN,
		y: MARGIN + 4.5,
		text: meta,
		size: 3.2,
		face: 'semi',
		fill: COLORS.muted,
		maxW: 190
	});
	const target = m.sticker_target({ time: formatDuration(d.plan.totalS) });
	b.text({
		x: MARGIN,
		y: MARGIN + 14,
		text: d.firstName ? `${d.firstName} · ${target}` : target,
		size: 8.5,
		face: 'numx',
		maxW: 190,
		minSize: 5,
		upper: true
	});
	b.text({
		x: right,
		y: MARGIN + 8,
		text: m.sticker_print_100(),
		size: 2.9,
		fill: COLORS.muted,
		anchor: 'end'
	});
	b.text({
		x: right,
		y: MARGIN + 12.5,
		text: m.sticker_cut(),
		size: 2.9,
		fill: COLORS.muted,
		anchor: 'end'
	});
	b.line(MARGIN, MARGIN + 18, right, MARGIN + 18, COLORS.line, 0.3);
	return MARGIN + 18;
}

function placeItem(b: Builder, it: Item, x: number, y: number) {
	b.text({
		x: x + 0.5,
		y: y + 3.2,
		text: it.label,
		size: 2.8,
		face: 'semi',
		fill: COLORS.muted,
		maxW: Math.max(it.w + 2 * CUT, 60)
	});
	const by = y + LABEL_H;
	b.rect(x, by, it.w + 2 * CUT, it.h + 2 * CUT, {
		stroke: COLORS.cut,
		sw: 0.35,
		r: 2.5,
		dash: [1.5, 1]
	});
	it.draw(b, x + CUT, by + CUT);
}

export function stickerItems(d: ExportPlan): Item[] {
	return [
		bikeItem(d),
		runItem(d),
		stemItem(d),
		lidItem('T1', d.plan.t1S, T1_LIST()),
		lidItem('T2', d.plan.t2S, T2_LIST())
	];
}

/** Lays out the sheet; returns one or more A4 landscape pages in millimetres. */
export function layoutStickerSheet(d: ExportPlan, measure: Measure): Page[] {
	const { width, height } = A4_LANDSCAPE;
	const right = width - MARGIN;
	const bottom = height - MARGIN;
	const pages: Page[] = [];
	let b = new Builder(measure);
	let top = sheetHeader(b, d, true) + GAP;
	let x = MARGIN;
	let rowH = 0;

	const newPage = () => {
		pages.push({ ...A4_LANDSCAPE, ops: b.ops });
		b = new Builder(measure);
		top = sheetHeader(b, d, false) + GAP;
		x = MARGIN;
		rowH = 0;
	};

	for (const it of stickerItems(d)) {
		const bw = it.w + 2 * CUT;
		const bh = LABEL_H + it.h + 2 * CUT;
		if (x > MARGIN && x + bw > right) {
			top += rowH + GAP;
			x = MARGIN;
			rowH = 0;
		}
		if (top + bh > bottom) newPage();
		placeItem(b, it, x, top);
		x += bw + GAP + 3;
		rowH = Math.max(rowH, bh);
	}
	pages.push({ ...A4_LANDSCAPE, ops: b.ops });
	return pages;
}
