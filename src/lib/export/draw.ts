/**
 * Renderer-agnostic display list for the exports. Layout functions are pure: they take the plan and
 * a `Measure` (real font metrics: pdf-lib in the PDF path, canvas in the PNG path, fontkit in
 * tests) and return ops in document units (mm for PDFs, px for the lock screen), origin top-left.
 * Renderers (`pdf.ts`, `canvas.ts`) only translate ops; all fitting happens here.
 */

export const COLORS = {
	ink: '#0E1116',
	accent: '#FF5A1F',
	accentSoft: '#FF8A5C',
	accentDark: '#C2410C',
	swim: '#2F6BFF',
	muted: '#5C6170',
	line: '#E4E4DE',
	lineSoft: '#EEEEE8',
	cut: '#9A9A92',
	ground: '#F3F3EF',
	white: '#FFFFFF'
} as const;

/**
 * Type faces. `num`/`numx` are Archivo Black / ExtraBold compressed to the app's 72% stretch (the
 * static TTFs have no width axis, so renderers scale them horizontally); the rest are Inter.
 *
 * The files in static/fonts are Latin subsets (OFL, licences alongside), about 47 kB each, made
 * with fontTools and without hinting (pdf-lib's runtime subsetter garbles glyphs of the hinted
 * Inter TTFs):
 *   pyftsubset X.ttf --no-hinting --layout-features='kern,liga,tnum,case' --output-file=X-latin.ttf
 *     --unicodes='U+0020-007E,U+00A0-00FF,U+0100-017F,U+0218-021B,U+2010-2027,U+2030-203A,
 *                 U+20AC,U+2190-2193,U+2212,U+2264-2265,U+25B2,U+25BC'
 */
export type Face = 'num' | 'numx' | 'text' | 'semi' | 'bold';

export const FACES: Record<Face, { file: string; scaleX: number }> = {
	num: { file: 'Archivo_900Black-latin.ttf', scaleX: 0.72 },
	numx: { file: 'Archivo_800ExtraBold-latin.ttf', scaleX: 0.72 },
	text: { file: 'Inter_400Regular-latin.ttf', scaleX: 1 },
	semi: { file: 'Inter_600SemiBold-latin.ttf', scaleX: 1 },
	bold: { file: 'Inter_700Bold-latin.ttf', scaleX: 1 }
};

export const FACE_LIST = Object.keys(FACES) as Face[];

/** Raw advance width of `text` at `size` (same unit as size), before scaleX and tracking. */
export type Measure = (text: string, face: Face, size: number) => number;

export type Op =
	| {
			t: 'rect';
			x: number;
			y: number;
			w: number;
			h: number;
			r?: number;
			fill?: string;
			stroke?: string;
			sw?: number;
			dash?: number[];
	  }
	| { t: 'path'; d: string; fill?: string; stroke?: string; sw?: number }
	| {
			/** Start-anchored; `y` is the baseline. */
			t: 'text';
			x: number;
			y: number;
			text: string;
			size: number;
			face: Face;
			fill: string;
			/** Extra space between letters in em. */
			tracking?: number;
	  };

export interface Page {
	width: number;
	height: number;
	ops: Op[];
}

/** Round to 3 decimals (keeps PDFs and tests stable). */
export const n = (v: number) => Math.round(v * 1000) / 1000;

export interface TextOpts {
	x: number;
	y: number;
	text: string;
	size: number;
	face?: Face;
	fill?: string;
	anchor?: 'start' | 'middle' | 'end';
	tracking?: number;
	/** Fit into this width: shrink down to `minSize`, then cut with an ellipsis. */
	maxW?: number;
	minSize?: number;
	upper?: boolean;
}

/** Collects ops and does all text measuring and fitting. */
export class Builder {
	ops: Op[] = [];
	constructor(readonly measure: Measure) {}

	width(text: string, face: Face, size: number, tracking = 0): number {
		const gaps = Math.max(0, [...text].length - 1);
		return (this.measure(text, face, size) + tracking * size * gaps) * FACES[face].scaleX;
	}

	/** Largest size in [minSize, size] at which `text` fits `maxW`; ellipsis at minSize if needed. */
	fit(
		text: string,
		face: Face,
		size: number,
		maxW: number,
		minSize = size * 0.6,
		tracking = 0
	): { text: string; size: number } {
		let s = size;
		const w0 = this.width(text, face, size, tracking);
		// Floor (not round) so the fitted text never ends up a hair wider than maxW.
		if (w0 > maxW) s = Math.floor(Math.max(minSize, (size * maxW) / w0) * 1000) / 1000;
		let out = text;
		if (this.width(out, face, s, tracking) > maxW + 1e-6) {
			// Longest prefix that fits with an ellipsis (binary search: measuring is not free).
			const chars = [...out];
			let lo = 1;
			let hi = chars.length - 1;
			const fits = (k: number) =>
				this.width(chars.slice(0, k).join('').trimEnd() + '…', face, s, tracking) <= maxW;
			while (lo < hi) {
				const mid = Math.ceil((lo + hi) / 2);
				if (fits(mid)) lo = mid;
				else hi = mid - 1;
			}
			out = chars.slice(0, lo).join('').trimEnd() + '…';
		}
		return { text: out, size: s };
	}

	/** Adds a text op; returns its rendered width. */
	text(o: TextOpts): number {
		const face = o.face ?? 'text';
		const tracking = o.tracking ?? 0;
		const clean = o.text.replace(/\s+/g, ' ').trim();
		let text = o.upper ? clean.toUpperCase() : clean;
		let size = o.size;
		if (o.maxW !== undefined) {
			({ text, size } = this.fit(text, face, size, o.maxW, o.minSize, tracking));
		}
		if (!text) return 0;
		const w = this.width(text, face, size, tracking);
		const x = o.anchor === 'end' ? o.x - w : o.anchor === 'middle' ? o.x - w / 2 : o.x;
		this.ops.push({
			t: 'text',
			x: n(x),
			y: n(o.y),
			text,
			size,
			face,
			fill: o.fill ?? COLORS.ink,
			...(tracking ? { tracking } : {})
		});
		return w;
	}

	/** Greedy word wrap into at most `maxLines`; the last line is cut with an ellipsis. */
	wrap(text: string, face: Face, size: number, maxW: number, maxLines: number): string[] {
		const words = text.split(/\s+/).filter(Boolean);
		const lines: string[] = [];
		let cur = '';
		for (const w of words) {
			const next = cur ? `${cur} ${w}` : w;
			if (!cur || this.width(next, face, size) <= maxW) cur = next;
			else {
				lines.push(cur);
				cur = w;
			}
		}
		if (cur) lines.push(cur);
		const kept = lines.slice(0, maxLines);
		if (lines.length > maxLines) kept[maxLines - 1] += ' ' + lines.slice(maxLines).join(' ');
		return kept.map((l) => this.fit(l, face, size, maxW, size).text);
	}

	rect(
		x: number,
		y: number,
		w: number,
		h: number,
		o: { fill?: string; stroke?: string; sw?: number; r?: number; dash?: number[] } = {}
	): void {
		this.ops.push({ t: 'rect', x: n(x), y: n(y), w: n(w), h: n(h), ...o });
	}

	line(x1: number, y1: number, x2: number, y2: number, stroke: string, sw: number): void {
		this.ops.push({ t: 'path', d: `M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`, stroke, sw });
	}

	path(d: string, o: { fill?: string; stroke?: string; sw?: number }): void {
		this.ops.push({ t: 'path', d, ...o });
	}

	/** Solid triangle pointing up or down, centred on (cx, cy). */
	triangle(cx: number, cy: number, size: number, dir: 'up' | 'down', fill: string): void {
		const h = size * 0.87;
		const [a, b] = dir === 'up' ? [cy + h / 2, cy - h / 2] : [cy - h / 2, cy + h / 2];
		this.path(`M${n(cx - size / 2)} ${n(a)}L${n(cx + size / 2)} ${n(a)}L${n(cx)} ${n(b)}Z`, {
			fill
		});
	}
}

/**
 * SVG path for a rectangle with rounded corners (used by both renderers). `r` is one radius or
 * [top-left, top-right, bottom-right, bottom-left].
 */
export function roundedRectPath(
	x: number,
	y: number,
	w: number,
	h: number,
	r: number | [number, number, number, number]
): string {
	const lim = (v: number) => Math.max(0, Math.min(v, w / 2, h / 2));
	const [tl, tr, br, bl] = (typeof r === 'number' ? [r, r, r, r] : r).map(lim);
	const arc = (rr: number, ex: number, ey: number) =>
		rr ? `A${n(rr)} ${n(rr)} 0 0 1 ${n(ex)} ${n(ey)}` : '';
	return (
		`M${n(x + tl)} ${n(y)}H${n(x + w - tr)}${arc(tr, x + w, y + tr)}` +
		`V${n(y + h - br)}${arc(br, x + w - br, y + h)}` +
		`H${n(x + bl)}${arc(bl, x, y + h - bl)}` +
		`V${n(y + tl)}${arc(tl, x + tl, y)}Z`
	);
}

/** Split `total` proportionally to `weights`, none below `min` (if possible), summing to `total`. */
export function allocWidths(weights: number[], total: number, min: number): number[] {
	const out = weights.map(() => 0);
	if (!weights.length) return out;
	if (min * weights.length >= total) return weights.map(() => total / weights.length);
	const fixed = new Set<number>();
	for (let guard = 0; guard <= weights.length; guard++) {
		const free = weights.map((_, i) => i).filter((i) => !fixed.has(i));
		const left = total - fixed.size * min;
		const sum = free.reduce((a, i) => a + Math.max(0, weights[i]), 0);
		let changed = false;
		for (const i of free) {
			out[i] = sum > 0 ? (left * Math.max(0, weights[i])) / sum : left / free.length;
			if (out[i] < min) {
				fixed.add(i);
				changed = true;
			}
		}
		if (!changed) break;
	}
	for (const i of fixed) out[i] = min;
	return out;
}

/** File-name-safe slug. */
export function slugify(s: string): string {
	return (
		s
			.normalize('NFKD')
			.replace(/[̀-ͯ]/g, '')
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-+|-+$/g, '')
			.slice(0, 60)
			.replace(/-+$/, '') || 'race'
	);
}
