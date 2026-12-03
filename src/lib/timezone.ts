/**
 * Race timezone helpers. Pure TypeScript, no network: the IANA zone comes from an offline
 * lat/lon lookup (`@photostructure/tz-lookup`, ~73 KB of polygon data, no dependencies, runs in a
 * Cloudflare Worker and in the browser).
 */
import tzLookup from '@photostructure/tz-lookup';

/** IANA zone for a coordinate, or null for invalid input. Open sea returns an `Etc/GMT±N` zone. */
export function timezoneFor(lat: number, lon: number): string | null {
	if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
	try {
		return tzLookup(lat, lon);
	} catch {
		return null; // out-of-range coordinates
	}
}
