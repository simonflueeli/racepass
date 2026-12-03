import { config } from './config';
import type { ParsedGpx, TrackPoint, Waypoint } from './types';
import { EngineError } from './errors';

/*
 * Small string/regex GPX reader. No DOMParser: the engine runs in Workers and Node as well.
 * Handles namespace prefixes (<gpx:trkpt>), CDATA, comments, entities, attributes in any order
 * with single or double quotes, and self-closing points.
 */

/** Optional namespace prefix in a tag name. */
const P = '(?:[A-Za-z_][\\w.-]*:)?';

/*
 * Everything below is linear in the input size, also for adversarial files (many unclosed
 * comments, CDATA sections, tags or quotes): no lazy `[\s\S]*?` scans that restart at every
 * opening token. Where a closing token is missing once, it is missing for every later opening
 * token too, so the search is not repeated.
 */

interface Found {
	attrs: string;
	/** Inner text, or undefined for a self-closing element. */
	body: string | undefined;
	/** Index just after the element. */
	end: number;
}

/** Scans `xml` for elements named `tag` (any namespace prefix), in document order. */
function* elements(xml: string, tag: string, selfClosing: boolean): Generator<Found> {
	const open = new RegExp(`<${P}${tag}(?=[${selfClosing ? '\\s/>' : '\\s>'}])`, 'g');
	const close = new RegExp(`</${P}${tag}\\s*>`, 'g');
	let closeMissing = false;
	let at = 0;
	for (;;) {
		open.lastIndex = at;
		const m = open.exec(xml);
		if (!m) return;
		const gt = xml.indexOf('>', open.lastIndex);
		if (gt < 0) return;
		const attrs = xml.slice(open.lastIndex, gt);
		if (selfClosing && xml.charCodeAt(gt - 1) === 47 /* / */ && gt - 1 >= open.lastIndex) {
			yield { attrs: attrs.slice(0, -1), body: undefined, end: gt + 1 };
			at = gt + 1;
			continue;
		}
		if (closeMissing) {
			at = gt + 1;
			continue;
		}
		close.lastIndex = gt + 1;
		const c = close.exec(xml);
		if (!c) {
			closeMissing = true;
			at = gt + 1;
			continue;
		}
		yield { attrs, body: xml.slice(gt + 1, c.index), end: close.lastIndex };
		at = close.lastIndex;
	}
}

function childText(body: string, tag: string): string | null {
	for (const el of elements(body, tag, false)) return decodeText(el.body ?? '');
	return null;
}

/** First value of each attribute name in `want`; linear tokenizer (single or double quotes). */
function attrs(src: string, want: string[]): Record<string, string> {
	const out: Record<string, string> = {};
	const n = src.length;
	let i = 0;
	const isWs = (c: number) => c === 32 || c === 9 || c === 10 || c === 13 || c === 12;
	while (i < n) {
		while (i < n && isWs(src.charCodeAt(i))) i++;
		const nameStart = i;
		while (i < n && !isWs(src.charCodeAt(i)) && src[i] !== '=' && src[i] !== '/') i++;
		const name = src.slice(nameStart, i);
		while (i < n && isWs(src.charCodeAt(i))) i++;
		if (src[i] !== '=') {
			if (i === nameStart) i++;
			continue;
		}
		i++;
		while (i < n && isWs(src.charCodeAt(i))) i++;
		const q = src[i];
		if (q !== '"' && q !== "'") continue;
		const endQ = src.indexOf(q, i + 1);
		if (endQ < 0) break;
		if (want.includes(name) && !(name in out)) out[name] = src.slice(i + 1, endQ);
		i = endQ + 1;
	}
	return out;
}

function decodeText(raw: string): string {
	// CDATA content is literal; everything else has tags stripped and entities decoded.
	let out = '';
	let at = 0;
	for (;;) {
		const start = raw.indexOf('<![CDATA[', at);
		const end = start < 0 ? -1 : raw.indexOf(']]>', start + 9);
		if (end < 0) {
			out += decodeEntities(stripTags(raw.slice(at)));
			break;
		}
		out += decodeEntities(stripTags(raw.slice(at, start))) + raw.slice(start + 9, end);
		at = end + 3;
	}
	return out.trim();
}

/** Removes `<...>` runs; a `<` with no later `>` stays as text. */
function stripTags(s: string): string {
	let out = '';
	let at = 0;
	for (;;) {
		const lt = s.indexOf('<', at);
		if (lt < 0) break;
		const gt = s.indexOf('>', lt + 1);
		if (gt < 0) break;
		out += s.slice(at, lt);
		at = gt + 1;
	}
	return out + s.slice(at);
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

function parseCoord(attrSrc: string): { lat: number; lon: number } | null {
	const a = attrs(attrSrc, ['lat', 'lon']);
	if (a.lat === undefined || a.lon === undefined) return null;
	const lat = Number(decodeText(a.lat));
	const lon = Number(decodeText(a.lon));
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

function readPoints(xml: string, tag: string): TrackPoint[] {
	const out: TrackPoint[] = [];
	for (const el of elements(xml, tag, true)) {
		const c = parseCoord(el.attrs);
		if (!c) continue;
		out.push({ lat: c.lat, lon: c.lon, ele: parseEle(el.body) });
	}
	return out;
}

/** Text of the first element `tag` (e.g. trk) for its direct <name>, ignoring nested points. */
function firstContainerName(xml: string, tag: string): string | null {
	let body: string | undefined;
	for (const el of elements(xml, tag, false)) {
		body = el.body;
		break;
	}
	if (body === undefined) return null;
	// Only look before the first point/segment so a point's <name> is not taken.
	const head = body.split(new RegExp(`<${P}(?:trkseg|trkpt|rtept)(?=[\\s/>])`))[0];
	const n = childText(head, 'name');
	return n ? n : null;
}

/** Removes `<!-- -->` comments in one pass; an unclosed comment is an error. */
function stripComments(s: string): string {
	let out = '';
	let at = 0;
	for (;;) {
		const start = s.indexOf('<!--', at);
		if (start < 0) return at === 0 ? s : out + s.slice(at);
		const end = s.indexOf('-->', start + 4);
		if (end < 0)
			throw new EngineError(
				'This GPX file has an unclosed comment and cannot be read.',
				'gpxUnclosedComment'
			);
		out += s.slice(at, start);
		at = end + 3;
	}
}

/** Parse GPX XML into points and waypoints. Throws an Error with a user-facing message. */
export function parseGpx(xml: string): ParsedGpx {
	if (typeof xml !== 'string' || xml.trim() === '') {
		throw new EngineError('The GPX file is empty.', 'gpxEmpty');
	}
	if (xml.length > config.gpx.maxBytes) {
		throw new EngineError('The GPX file is larger than 10 MB.', 'gpxTooLarge');
	}
	// Drop comments and the BOM; CDATA stays (decoded where text is read).
	const noBom = xml.charCodeAt(0) === 0xfeff ? xml.slice(1) : xml;
	const src = stripComments(noBom);
	if (!new RegExp(`<${P}gpx(?=[\\s>])`).test(src)) {
		throw new EngineError('This is not a GPX file (no <gpx> element found).', 'gpxNotGpx');
	}

	let points = readPoints(src, 'trkpt');
	if (points.length === 0) points = readPoints(src, 'rtept');

	const waypoints: Waypoint[] = [];
	for (const el of elements(src, 'wpt', true)) {
		const c = parseCoord(el.attrs);
		if (!c) continue;
		const name =
			(el.body ? childText(el.body, 'name') : null) || `Waypoint ${waypoints.length + 1}`;
		waypoints.push({ lat: c.lat, lon: c.lon, name });
	}

	if (points.length === 0 && waypoints.length === 0) {
		throw new EngineError('The GPX file has no track or route points.', 'gpxNoPoints');
	}

	const metadataName = firstContainerName(src, 'metadata');
	const name = metadataName ?? firstContainerName(src, 'trk') ?? firstContainerName(src, 'rte');

	return { name, points, waypoints };
}
