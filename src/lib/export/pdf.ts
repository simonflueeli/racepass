/**
 * PDF renderer for the export display list (pdf-lib + fontkit). Fonts are embedded as subsets,
 * so all text is real, selectable text. Works in the browser and in Node (unit tests).
 */
import fontkit from '@pdf-lib/fontkit';
import {
	PDFDocument,
	concatTransformationMatrix,
	popGraphicsState,
	pushGraphicsState,
	rgb,
	setCharacterSpacing,
	type PDFFont,
	type PDFPage
} from 'pdf-lib';
import { FACES, FACE_LIST, roundedRectPath, type Face, type Measure, type Page } from './draw.ts';

export type FontBytes = Record<Face, Uint8Array | ArrayBuffer>;

/** Points per millimetre. */
export const PT_PER_MM = 72 / 25.4;

function color(hex: string) {
	const v = parseInt(hex.slice(1), 16);
	return rgb(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255);
}

function drawPage(page: PDFPage, p: Page, fonts: Record<Face, PDFFont>) {
	const k = PT_PER_MM;
	const H = p.height * k;
	const svg = (d: string, o: { fill?: string; stroke?: string; sw?: number; dash?: number[] }) =>
		page.drawSvgPath(d, {
			x: 0,
			y: H,
			scale: k,
			...(o.fill ? { color: color(o.fill) } : {}),
			...(o.stroke
				? { borderColor: color(o.stroke), borderWidth: o.sw ?? 0.3, borderDashArray: o.dash }
				: {})
		});
	for (const op of p.ops) {
		if (op.t === 'rect') {
			svg(roundedRectPath(op.x, op.y, op.w, op.h, op.r ?? 0), op);
		} else if (op.t === 'path') {
			svg(op.d, op);
		} else {
			const sx = FACES[op.face].scaleX;
			page.pushOperators(
				pushGraphicsState(),
				concatTransformationMatrix(sx, 0, 0, 1, op.x * k, H - op.y * k),
				setCharacterSpacing((op.tracking ?? 0) * op.size * k)
			);
			page.drawText(op.text, {
				x: 0,
				y: 0,
				size: op.size * k,
				font: fonts[op.face],
				color: color(op.fill)
			});
			page.pushOperators(popGraphicsState());
		}
	}
}

export interface PdfMeta {
	title: string;
	subject: string;
}

/**
 * Embeds the fonts, measures with their real metrics, lays out with `layout` (document units: mm)
 * and returns the PDF bytes.
 */
export async function renderPdf(
	fontBytes: FontBytes,
	layout: (measure: Measure) => Page[],
	meta: PdfMeta
): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	doc.registerFontkit(fontkit);
	const entries = await Promise.all(
		FACE_LIST.map(async (f) => [f, await doc.embedFont(fontBytes[f], { subset: true })] as const)
	);
	const fonts = Object.fromEntries(entries) as Record<Face, PDFFont>;
	const measure: Measure = (text, face, size) => fonts[face].widthOfTextAtSize(text, size);
	for (const p of layout(measure)) {
		drawPage(doc.addPage([p.width * PT_PER_MM, p.height * PT_PER_MM]), p, fonts);
	}
	doc.setTitle(meta.title);
	doc.setSubject(meta.subject);
	doc.setAuthor('Pacecard');
	doc.setCreator('Pacecard');
	doc.setProducer('Pacecard');
	return doc.save();
}
