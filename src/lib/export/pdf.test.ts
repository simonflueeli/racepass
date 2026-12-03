import { describe, expect, it } from 'vitest';
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { PT_PER_MM, renderPdf } from './pdf.ts';
import { layoutStickerSheet } from './sticker.ts';
import { layoutPlanPdf } from './plan-pdf.ts';
import { exportPlan, fontBytes } from './__fixtures__/plans.ts';

async function load(bytes: Uint8Array) {
	return PDFDocument.load(bytes);
}

function embeddedFonts(doc: PDFDocument): number {
	let count = 0;
	for (const [, obj] of doc.context.enumerateIndirectObjects()) {
		if (obj instanceof PDFDict && obj.get(PDFName.of('FontFile2'))) count++;
	}
	return count;
}

describe('PDF output', () => {
	const fonts = fontBytes();

	it('sticker sheet is A4 landscape at true size with embedded fonts', async () => {
		const bytes = await renderPdf(fonts, (m) => layoutStickerSheet(exportPlan(), m), {
			title: 'Stickers',
			subject: 's'
		});
		const doc = await load(bytes);
		expect(doc.getPageCount()).toBe(1);
		const { width, height } = doc.getPage(0).getSize();
		// 297 × 210 mm = 841.89 × 595.28 pt
		expect(width).toBeCloseTo(841.89, 1);
		expect(height).toBeCloseTo(595.28, 1);
		expect(width / PT_PER_MM).toBeCloseTo(297, 3);
		expect(embeddedFonts(doc)).toBe(5);
		expect(doc.getTitle()).toBe('Stickers');
		// Subsetting keeps the file small.
		expect(bytes.length).toBeGreaterThan(10_000);
		expect(bytes.length).toBeLessThan(400_000);
	});

	it('plan is two A4 portrait pages', async () => {
		const bytes = await renderPdf(fonts, (m) => layoutPlanPdf(exportPlan({ power: false }), m), {
			title: 'Plan',
			subject: 'p'
		});
		const doc = await load(bytes);
		expect(doc.getPageCount()).toBe(2);
		for (const p of doc.getPages()) {
			expect(p.getWidth()).toBeCloseTo(595.28, 1);
			expect(p.getHeight()).toBeCloseTo(841.89, 1);
		}
		expect(embeddedFonts(doc)).toBeGreaterThanOrEqual(4);
	});
});
