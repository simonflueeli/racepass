/**
 * Browser entry point for the exports. The export page imports this module dynamically, so
 * pdf-lib, fontkit and the layouts load only when the user taps a download; the TTFs are fetched
 * from /fonts on first use (never part of the JS bundle) and cached for the session.
 */
import { asset } from '$app/paths';
import { FACES, FACE_LIST, type Face } from './draw.ts';
import { exportFilename, type ExportKind, type ExportPlan } from './data.ts';
import { m } from '#lib/i18n/index.ts';

const fontCache = new Map<Face, Promise<ArrayBuffer>>();

function fetchFont(face: Face): Promise<ArrayBuffer> {
	let p = fontCache.get(face);
	if (!p) {
		p = fetch(asset(`fonts/${FACES[face].file}` as Parameters<typeof asset>[0])).then((r) => {
			if (!r.ok) throw new Error(`Font ${FACES[face].file}: ${r.status}`);
			return r.arrayBuffer();
		});
		p.catch(() => fontCache.delete(face));
		fontCache.set(face, p);
	}
	return p;
}

async function fonts(): Promise<Record<Face, ArrayBuffer>> {
	const list = await Promise.all(FACE_LIST.map(fetchFont));
	return Object.fromEntries(FACE_LIST.map((f, i) => [f, list[i]])) as Record<Face, ArrayBuffer>;
}

export async function stickerPdf(d: ExportPlan): Promise<Uint8Array> {
	const [{ renderPdf }, { layoutStickerSheet }, bytes] = await Promise.all([
		import('./pdf.ts'),
		import('./sticker.ts'),
		fonts()
	]);
	return renderPdf(bytes, (m) => layoutStickerSheet(d, m), {
		title: `${m.export_sticker_sheet()} · ${d.race.name}`,
		subject: m.export_sticker_subject()
	});
}

export async function planPdf(d: ExportPlan): Promise<Uint8Array> {
	const [{ renderPdf }, { layoutPlanPdf }, bytes] = await Promise.all([
		import('./pdf.ts'),
		import('./plan-pdf.ts'),
		fonts()
	]);
	return renderPdf(bytes, (m) => layoutPlanPdf(d, m), {
		title: `${m.race_plan()} · ${d.race.name}`,
		subject: m.export_plan_subject()
	});
}

export async function lockScreenPng(d: ExportPlan): Promise<Blob> {
	const [{ loadCanvasFonts, canvasMeasure, drawOps }, { layoutLockScreen, LOCK_SCREEN }, bytes] =
		await Promise.all([import('./canvas.ts'), import('./lockscreen.ts'), fonts()]);
	await loadCanvasFonts(bytes);
	const canvas = document.createElement('canvas');
	canvas.width = LOCK_SCREEN.width;
	canvas.height = LOCK_SCREEN.height;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Canvas is not available');
	const page = layoutLockScreen(d, canvasMeasure(ctx));
	drawOps(ctx, page.ops);
	return new Promise((resolve, reject) =>
		canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG failed'))), 'image/png')
	);
}

function save(blob: Blob, filename: string) {
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Builds the export on the device and starts the download. */
export async function download(kind: ExportKind, d: ExportPlan): Promise<void> {
	const filename = exportFilename(d.race, kind);
	if (kind === 'lockscreen') return save(await lockScreenPng(d), filename);
	const bytes = kind === 'stickers' ? await stickerPdf(d) : await planPdf(d);
	save(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), filename);
}
