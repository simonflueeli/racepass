/**
 * Lock-screen wallpaper (mockup "Lock-screen wallpaper"): 1179 × 2556 px (iPhone 15/16 Pro). The
 * mockup is drawn at 390 pt wide; everything is scaled by 1179 / 390. The top ~45% stays calm so
 * the system clock and widgets stay readable over the course profile.
 */
import { formatDate, formatPace } from '#lib/format.ts';
import { Builder, COLORS, n, type Measure, type Page } from './draw.ts';
import { bikeFuelLine, bikeSubtitle, legTimes, runFuelLine, type ExportPlan } from './data.ts';
import { m } from '#lib/i18n/index.ts';

export const LOCK_SCREEN = { width: 1179, height: 2556 } as const;

const S = LOCK_SCREEN.width / 390;

/** Profile path in a box; `profile` is [distance m, elevation m]. */
export function profilePath(
	profile: [number, number][],
	x: number,
	y: number,
	w: number,
	h: number,
	bottom = y + h
): { line: string; area: string } | null {
	if (profile.length < 2) return null;
	const d0 = profile[0][0];
	const d1 = profile[profile.length - 1][0];
	const eles = profile.map((p) => p[1]);
	const lo = Math.min(...eles);
	const hi = Math.max(...eles);
	const span = Math.max(hi - lo, 40); // flat courses stay flat-looking
	const step = Math.max(1, Math.floor(profile.length / 300));
	const pts: string[] = [];
	for (let i = 0; i < profile.length; i += step) {
		const [d, e] = profile[i];
		const px = x + ((d - d0) / Math.max(1, d1 - d0)) * w;
		const py = y + h - ((e - lo) / span) * h;
		pts.push(`${n(px)} ${n(py)}`);
	}
	const last = profile[profile.length - 1];
	pts.push(`${n(x + w)} ${n(y + h - ((last[1] - lo) / span) * h)}`);
	const line = `M${pts.join('L')}`;
	return { line, area: `${line}L${n(x + w)} ${n(bottom)}L${n(x)} ${n(bottom)}Z` };
}

export function layoutLockScreen(d: ExportPlan, measure: Measure): Page {
	const { width, height } = LOCK_SCREEN;
	const b = new Builder(measure);
	const p = d.plan;
	const u = (v: number) => v * S;
	b.rect(0, 0, width, height, { fill: COLORS.ink });

	// Course profile, drawn between 231 and 400 pt like the mockup.
	const prof = profilePath(d.course.profile, 0, u(231), width, u(169), u(450));
	if (prof) {
		b.path(prof.area, { fill: '#171B22' });
		b.path(prof.line, { stroke: COLORS.accent, sw: u(2) });
	}

	const x = u(28);
	const inner = width - 2 * x;
	let y = u(400);
	const line = [d.race.name, formatDate(d.race.date, false)].filter(Boolean).join(' · ');
	b.text({
		x,
		y: y + u(11),
		text: line,
		size: u(11),
		face: 'bold',
		fill: COLORS.accentSoft,
		upper: true,
		tracking: 0.08,
		maxW: inner
	});
	const legs = legTimes(p);
	y += u(19);
	b.text({
		x,
		y: y + u(80),
		text: legs.total,
		size: u(96),
		face: 'num',
		fill: COLORS.white,
		maxW: inner
	});
	y += u(98);

	const colGap = u(8);
	const colW = (inner - 2 * colGap) / 3;
	const runPaces = p.run.blocks.map((bl) => formatPace(bl.paceSPerKm)).join(' → ');
	const cols: [string, string, string][] = [
		[COLORS.swim, legs.swim, `${formatPace(p.swim.paceSPer100m)} /100 m`],
		[COLORS.accent, legs.bike, bikeSubtitle(p)],
		[COLORS.white, legs.run, runPaces]
	];
	// Subtitles wrap onto a second line rather than being cut ("209 W · climbs ≤255").
	const subLines = cols.map(([, , sub]) => b.wrap(sub, 'text', u(11), colW, 2));
	const extra = Math.max(...subLines.map((l) => l.length)) - 1;
	cols.forEach(([color, time], i) => {
		const cx = x + i * (colW + colGap);
		b.rect(cx, y, colW, u(4), { fill: color, r: u(2) });
		b.text({
			x: cx,
			y: y + u(32),
			text: time,
			size: u(26),
			face: 'numx',
			fill: COLORS.white,
			maxW: colW
		});
		subLines[i].forEach((ln, li) => {
			b.text({ x: cx, y: y + u(48 + li * 14), text: ln, size: u(11), fill: '#A3A8B3' });
		});
	});
	y += u(70 + extra * 14);

	const rows: [string, string][] = [
		[m.lock_bike_fuel(), bikeFuelLine(d)],
		[m.lock_run_fuel(), runFuelLine(d)]
	];
	for (const [label, value] of rows) {
		b.line(x, y, x + inner, y, '#262B33', u(1));
		const lw = b.text({ x, y: y + u(22), text: label, size: u(13), fill: '#C9CCD3' });
		b.text({
			x: x + inner,
			y: y + u(22),
			text: value,
			size: u(13),
			face: 'semi',
			fill: COLORS.white,
			anchor: 'end',
			maxW: inner - lw - u(12),
			minSize: u(10)
		});
		y += u(33);
	}
	return { width, height, ops: b.ops };
}
