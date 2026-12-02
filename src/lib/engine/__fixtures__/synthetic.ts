/**
 * Deterministic synthetic GPX courses for tests. The mockup-like course is also committed as
 * `bike-70.3-2loops.gpx` (regenerate with `UPDATE_FIXTURES=1 npx vitest run fixtures`;
 * a test checks that the committed file matches this generator).
 */
import { destination } from '../geo';

export interface LoopCourseSpec {
	name: string;
	/** Start (and loop centre offset) near Rapperswil-Jona by default. */
	startLat?: number;
	startLon?: number;
	loopKm: number;
	loops: number;
	/** Elevation (m) at a distance (km) into the loop; omit for a GPX without <ele>. */
	eleAt?: (xKm: number) => number;
	/** Spacing of track points in metres. */
	stepM?: number;
	waypoints?: { loopKm: number; name: string; offsetM?: number }[];
	/** 'trk' (default) or 'rte'. */
	kind?: 'trk' | 'rte';
}

/** Piecewise-linear interpolation through [km, value] key points. */
export function piecewise(keys: [number, number][]): (x: number) => number {
	return (x: number) => {
		if (x <= keys[0][0]) return keys[0][1];
		for (let i = 1; i < keys.length; i++) {
			if (x <= keys[i][0]) {
				const [x0, y0] = keys[i - 1];
				const [x1, y1] = keys[i];
				return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
			}
		}
		return keys[keys.length - 1][1];
	};
}

/** Loop course laid out as a circle that starts and ends at the start point. */
export function makeLoopGpx(spec: LoopCourseSpec): string {
	const lat0 = spec.startLat ?? 47.23;
	const lon0 = spec.startLon ?? 8.82;
	const step = spec.stepM ?? 25;
	const loopM = spec.loopKm * 1000;
	const radius = loopM / (2 * Math.PI);
	const centre = destination(lat0, lon0, 90, radius);
	const pos = (xM: number, offset = 0) => {
		const ang = 270 + ((xM % loopM) / loopM) * 360;
		return destination(centre.lat, centre.lon, ang % 360, radius + offset);
	};
	const nPerLoop = Math.round(loopM / step);
	const tag = spec.kind === 'rte' ? 'rtept' : 'trkpt';
	const lines: string[] = [];
	for (let l = 0; l < spec.loops; l++) {
		for (let i = l === 0 ? 0 : 1; i <= nPerLoop; i++) {
			const x = (i / nPerLoop) * loopM;
			const p = i === nPerLoop ? { lat: lat0, lon: lon0 } : pos(x);
			const ele = spec.eleAt ? `<ele>${spec.eleAt(x / 1000).toFixed(1)}</ele>` : '';
			lines.push(`<${tag} lat="${p.lat.toFixed(7)}" lon="${p.lon.toFixed(7)}">${ele}</${tag}>`);
		}
	}
	const wpts = (spec.waypoints ?? []).map((w) => {
		const p = pos(w.loopKm * 1000, w.offsetM ?? 20);
		return `<wpt lat="${p.lat.toFixed(7)}" lon="${p.lon.toFixed(7)}"><name>${w.name}</name></wpt>`;
	});
	const body =
		spec.kind === 'rte'
			? `<rte><name>${spec.name}</name>\n${lines.join('\n')}\n</rte>`
			: `<trk><name>${spec.name}</name><trkseg>\n${lines.join('\n')}\n</trkseg></trk>`;
	return [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<gpx version="1.1" creator="racepass-fixture" xmlns="http://www.topografix.com/GPX/1/1">',
		`<metadata><name>${spec.name}</name></metadata>`,
		...wpts,
		body,
		'</gpx>',
		''
	].join('\n');
}

/**
 * Mockup-like 70.3 bike course: 2 × 45.1 km loops. Per loop: flat 0–17 km (gentle waves),
 * Climb 1 17–21 km at 6%, descent 21–30 km, rolling 30–36 km, Climb 2 36–39 km at ~5%,
 * run-in 39–45.1 km back to the start, aid station at loop km 40.
 */
export function mockupLoopEle(x: number): number {
	const base = piecewise([
		[0, 410],
		[17, 410],
		[21, 652],
		[30, 352],
		[36, 384],
		[39, 538],
		[45.1, 410]
	])(x);
	let wave = 0;
	if (x > 0 && x < 17) wave = 7 * Math.sin((2 * Math.PI * x) / (17 / 6));
	else if (x > 30 && x < 36) wave = -8 * Math.sin(Math.PI * (x - 30));
	return base + wave;
}

export function mockupCourseGpx(): string {
	return makeLoopGpx({
		name: 'Synthetic 70.3 bike (2 loops)',
		loopKm: 45.1,
		loops: 2,
		eleAt: mockupLoopEle,
		stepM: 25,
		waypoints: [{ loopKm: 40, name: 'Aid station 1' }]
	});
}
