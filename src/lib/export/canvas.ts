/** Canvas renderer for the export display list (lock-screen PNG). Browser only. */
import { FACES, FACE_LIST, roundedRectPath, type Face, type Measure, type Op } from './draw.ts';

/** Private family names so the export fonts never clash with the page's web fonts. */
export const family = (face: Face) => `pacecard-export-${face}`;

export async function loadCanvasFonts(bytes: Record<Face, ArrayBuffer>): Promise<void> {
	await Promise.all(
		FACE_LIST.map(async (face) => {
			const ff = new FontFace(family(face), bytes[face]);
			await ff.load();
			document.fonts.add(ff);
		})
	);
}

const font = (face: Face, size: number) => `${size}px "${family(face)}"`;

export function canvasMeasure(ctx: CanvasRenderingContext2D): Measure {
	return (text, face, size) => {
		ctx.font = font(face, size);
		ctx.letterSpacing = '0px';
		return ctx.measureText(text).width;
	};
}

export function drawOps(ctx: CanvasRenderingContext2D, ops: Op[]): void {
	for (const op of ops) {
		if (op.t === 'text') {
			ctx.save();
			ctx.translate(op.x, op.y);
			ctx.scale(FACES[op.face].scaleX, 1);
			ctx.font = font(op.face, op.size);
			ctx.letterSpacing = `${(op.tracking ?? 0) * op.size}px`;
			ctx.fillStyle = op.fill;
			ctx.textBaseline = 'alphabetic';
			ctx.fillText(op.text, 0, 0);
			ctx.restore();
			continue;
		}
		const path = new Path2D(
			op.t === 'rect' ? roundedRectPath(op.x, op.y, op.w, op.h, op.r ?? 0) : op.d
		);
		if (op.fill) {
			ctx.fillStyle = op.fill;
			ctx.fill(path);
		}
		if (op.stroke) {
			ctx.strokeStyle = op.stroke;
			ctx.lineWidth = op.sw ?? 1;
			ctx.lineJoin = 'round';
			ctx.lineCap = 'round';
			ctx.setLineDash(op.t === 'rect' ? (op.dash ?? []) : []);
			ctx.stroke(path);
		}
	}
}
