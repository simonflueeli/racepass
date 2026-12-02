import { config } from './config';
import type { ParsedGpx, TrackPoint, Waypoint } from './types';

/*
 * Small string/regex GPX reader. No DOMParser: the engine runs in Workers and Node as well.
 * Handles namespace prefixes (<gpx:trkpt>), CDATA, comments, entities, attributes in any order
 * with single or double quotes, and self-closing points.
 */

/** Optional namespace prefix in a tag name. */
const P = '(?:[A-Za-z_][\\w.-]*:)?';

function elementRe(tag: string): RegExp {
	// <tag attrs/>  or  <tag attrs>body</tag>
	return new RegExp(`<${P}${tag}(?=[\\s/>])([^>]*?)(?:/>|>([\\s\\S]*?)</${P}${tag}\\s*>)`, 'g');
}

const TRKPT_RE = elementRe('trkpt');
const RTEPT_RE = elementRe('rtept');
const WPT_RE = elementRe('wpt');

function childText(body: string, tag: string): string | null {
	const m = new RegExp(`<${P}${tag}(?=[\\s>])[^>]*>([\\s\\S]*?)</${P}${tag}\\s*>`).exec(body);
	return m ? decodeText(m[1]) : null;
}

function attr(attrs: string, name: string): string | null {
	const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`).exec(attrs);
	return m ? decodeText(m[2]) : null;
}

function decodeText(raw: string): string {
	// CDATA content is literal; everything else has tags stripped and entities decoded.
	const parts = raw.split(/(<!\[CDATA\[[\s\S]*?\]\]>)/);
	return parts
		.map((p) =>
			p.startsWith('<![CDATA[') ? p.slice(9, -3) : decodeEntities(p.replace(/<[^>]*>/g, ''))
		)
		.join('')
		.trim();
}

function decodeEntities(s: string): string {
	return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_m, e: string) => {
		if (e === 'amp') return '&';
		if (e === 'lt') return '<';
		if (e === 'gt') return '>';
		if (e === 'quot') return '"';
		if (e === 'apos') return "'";
		const code = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
		return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
	});
}

function parseCoord(attrs: string): { lat: number; lon: number } | null {
	const latS = attr(attrs, 'lat');
	const lonS = attr(attrs, 'lon');
	if (latS === null || lonS === null) return null;
	const lat = Number(latS);
	const lon = Number(lonS);
	if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
	if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
	return { lat, lon };
}

function parseEle(body: string | undefined): number | null {
	if (!body) return null;
	const t = childText(body, 'ele');
	if (t === null || t === '') return null;
	const v = Number(t);
	return Number.isFinite(v) ? v : null;
}

function readPoints(xml: string, re: RegExp): TrackPoint[] {
	const out: TrackPoint[] = [];
	re.lastIndex = 0;
	for (let m = re.exec(xml); m; m = re.exec(xml)) {
		const c = parseCoord(m[1]);
		if (!c) continue;
		out.push({ lat: c.lat, lon: c.lon, ele: parseEle(m[2]) });
	}
	return out;
}

/** Text of the first element `tag` (e.g. trk) for its direct <name>, ignoring nested points. */
function firstContainerName(xml: string, tag: string): string | null {
	const m = new RegExp(`<${P}${tag}(?=[\\s>])[^>]*>([\\s\\S]*?)</${P}${tag}\\s*>`).exec(xml);
	if (!m) return null;
	// Only look before the first point/segment so a point's <name> is not taken.
	const head = m[1].split(new RegExp(`<${P}(?:trkseg|trkpt|rtept)(?=[\\s/>])`))[0];
	const n = childText(head, 'name');
	return n ? n : null;
}

/** Parse GPX XML into points and waypoints. Throws an Error with a user-facing message. */
export function parseGpx(xml: string): ParsedGpx {
	if (typeof xml !== 'string' || xml.trim() === '') {
		throw new Error('The GPX file is empty.');
	}
	if (xml.length > config.gpx.maxBytes) {
		throw new Error('The GPX file is larger than 10 MB.');
	}
	// Drop comments and the BOM; CDATA stays (decoded where text is read).
	const noBom = xml.charCodeAt(0) === 0xfeff ? xml.slice(1) : xml;
	const src = noBom.replace(/<!--[\s\S]*?-->/g, '');
	if (!new RegExp(`<${P}gpx(?=[\\s>])`).test(src)) {
		throw new Error('This is not a GPX file (no <gpx> element found).');
	}

	let points = readPoints(src, TRKPT_RE);
	if (points.length === 0) points = readPoints(src, RTEPT_RE);

	const waypoints: Waypoint[] = [];
	WPT_RE.lastIndex = 0;
	for (let m = WPT_RE.exec(src); m; m = WPT_RE.exec(src)) {
		const c = parseCoord(m[1]);
		if (!c) continue;
		const name = (m[2] ? childText(m[2], 'name') : null) || `Waypoint ${waypoints.length + 1}`;
		waypoints.push({ lat: c.lat, lon: c.lon, name });
	}

	if (points.length === 0 && waypoints.length === 0) {
		throw new Error('The GPX file has no track or route points.');
	}

	const metadataName = firstContainerName(src, 'metadata');
	const name = metadataName ?? firstContainerName(src, 'trk') ?? firstContainerName(src, 'rte');

	return { name, points, waypoints };
}
