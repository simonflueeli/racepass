import { describe, expect, it } from 'vitest';
import { parseGpx } from './index';

describe('parseGpx', () => {
	it('reads a plain track with elevation and a metadata name', () => {
		const xml = `<?xml version="1.0"?>
<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>Race &amp; Course</name></metadata>
  <trk><name>Track name</name><trkseg>
    <trkpt lat="47.1" lon="8.1"><ele>400.5</ele><time>2026-01-01T00:00:00Z</time></trkpt>
    <trkpt lon="8.2" lat="47.2"><ele>410</ele></trkpt>
  </trkseg></trk>
</gpx>`;
		const g = parseGpx(xml);
		expect(g.name).toBe('Race & Course');
		expect(g.points).toEqual([
			{ lat: 47.1, lon: 8.1, ele: 400.5 },
			{ lat: 47.2, lon: 8.2, ele: 410 }
		]);
		expect(g.waypoints).toEqual([]);
	});

	it('handles namespace prefixes, single quotes, self-closing points and CDATA names', () => {
		const xml = `<gpx:gpx xmlns:gpx='http://www.topografix.com/GPX/1/1'>
  <gpx:trk><gpx:name><![CDATA[Loop <A> & B]]></gpx:name>
    <gpx:trkseg>
      <gpx:trkpt lat='1.5' lon='2.5'/>
      <gpx:trkpt   lon = "2.6"   lat = '1.6' >
        <gpx:ele>12</gpx:ele>
        <gpx:extensions><ns3:TrackPointExtension><ns3:hr>140</ns3:hr></ns3:TrackPointExtension></gpx:extensions>
      </gpx:trkpt>
    </gpx:trkseg>
  </gpx:trk>
</gpx:gpx>`;
		const g = parseGpx(xml);
		expect(g.name).toBe('Loop <A> & B');
		expect(g.points).toEqual([
			{ lat: 1.5, lon: 2.5, ele: null },
			{ lat: 1.6, lon: 2.6, ele: 12 }
		]);
	});

	it('accepts a leading byte-order mark', () => {
		const xml =
			String.fromCharCode(0xfeff) +
			'<gpx><trk><trkseg><trkpt lat="1" lon="1"/></trkseg></trk></gpx>';
		expect(parseGpx(xml).points).toHaveLength(1);
	});

	it('concatenates several segments and tracks in document order', () => {
		const xml = `<gpx><trk><trkseg><trkpt lat="1" lon="1"/></trkseg><trkseg><trkpt lat="2" lon="2"/></trkseg></trk>
<trk><trkseg><trkpt lat="3" lon="3"/></trkseg></trk></gpx>`;
		expect(parseGpx(xml).points.map((p) => p.lat)).toEqual([1, 2, 3]);
	});

	it('returns null elevation when there is none', () => {
		const g = parseGpx(
			'<gpx><trk><trkseg><trkpt lat="1" lon="1"></trkpt><trkpt lat="1.1" lon="1"><ele></ele></trkpt></trkseg></trk></gpx>'
		);
		expect(g.points.every((p) => p.ele === null)).toBe(true);
	});

	it('falls back to route points when there is no track', () => {
		const xml = `<gpx><rte><name>Route</name><rtept lat="5" lon="6"><ele>1</ele></rtept><rtept lat="5.1" lon="6"/></rte></gpx>`;
		const g = parseGpx(xml);
		expect(g.name).toBe('Route');
		expect(g.points).toHaveLength(2);
		expect(g.points[0]).toEqual({ lat: 5, lon: 6, ele: 1 });
	});

	it('reads waypoints with names, and names missing ones', () => {
		const xml = `<gpx>
<wpt lat="47" lon="8"><ele>400</ele><name>Aid station 1</name><sym>Water</sym></wpt>
<wpt lon="8.1" lat="47.1"/>
<trk><trkseg><trkpt lat="47" lon="8"/><trkpt lat="47.01" lon="8"/></trkseg></trk></gpx>`;
		const g = parseGpx(xml);
		expect(g.waypoints).toEqual([
			{ lat: 47, lon: 8, name: 'Aid station 1' },
			{ lat: 47.1, lon: 8.1, name: 'Waypoint 2' }
		]);
		// The track name is not taken from a waypoint.
		expect(g.name).toBeNull();
	});

	it('ignores comments and points with invalid coordinates', () => {
		const xml = `<gpx><!-- <trkpt lat="9" lon="9"/> --><trk><trkseg>
<trkpt lat="abc" lon="1"/><trkpt lat="95" lon="1"/><trkpt lat="1" lon="1"/><trkpt lat="1.2" lon="1"/></trkseg></trk></gpx>`;
		expect(parseGpx(xml).points.map((p) => p.lat)).toEqual([1, 1.2]);
	});

	it('throws clear errors for empty, non-GPX and pointless files', () => {
		expect(() => parseGpx('')).toThrow(/empty/);
		expect(() => parseGpx('   \n')).toThrow(/empty/);
		expect(() => parseGpx('<html><body>nope</body></html>')).toThrow(/not a GPX/);
		expect(() => parseGpx('{"lat": 1}')).toThrow(/not a GPX/);
		expect(() => parseGpx('<gpx version="1.1"></gpx>')).toThrow(/no track or route/);
	});

	it('rejects an unclosed comment', () => {
		expect(() => parseGpx('<gpx><!-- never closed <trkpt lat="1" lon="1"/></gpx>')).toThrow(
			/unclosed comment/
		);
	});

	it('still reads CDATA names and prefixed tags', () => {
		const xml = `<gpx:gpx><gpx:trk><gpx:name><![CDATA[A <b> & c]]></gpx:name><gpx:trkseg>
<gpx:trkpt lat='1' lon='2'><gpx:ele>3</gpx:ele></gpx:trkpt></gpx:trkseg></gpx:trk></gpx:gpx>`;
		const g = parseGpx(xml);
		expect(g.name).toBe('A <b> & c');
		expect(g.points).toEqual([{ lat: 1, lon: 2, ele: 3 }]);
	});

	// Adversarial ~5 MB inputs must not trigger super-linear regex behaviour.
	const MB5 = 5 * 1024 * 1024;
	const repeat = (unit: string) => unit.repeat(Math.ceil(MB5 / unit.length));
	const valid = '<trkpt lat="1" lon="2"><ele>3</ele></trkpt>';
	const cases: Record<string, string> = {
		'unclosed comments': `<gpx>${repeat('<!--')}</gpx>`,
		'unclosed CDATA in a name': `<gpx><metadata><name>${repeat('<![CDATA[')}</name></metadata>${valid}</gpx>`,
		'unclosed trkpt': `<gpx>${repeat('<trkpt lat="1" lon="2">')}</gpx>`,
		'unclosed ele': `<gpx><trk><trkseg><trkpt lat="1" lon="2">${repeat('<ele>')}</trkpt></trkseg></trk></gpx>`,
		'unclosed attribute quotes': `<gpx><trkpt ${repeat('lat=" ')}></trkpt>${valid}</gpx>`,
		'huge whitespace in attributes': `<gpx><trkpt lat${' '.repeat(MB5)}lon="2"></trkpt>${valid}</gpx>`,
		'angle brackets without end': `<gpx><trk><name>${repeat('<')}</name>${valid}</trk></gpx>`,
		'unclosed tags': `<gpx>${repeat('<trkpt ')}</gpx>`
	};
	for (const [name, xml] of Object.entries(cases)) {
		it(`handles ${name} in well under 500 ms`, () => {
			const t0 = performance.now();
			try {
				parseGpx(xml);
			} catch {
				// rejecting is fine
			}
			const ms = performance.now() - t0;
			expect(ms).toBeLessThan(500);
		});
	}
});
