import { describe, expect, it } from 'vitest';
import { Builder, FACE_LIST, type Op, type Page } from './draw.ts';
import { A4_LANDSCAPE, STICKER, chunkCells, layoutStickerSheet } from './sticker.ts';
import { A4_PORTRAIT, layoutPlanPdf } from './plan-pdf.ts';
import { LOCK_SCREEN, layoutLockScreen } from './lockscreen.ts';
import { bikeSticker } from './data.ts';
import { exportPlan, fkFont, longPlan, measure } from './__fixtures__/plans.ts';

const b = new Builder(measure);
type TextOp = Extract<Op, { t: 'text' }>;
const texts = (p: Page) => p.ops.filter((o): o is TextOp => o.t === 'text');
const allText = (pages: Page[]) => pages.flatMap((p) => texts(p).map((t) => t.text)).join('\n');

function expectInside(p: Page, margin: number, bottomMargin = margin) {
	const eps = 0.01;
	for (const o of p.ops) {
		if (o.t === 'rect') {
			expect(o.x).toBeGreaterThanOrEqual(-eps);
			expect(o.y).toBeGreaterThanOrEqual(-eps);
			expect(o.x + o.w).toBeLessThanOrEqual(p.width + eps);
			expect(o.y + o.h).toBeLessThanOrEqual(p.height + eps);
		} else if (o.t === 'text') {
			const w = b.width(o.text, o.face, o.size, o.tracking);
			expect(o.x, o.text).toBeGreaterThanOrEqual(margin - eps);
			expect(o.x + w, o.text).toBeLessThanOrEqual(p.width - margin + eps);
			expect(o.y, o.text).toBeLessThanOrEqual(p.height - bottomMargin + eps);
			expect(o.y - o.size * 0.75, o.text).toBeGreaterThanOrEqual(margin - eps);
		}
	}
}

/** Every text inside a dashed cut box stays inside it horizontally. */
function expectTextInCutBoxes(p: Page) {
	const boxes = p.ops.filter((o) => o.t === 'rect' && o.dash) as Extract<Op, { t: 'rect' }>[];
	for (const t of texts(p)) {
		const box = boxes.find((r) => t.x >= r.x && t.x <= r.x + r.w && t.y >= r.y && t.y <= r.y + r.h);
		if (!box) continue;
		expect(t.x + b.width(t.text, t.face, t.size, t.tracking), t.text).toBeLessThanOrEqual(
			box.x + box.w
		);
	}
}

describe('fonts', () => {
	it('cover every character the layouts print', () => {
		const pages = [
			...layoutStickerSheet(exportPlan(), measure),
			...layoutPlanPdf(exportPlan(), measure),
			layoutLockScreen(exportPlan(), measure),
			...layoutStickerSheet(exportPlan({ power: false }), measure)
		];
		for (const face of FACE_LIST) {
			const chars = new Set(
				pages.flatMap((p) =>
					texts(p)
						.filter((t) => t.face === face)
						.flatMap((t) => [...t.text])
				)
			);
			for (const c of chars) {
				expect(fkFont(face).hasGlyphForCodePoint(c.codePointAt(0)!), `${face} ${c}`).toBe(true);
			}
		}
	});
});

describe('sticker sheet', () => {
	it('fits the mockup plan on one A4 landscape page with true-size stickers', () => {
		const pages = layoutStickerSheet(exportPlan(), measure);
		expect(pages).toHaveLength(1);
		expect(pages[0]).toMatchObject(A4_LANDSCAPE);
		expectInside(pages[0], 10);
		expectTextInCutBoxes(pages[0]);
		const rects = pages[0].ops.filter((o) => o.t === 'rect' && o.stroke === '#0E1116' && !o.dash);
		const has = (w: number, h: number) =>
			rects.some((r) => r.t === 'rect' && r.w === w && r.h === h);
		expect(has(STICKER.topTube.w, STICKER.topTube.h)).toBe(true);
		expect(has(STICKER.run.w, STICKER.run.h)).toBe(true);
		expect(has(STICKER.stem.w, STICKER.stem.h)).toBe(true);
		expect(has(STICKER.lid.w, STICKER.lid.h)).toBe(true);
		const text = allText(pages);
		expect(text).toContain('SIMON · TARGET');
		expect(text).toContain('KM 0–17');
		expect(text).toContain('SAME');
		expect(text).toMatch(/≤25\d/);
		expect(text).toContain('KM 40 · AID 1: SWAP BOTTLE');
		expect(text).toContain('KM 17+ · COLA');
	});

	it('prints speeds when there is no power meter', () => {
		const pages = layoutStickerSheet(exportPlan({ power: false }), measure);
		expect(pages).toHaveLength(1);
		const text = allText(pages);
		expect(text).toContain('km/h');
		expect(text).not.toMatch(/≤\d/);
		expect(text).toContain('EASE IF HR ↑');
	});

	it('splits long courses into strips and pages without overflow', () => {
		const d = longPlan(30);
		const { strips } = chunkCells(bikeSticker(d).cells, false);
		expect(strips.length).toBe(3);
		for (const s of strips) expect(s.length).toBeLessThanOrEqual(12);
		const pages = layoutStickerSheet(d, measure);
		expect(pages.length).toBeGreaterThan(1);
		for (const p of pages) {
			expect(p).toMatchObject(A4_LANDSCAPE);
			expectInside(p, 10);
			expectTextInCutBoxes(p);
		}
		expect(allText(pages)).toContain('BIKE · 3/3');
		expect(allText(pages)).toContain('MORE IN THE PLAN PDF');
	});

	it('caps absurd section counts with a MORE cell', () => {
		const { strips, hidden } = chunkCells(bikeSticker(longPlan(80)).cells, false);
		expect(strips).toHaveLength(4);
		expect(hidden).toBeGreaterThan(0);
		expect(strips[3][strips[3].length - 1].value.text).toBe('MORE');
	});
});

describe('plan PDF', () => {
	it('is two A4 portrait pages for the mockup plan', () => {
		const pages = layoutPlanPdf(exportPlan(), measure);
		expect(pages).toHaveLength(2);
		for (const p of pages) {
			expect(p).toMatchObject(A4_PORTRAIT);
			expectInside(p, 14, 6);
		}
		const p1 = texts(pages[0]).map((t) => t.text);
		const p2 = texts(pages[1]).map((t) => t.text);
		expect(p1).toContain('PREDICTED FINISH');
		expect(p1.some((t) => t.startsWith('BIKE · 90 KM'))).toBe(true);
		expect(p1).toContain('Page 1 of 2');
		expect(p2.some((t) => t.startsWith('RUN · 21.1 KM'))).toBe(true);
		expect(p2.some((t) => t.startsWith('FUEL · 80 G'))).toBe(true);
		expect(p2).toContain('Breakfast');
	});

	it('handles no power data', () => {
		const text = allText(layoutPlanPdf(exportPlan({ power: false }), measure));
		expect(text).toContain('no power data: speed targets');
		expect(text).not.toMatch(/≤\d/);
		expect(text).not.toMatch(/^\d+ W$/m);
		expect(text).toMatch(/^\d+ km\/h$/m);
	});

	it('continues long tables on more pages, inside the margins', () => {
		const pages = layoutPlanPdf(longPlan(60), measure);
		expect(pages.length).toBeGreaterThan(2);
		for (const p of pages) expectInside(p, 14, 6);
		expect(allText(pages)).toContain('BIKE · 90 KM (CONTINUED)');
		expect(allText(pages)).toContain(`Page ${pages.length} of ${pages.length}`);
	});
});

describe('lock screen', () => {
	it('is a phone-sized image with the target, legs and fuel cues', () => {
		const p = layoutLockScreen(exportPlan(), measure);
		expect(p.width).toBe(LOCK_SCREEN.width);
		expect(p.height).toBe(LOCK_SCREEN.height);
		expectInside(p, 0);
		const text = texts(p).map((t) => t.text);
		expect(text[0]).toBe('IRONMAN 70.3 RAPPERSWIL-JONA · 14 JUN');
		expect(text).toContain('Bike fuel');
		expect(text).toContain('Run fuel');
		expect(text.some((t) => /^\d:\d\d$/.test(t))).toBe(true);
		expect(text.some((t) => /→/.test(t))).toBe(true);
		expect(p.ops.some((o) => o.t === 'path' && o.stroke === '#FF5A1F')).toBe(true);
	});

	it('fits a very long race name', () => {
		const p = layoutLockScreen(longPlan(10), measure);
		expectInside(p, 0);
		expect(texts(p)[0].text.endsWith('…')).toBe(true);
	});
});
