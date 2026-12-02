/**
 * Crude stand-in for the planning engine so the UI works before the real engine lands.
 * Same signatures as `#lib/engine`. Not accurate, only plausible. UI code must go through
 * `engine-client.ts`, never import this file directly.
 */
import type {
	AidStation,
	AthleteInputs,
	Course,
	DistanceType,
	ParsedGpx,
	Prediction,
	ProfilePoint,
	RaceSetup,
	Section,
	SectionKind,
	TrackPoint,
	Waypoint
} from '../engine/types';

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;

function haversine(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
	const dLat = rad(b.lat - a.lat);
	const dLon = rad(b.lon - a.lon);
	const h =
		Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
	return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function bearing(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
	const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
	const x =
		Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) -
		Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
	return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function decode(s: string): string {
	return s
		.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&amp;/g, '&')
		.trim();
}

function attr(attrs: string, name: string): number | null {
	const m = new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`).exec(attrs);
	if (!m) return null;
	const n = Number(m[1]);
	return Number.isFinite(n) ? n : null;
}

function pointsOf(xml: string, tag: 'trkpt' | 'rtept'): TrackPoint[] {
	const re = new RegExp(`<${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${tag}>)`, 'g');
	const out: TrackPoint[] = [];
	for (const m of xml.matchAll(re)) {
		const lat = attr(m[1], 'lat');
		const lon = attr(m[1], 'lon');
		if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
		const eleM = m[2] ? /<ele>\s*([-+\d.eE]+)\s*<\/ele>/.exec(m[2]) : null;
		const ele = eleM ? Number(eleM[1]) : NaN;
		out.push({ lat, lon, ele: Number.isFinite(ele) ? ele : null });
	}
	return out;
}

export function parseGpx(xml: string): ParsedGpx {
	if (!/<gpx\b/i.test(xml)) throw new Error('This does not look like a GPX file.');
	const waypoints: Waypoint[] = [];
	for (const m of xml.matchAll(/<wpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/wpt>)/g)) {
		const lat = attr(m[1], 'lat');
		const lon = attr(m[1], 'lon');
		if (lat === null || lon === null) continue;
		const n = m[2] ? /<name>([\s\S]*?)<\/name>/.exec(m[2]) : null;
		waypoints.push({ lat, lon, name: n ? decode(n[1]) : 'Aid station' });
	}
	const body = xml.replace(/<wpt\b[\s\S]*?<\/wpt>/g, '');
	let points = pointsOf(body, 'trkpt');
	if (points.length === 0) points = pointsOf(body, 'rtept');
	const nameM = /<name>([\s\S]*?)<\/name>/.exec(body);
	return { name: nameM ? decode(nameM[1]) : null, points, waypoints };
}

function hysteresis(ele: number[], from: number, to: number, thr = 1.5) {
	let gain = 0;
	let loss = 0;
	let ref = ele[from];
	for (let i = from + 1; i <= to; i++) {
		const diff = ele[i] - ref;
		if (diff >= thr) {
			gain += diff;
			ref = ele[i];
		} else if (-diff >= thr) {
			loss -= diff;
			ref = ele[i];
		}
	}
	return { gain, loss };
}

function smooth(values: number[], radius: number): number[] {
	return values.map((_, i) => {
		let sum = 0;
		let n = 0;
		for (let j = Math.max(0, i - radius); j <= Math.min(values.length - 1, i + radius); j++) {
			sum += values[j];
			n++;
		}
		return sum / n;
	});
}

function detectLoops(points: TrackPoint[]): number {
	const start = points[0];
	let away = false;
	let loops = 0;
	for (const p of points) {
		const d = haversine(start, p);
		if (!away && d > 500) away = true;
		else if (away && d < 150) {
			loops++;
			away = false;
		}
	}
	return Math.max(1, loops);
}

export function analyzeCourse(gpx: ParsedGpx, opts?: { loops?: number }): Course {
	const pts = gpx.points;
	if (pts.length < 2) throw new Error('No track found in this file.');
	const warnings: string[] = [];
	const hasEle = pts.some((p) => p.ele !== null);
	if (!hasEle) warnings.push('No elevation data in this file. Climbing is shown as 0.');
	let last = pts.find((p) => p.ele !== null)?.ele ?? 0;
	const rawEle = pts.map((p) => (last = p.ele ?? last));
	const cum: number[] = [0];
	for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversine(pts[i - 1], pts[i]));
	const total = cum[cum.length - 1];
	if (total < 500) throw new Error('This track is shorter than 500 m.');
	if (total < 5000) warnings.push('This course is very short. Is it the right file?');

	// Resample every 50 m.
	const step = 50;
	const n = Math.max(2, Math.floor(total / step) + 1);
	const ele0: number[] = [];
	const pos: { lat: number; lon: number }[] = [];
	let j = 0;
	for (let i = 0; i < n; i++) {
		const d = Math.min(total, i * step);
		while (j < cum.length - 2 && cum[j + 1] < d) j++;
		const span = cum[j + 1] - cum[j] || 1;
		const t = Math.min(1, Math.max(0, (d - cum[j]) / span));
		ele0.push(rawEle[j] + (rawEle[j + 1] - rawEle[j]) * t);
		pos.push({
			lat: pts[j].lat + (pts[j + 1].lat - pts[j].lat) * t,
			lon: pts[j].lon + (pts[j + 1].lon - pts[j].lon) * t
		});
	}
	const ele = smooth(ele0, 2);
	const grades = ele.map((_, i) => {
		const a = Math.max(0, i - 1);
		const b = Math.min(n - 1, i + 1);
		return (ele[b] - ele[a]) / ((b - a) * step);
	});
	const sg = smooth(grades, 2);
	const profile: ProfilePoint[] = ele.map((e, i) => ({
		d: Math.min(total, i * step),
		ele: e,
		lat: pos[i].lat,
		lon: pos[i].lon,
		grade: sg[i],
		heading: bearing(pos[Math.max(0, i - 1)], pos[Math.min(n - 1, i + 1)])
	}));
	const { gain, loss } = hysteresis(ele, 0, n - 1);
	const loops = Math.max(1, Math.round(opts?.loops ?? detectLoops(pts)));

	// Sections: 1 km windows classified, merged, short ones absorbed, long ones split to <= ~10 km.
	const win = 20;
	const kinds: { from: number; to: number; kind: SectionKind }[] = [];
	for (let a = 0; a < n - 1; a += win) {
		const b = Math.min(n - 1, a + win);
		const len = (b - a) * step;
		const net = (ele[b] - ele[a]) / len;
		const h = hysteresis(ele, a, b, 1);
		const kind: SectionKind =
			net > 0.03
				? 'climb'
				: net < -0.03
					? 'descent'
					: (h.gain + h.loss) / len > 0.03
						? 'rolling'
						: 'flat';
		const prev = kinds[kinds.length - 1];
		if (prev && prev.kind === kind) prev.to = b;
		else kinds.push({ from: a, to: b, kind });
	}
	for (let i = 1; i < kinds.length; i++) {
		if ((kinds[i].to - kinds[i].from) * step < 500) {
			kinds[i - 1].to = kinds[i].to;
			kinds.splice(i, 1);
			i--;
		}
	}
	const pieces: { from: number; to: number; kind: SectionKind }[] = [];
	for (const k of kinds) {
		const parts = Math.max(1, Math.round(((k.to - k.from) * step) / 10000));
		const size = (k.to - k.from) / parts;
		for (let p = 0; p < parts; p++) {
			pieces.push({
				from: Math.round(k.from + size * p),
				to: p === parts - 1 ? k.to : Math.round(k.from + size * (p + 1)),
				kind: k.kind
			});
		}
	}
	const counters: Record<SectionKind, number> = { climb: 0, descent: 0, flat: 0, rolling: 0 };
	const sections: Section[] = pieces.map((p, index) => {
		const h = hysteresis(ele, p.from, p.to, 1);
		const len = Math.max(1, (p.to - p.from) * step);
		counters[p.kind]++;
		const label =
			p.kind === 'climb'
				? `Climb ${counters.climb}`
				: p.kind === 'descent'
					? 'Descent'
					: p.kind === 'rolling'
						? 'Rolling'
						: 'Flat';
		const startM = p.from * step;
		return {
			index,
			loop: Math.min(loops, Math.floor(startM / (total / loops)) + 1),
			kind: p.kind,
			startM,
			endM: Math.min(total, p.to * step),
			gainM: h.gain,
			lossM: h.loss,
			avgGrade: (ele[p.to] - ele[p.from]) / len,
			maxGrade: Math.max(...sg.slice(p.from, p.to + 1)),
			label
		};
	});

	const aidStations: AidStation[] = [];
	for (const w of gpx.waypoints) {
		let best = 0;
		let bestD = Infinity;
		profile.forEach((p, i) => {
			const d = haversine(w, p);
			if (d < bestD) {
				bestD = d;
				best = i;
			}
		});
		if (bestD < 300) aidStations.push({ atM: profile[best].d, label: w.name, source: 'gpx' });
	}
	aidStations.sort((a, b) => a.atM - b.atM);

	const lats = pts.map((p) => p.lat);
	const lons = pts.map((p) => p.lon);
	return {
		distanceM: total,
		gainM: gain,
		lossM: loss,
		loops,
		profile,
		sections,
		aidStations,
		start: { lat: pts[0].lat, lon: pts[0].lon },
		bbox: [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)],
		warnings
	};
}

export function standardDistances(
	type: DistanceType
): { swimM: number; bikeM: number; runM: number } | null {
	switch (type) {
		case 'sprint':
			return { swimM: 750, bikeM: 20000, runM: 5000 };
		case 'olympic':
			return { swimM: 1500, bikeM: 40000, runM: 10000 };
		case '70.3':
			return { swimM: 1900, bikeM: 90000, runM: 21097.5 };
		case 'full':
			return { swimM: 3800, bikeM: 180000, runM: 42195 };
		default:
			return null;
	}
}

function bikeSpeed(powerW: number, massKg: number, cda: number, distM: number, gainM: number) {
	const g = 9.81;
	const energyPerM = (v: number) => 0.5 * 1.2 * cda * v * v + massKg * g * 0.004;
	const climb = massKg * g * gainM * 0.75;
	let lo = 1;
	let hi = 25;
	for (let i = 0; i < 50; i++) {
		const v = (lo + hi) / 2;
		const supplied = powerW * 0.975 * (distM / v);
		const needed = energyPerM(v) * distM + climb;
		if (supplied > needed) lo = v;
		else hi = v;
	}
	return (lo + hi) / 2;
}

export function predict(
	bikeCourse: Course,
	setup: RaceSetup,
	athlete: AthleteInputs,
	runCourse?: Course
): Prediction {
	const ftp = athlete.ftpW ?? athlete.weightKg * 3;
	const bikeKm = setup.bikeM / 1000;
	const intensity = bikeKm < 30 ? 0.88 : bikeKm < 60 ? 0.85 : bikeKm < 120 ? 0.76 : 0.68;
	const gain = bikeCourse.gainM * (setup.bikeM / Math.max(1, bikeCourse.distanceM));
	const v = bikeSpeed(
		ftp * intensity,
		athlete.weightKg + 9,
		athlete.position === 'tt' ? 0.25 : 0.32,
		setup.bikeM,
		gain
	);
	const bikeS = setup.bikeM / v;
	const runKm = setup.runM / 1000;
	const runFactor = runKm < 7 ? 1.0 : runKm < 15 ? 1.04 : runKm < 30 ? 1.1 : 1.22;
	const runS =
		athlete.runThresholdSPerKm * runFactor * runKm + (runCourse ? runCourse.gainM * 1.2 : 0);
	const swimS = ((athlete.swimPaceSPer100m + 1) * setup.swimM) / 100;
	const t1S = setup.t1S ?? (setup.swimM > 3000 ? 300 : setup.swimM > 1500 ? 240 : 120);
	const t2S = setup.t2S ?? (setup.swimM > 3000 ? 180 : setup.swimM > 1500 ? 150 : 90);
	const totalS = swimS + t1S + bikeS + t2S + runS;
	return {
		engineVersion: 'fake-0',
		totalS,
		rangeS: [totalS * 0.975, totalS * 1.025],
		swimS,
		t1S,
		bikeS,
		t2S,
		runS
	};
}
