import { config } from './config';
import { bearing, haversine } from './geo';
import { EngineError } from './errors';
import type {
	AidStation,
	Course,
	CourseWarningKey,
	EngineText,
	ParsedGpx,
	ProfilePoint,
	Section,
	SectionKind,
	SectionLabelKey
} from './types';

/** Warnings as English text plus keys (kept in step). */
interface Warnings {
	text: string[];
	keys: EngineText<CourseWarningKey>[];
}

function warn(
	w: Warnings,
	text: string,
	key: CourseWarningKey,
	params?: EngineText['params']
): void {
	w.text.push(text);
	w.keys.push(params ? { key, params } : { key });
}

const C = config.course;

/** Fill missing elevations by linear interpolation along the point index (ends: nearest value). */
function fillElevation(ele: (number | null)[]): number[] {
	const out = new Array<number>(ele.length);
	let prevI = -1;
	for (let i = 0; i < ele.length; i++) {
		const v = ele[i];
		if (v === null) continue;
		if (prevI === -1) {
			for (let j = 0; j < i; j++) out[j] = v;
		} else {
			const pv = out[prevI];
			for (let j = prevI + 1; j < i; j++) out[j] = pv + ((v - pv) * (j - prevI)) / (i - prevI);
		}
		out[i] = v;
		prevI = i;
	}
	for (let j = prevI + 1; j < ele.length; j++) out[j] = prevI === -1 ? 0 : out[prevI];
	return out;
}

/** Centered moving average over a window of ±half samples (uniform spacing). */
function movingAverage(v: number[], half: number): number[] {
	if (half <= 0) return v.slice();
	const n = v.length;
	const prefix = new Float64Array(n + 1);
	for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + v[i];
	const out = new Array<number>(n);
	for (let i = 0; i < n; i++) {
		const a = Math.max(0, i - half);
		const b = Math.min(n - 1, i + half);
		out[i] = (prefix[b + 1] - prefix[a]) / (b - a + 1);
	}
	return out;
}

function resample(gpx: ParsedGpx, warnings: Warnings): ProfilePoint[] {
	const raw = gpx.points;
	const hasEle = raw.some((p) => p.ele !== null);
	if (!hasEle)
		warn(warnings, 'No elevation data in this file: the course is treated as flat.', 'noElevation');
	else if (raw.some((p) => p.ele === null))
		warn(warnings, 'Some points have no elevation; gaps were filled in.', 'elevationGaps');
	const ele = hasEle ? fillElevation(raw.map((p) => p.ele)) : raw.map(() => 0);

	// Cumulative distance, dropping zero-length steps.
	const lat: number[] = [raw[0].lat];
	const lon: number[] = [raw[0].lon];
	const el: number[] = [ele[0]];
	const cum: number[] = [0];
	for (let i = 1; i < raw.length; i++) {
		const d = haversine(lat[lat.length - 1], lon[lon.length - 1], raw[i].lat, raw[i].lon);
		if (d <= 0) continue;
		lat.push(raw[i].lat);
		lon.push(raw[i].lon);
		el.push(ele[i]);
		cum.push(cum[cum.length - 1] + d);
	}
	const total = cum[cum.length - 1];
	if (total < C.minCourseM) {
		throw new EngineError('The track is too short to be a race course.', 'trackTooShort');
	}

	const n = Math.max(2, Math.round(total / C.resampleStepM));
	const step = total / n;
	const pts: ProfilePoint[] = new Array<ProfilePoint>(n + 1);
	let j = 0;
	for (let k = 0; k <= n; k++) {
		const d = k === n ? total : k * step;
		while (j < cum.length - 2 && cum[j + 1] < d) j++;
		const seg = cum[j + 1] - cum[j];
		const t = seg > 0 ? Math.min(1, Math.max(0, (d - cum[j]) / seg)) : 0;
		pts[k] = {
			d,
			lat: lat[j] + (lat[j + 1] - lat[j]) * t,
			lon: lon[j] + (lon[j + 1] - lon[j]) * t,
			ele: el[j] + (el[j + 1] - el[j]) * t,
			grade: 0,
			heading: 0
		};
	}

	const half = Math.round(C.smoothWindowM / 2 / step);
	const smooth = movingAverage(
		pts.map((p) => p.ele),
		half
	);
	for (let k = 0; k <= n; k++) pts[k].ele = smooth[k];
	for (let k = 0; k <= n; k++) {
		const a = Math.max(0, k - 1);
		const b = Math.min(n, k + 1);
		const g = (pts[b].ele - pts[a].ele) / (pts[b].d - pts[a].d);
		pts[k].grade = Math.max(-C.maxAbsGrade, Math.min(C.maxAbsGrade, g));
		pts[k].heading =
			k < n ? bearing(pts[k].lat, pts[k].lon, pts[k + 1].lat, pts[k + 1].lon) : pts[k - 1].heading;
	}
	return pts;
}

/** Profile indices where laps end (last index included). */
function detectLoops(pts: ProfilePoint[], forced?: number): number[] {
	const n = pts.length - 1;
	const total = pts[n].d;
	if (forced && forced >= 1) {
		const ends: number[] = [];
		for (let i = 1; i <= forced; i++) ends.push(Math.round((n * i) / forced));
		return ends;
	}
	const s = pts[0];
	const minLoop = Math.max(C.minLoopM, C.minLoopFraction * total);
	const ends: number[] = [];
	let lastEndD = 0;
	let k = 1;
	while (k <= n) {
		const dist = haversine(s.lat, s.lon, pts[k].lat, pts[k].lon);
		if (dist <= C.loopReturnRadiusM && pts[k].d - lastEndD >= minLoop) {
			// Inside the start zone: take the closest point of this pass.
			let best = k;
			let bestDist = dist;
			let m = k + 1;
			while (m <= n) {
				const dm = haversine(s.lat, s.lon, pts[m].lat, pts[m].lon);
				if (dm > C.loopReturnRadiusM) break;
				if (dm < bestDist) {
					best = m;
					bestDist = dm;
				}
				m++;
			}
			// A pass that runs to the end of the track ends the last lap at the end.
			if (m > n) best = n;
			ends.push(best);
			lastEndD = pts[best].d;
			k = m;
			continue;
		}
		k++;
	}
	if (ends.length === 0) return [n];
	if (ends[ends.length - 1] !== n) {
		const tail = total - pts[ends[ends.length - 1]].d;
		if (tail < minLoop) ends[ends.length - 1] = n;
		else ends.push(n);
	}
	return ends;
}

interface Run {
	a: number;
	b: number;
	kind: SectionKind;
}

function len(pts: ProfilePoint[], r: { a: number; b: number }): number {
	return pts[r.b].d - pts[r.a].d;
}

function netGrade(pts: ProfilePoint[], a: number, b: number): number {
	const l = pts[b].d - pts[a].d;
	return l > 0 ? (pts[b].ele - pts[a].ele) / l : 0;
}

/** Find sustained climbs (sign = 1) or descents (sign = -1) inside [a, b]. */
function findRuns(pts: ProfilePoint[], a: number, b: number, sign: 1 | -1): Run[] {
	const step = pts[1].d - pts[0].d;
	const half = Math.max(1, Math.round(C.climbDetectWindowM / 2 / step));
	const runs: Run[] = [];
	let start = -1;
	const close = (end: number) => {
		if (start >= 0 && end > start)
			runs.push({ a: start, b: end, kind: sign > 0 ? 'climb' : 'descent' });
		start = -1;
	};
	for (let i = a; i < b; i++) {
		const lo = Math.max(a, i - half + 1);
		const hi = Math.min(b, i + half);
		const g = sign * netGrade(pts, lo, hi);
		if (g > C.climbEntryGrade) {
			if (start < 0) start = i;
		} else close(i);
	}
	close(b);
	// Merge runs separated by short dips if the merged stretch still qualifies.
	const merged: Run[] = [];
	for (const r of runs) {
		const prev = merged[merged.length - 1];
		if (
			prev &&
			pts[r.a].d - pts[prev.b].d <= C.climbMergeGapM &&
			sign * netGrade(pts, prev.a, r.b) > C.climbMinAvgGrade
		) {
			prev.b = r.b;
		} else merged.push({ ...r });
	}
	return merged.filter(
		(r) => len(pts, r) >= C.climbMinLengthM && sign * netGrade(pts, r.a, r.b) > C.climbMinAvgGrade
	);
}

function undulationPerKm(pts: ProfilePoint[], a: number, b: number): number {
	let gain = 0;
	let loss = 0;
	for (let i = a; i < b; i++) {
		const dz = pts[i + 1].ele - pts[i].ele;
		if (dz > 0) gain += dz;
		else loss -= dz;
	}
	const net = Math.abs(pts[b].ele - pts[a].ele);
	const km = (pts[b].d - pts[a].d) / 1000;
	return km > 0 ? (gain + loss - net) / km : 0;
}

/** Split a stretch between climbs/descents into flat and rolling pieces. */
function classifyGap(pts: ProfilePoint[], a: number, b: number): Run[] {
	const step = pts[1].d - pts[0].d;
	const chunk = Math.max(1, Math.round(C.terrainChunkM / step));
	const out: Run[] = [];
	for (let i = a; i < b; i += chunk) {
		let e = Math.min(b, i + chunk);
		if (b - e < chunk / 2) e = b; // fold a short remainder into the last chunk
		const kind: SectionKind =
			undulationPerKm(pts, i, e) > C.rollingMinUndulationMPerKm ? 'rolling' : 'flat';
		const prev = out[out.length - 1];
		if (prev && prev.kind === kind) prev.b = e;
		else out.push({ a: i, b: e, kind });
		if (e === b) break;
	}
	return out;
}

function isHill(k: SectionKind): boolean {
	return k === 'climb' || k === 'descent';
}

/** Merge run `i` into its better neighbour and return the new list. */
function mergeAt(pts: ProfilePoint[], runs: Run[], i: number): Run[] {
	const prev = runs[i - 1];
	const next = runs[i + 1];
	let into: 'prev' | 'next';
	if (!prev) into = 'next';
	else if (!next) into = 'prev';
	else if (prev.kind === runs[i].kind) into = 'prev';
	else if (next.kind === runs[i].kind) into = 'next';
	else if (isHill(prev.kind) !== isHill(next.kind)) into = isHill(prev.kind) ? 'next' : 'prev';
	else into = len(pts, prev) >= len(pts, next) ? 'prev' : 'next';
	const out = runs.slice();
	if (into === 'prev') {
		out[i - 1] = { ...prev, b: runs[i].b };
		out.splice(i, 1);
	} else {
		out[i + 1] = { ...next, a: runs[i].a };
		out.splice(i, 1);
	}
	// Join equal neighbours created by the merge.
	for (let k = out.length - 1; k > 0; k--) {
		if (out[k].kind === out[k - 1].kind && !isHill(out[k].kind)) {
			out[k - 1] = { ...out[k - 1], b: out[k].b };
			out.splice(k, 1);
		}
	}
	return out;
}

function loopRuns(pts: ProfilePoint[], a: number, b: number): Run[] {
	const hills = [...findRuns(pts, a, b, 1), ...findRuns(pts, a, b, -1)].sort((x, y) => x.a - y.a);
	// Overlaps cannot happen (a point cannot be both), but guard anyway.
	const runs: Run[] = [];
	let cur = a;
	for (const h of hills) {
		if (h.a < cur) continue;
		if (h.a > cur) runs.push(...classifyGap(pts, cur, h.a));
		runs.push(h);
		cur = h.b;
	}
	if (cur < b) runs.push(...classifyGap(pts, cur, b));

	let out = runs;
	// Merge short flat/rolling pieces.
	for (;;) {
		let idx = -1;
		let shortest = Infinity;
		out.forEach((r, i) => {
			const l = len(pts, r);
			if (!isHill(r.kind) && l < C.minSectionM && l < shortest && out.length > 1) {
				shortest = l;
				idx = i;
			}
		});
		if (idx < 0) break;
		out = mergeAt(pts, out, idx);
	}
	// Cap the count: merge the shortest non-hill, then the shortest anything.
	while (out.length > C.maxSectionsPerLoop) {
		let idx = -1;
		let shortest = Infinity;
		for (const pass of [false, true]) {
			out.forEach((r, i) => {
				const l = len(pts, r);
				if ((pass || !isHill(r.kind)) && l < shortest) {
					shortest = l;
					idx = i;
				}
			});
			if (idx >= 0) break;
		}
		out = mergeAt(pts, out, idx);
	}
	// Ensure a minimum count on long enough loops by halving the longest flat/rolling piece.
	while (
		out.length < C.minSectionsPerLoop &&
		len(pts, { a, b }) >= C.minSectionsPerLoop * C.minSectionM
	) {
		let idx = -1;
		let longest = 0;
		out.forEach((r, i) => {
			const l = len(pts, r);
			if (!isHill(r.kind) && l > longest && r.b - r.a >= 2) {
				longest = l;
				idx = i;
			}
		});
		if (idx < 0 || longest < 2 * C.minSectionM) break;
		const r = out[idx];
		const mid = Math.round((r.a + r.b) / 2);
		out = [...out.slice(0, idx), { ...r, b: mid }, { ...r, a: mid }, ...out.slice(idx + 1)];
	}
	return out;
}

function buildSections(pts: ProfilePoint[], loopEnds: number[]): Section[] {
	const sections: Section[] = [];
	let a = 0;
	loopEnds.forEach((end, li) => {
		const runs = loopRuns(pts, a, end);
		let climbs = 0;
		let descents = 0;
		const descentTotal = runs.filter((r) => r.kind === 'descent').length;
		runs.forEach((r, ri) => {
			let gain = 0;
			let loss = 0;
			let maxG = -Infinity;
			let minG = Infinity;
			for (let i = r.a; i < r.b; i++) {
				const dz = pts[i + 1].ele - pts[i].ele;
				if (dz > 0) gain += dz;
				else loss -= dz;
			}
			for (let i = r.a; i <= r.b; i++) {
				maxG = Math.max(maxG, pts[i].grade);
				minG = Math.min(minG, pts[i].grade);
			}
			let label: string;
			let labelKey: SectionLabelKey;
			let labelN: number | undefined;
			if (r.kind === 'climb') {
				labelN = ++climbs;
				label = `Climb ${labelN}`;
				labelKey = 'climb';
			} else if (r.kind === 'descent') {
				labelN = descentTotal > 1 ? ++descents : undefined;
				label = labelN ? `Descent ${labelN}` : 'Descent';
				labelKey = 'descent';
			} else if (r.kind === 'rolling') {
				label = 'Rolling';
				labelKey = 'rolling';
			} else if (ri === runs.length - 1 && runs.length > 1) {
				label = 'Run-in';
				labelKey = 'runIn';
			} else {
				label = 'Flat';
				labelKey = 'flat';
			}
			sections.push({
				index: sections.length,
				loop: li + 1,
				kind: r.kind,
				startM: pts[r.a].d,
				endM: pts[r.b].d,
				gainM: gain,
				lossM: loss,
				avgGrade: netGrade(pts, r.a, r.b),
				maxGrade: r.kind === 'descent' ? minG : maxG,
				label,
				labelKey,
				...(labelN ? { labelN } : {})
			});
		});
		a = end;
	});
	return sections;
}

const AID_RE = new RegExp(`(^|[^a-z])(${C.aidKeywords.join('|')})`, 'i');

/** True when a waypoint name looks like an aid station (a keyword at the start of a word). */
export function isAidName(name: string): boolean {
	return AID_RE.test(name);
}

function findAidStations(
	gpx: ParsedGpx,
	pts: ProfilePoint[],
	loopEnds: number[],
	warnings: Warnings
): AidStation[] {
	const found: AidStation[] = [];
	const useAll = gpx.waypoints.length <= C.aidAllWaypointsMax;
	for (const w of gpx.waypoints) {
		if (!useAll && !isAidName(w.name)) continue;
		let a = 0;
		let any = false;
		for (const end of loopEnds) {
			let best = -1;
			let bestDist = Infinity;
			for (let i = a; i <= end; i++) {
				const dd = haversine(w.lat, w.lon, pts[i].lat, pts[i].lon);
				if (dd < bestDist) {
					bestDist = dd;
					best = i;
				}
			}
			if (best >= 0 && bestDist <= C.aidSnapM) {
				found.push({ atM: pts[best].d, label: w.name, source: 'gpx' });
				any = true;
			}
			a = end;
		}
		if (!any)
			warn(
				warnings,
				`Waypoint "${w.name}" is more than ${C.aidSnapM} m from the course and was ignored.`,
				'waypointIgnored',
				{ name: w.name, m: C.aidSnapM }
			);
	}
	found.sort((x, y) => x.atM - y.atM);
	const out: AidStation[] = [];
	for (const s of found) {
		const prev = out[out.length - 1];
		if (prev && s.atM - prev.atM < C.aidDedupeM) continue;
		out.push(s);
	}
	return out;
}

/** Resample, smooth, detect loops, sections and aid stations (from waypoints). */
export function analyzeCourse(gpx: ParsedGpx, opts?: { loops?: number }): Course {
	if (!gpx || gpx.points.length < 2) {
		throw new EngineError(
			'The GPX file needs a track or route with at least two points.',
			'gpxTooFewPoints'
		);
	}
	const warnings: Warnings = { text: [], keys: [] };
	const pts = resample(gpx, warnings);
	const loopEnds = detectLoops(pts, opts?.loops ? Math.floor(opts.loops) : undefined);
	const sections = buildSections(pts, loopEnds);
	const aidStations = findAidStations(gpx, pts, loopEnds, warnings);

	let gain = 0;
	let loss = 0;
	for (let i = 1; i < pts.length; i++) {
		const dz = pts[i].ele - pts[i - 1].ele;
		if (dz > 0) gain += dz;
		else loss -= dz;
	}
	let minLon = Infinity;
	let minLat = Infinity;
	let maxLon = -Infinity;
	let maxLat = -Infinity;
	for (const p of gpx.points) {
		minLon = Math.min(minLon, p.lon);
		maxLon = Math.max(maxLon, p.lon);
		minLat = Math.min(minLat, p.lat);
		maxLat = Math.max(maxLat, p.lat);
	}
	return {
		distanceM: pts[pts.length - 1].d,
		gainM: gain,
		lossM: loss,
		loops: loopEnds.length,
		profile: pts,
		sections,
		aidStations,
		start: { lat: pts[0].lat, lon: pts[0].lon },
		bbox: [minLon, minLat, maxLon, maxLat],
		warnings: warnings.text,
		warningKeys: warnings.keys
	};
}
