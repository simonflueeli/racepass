import { config } from './config';

const RAD = Math.PI / 180;

/** Great-circle distance in metres between two lat/lon points (degrees). */
export function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
	const dLat = (lat2 - lat1) * RAD;
	const dLon = (lon2 - lon1) * RAD;
	const s1 = Math.sin(dLat / 2);
	const s2 = Math.sin(dLon / 2);
	const a = s1 * s1 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * s2 * s2;
	return 2 * config.geo.earthRadiusM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Initial bearing from point 1 to point 2 in degrees, 0 = north, clockwise, in [0, 360). */
export function bearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
	const p1 = lat1 * RAD;
	const p2 = lat2 * RAD;
	const dl = (lon2 - lon1) * RAD;
	const y = Math.sin(dl) * Math.cos(p2);
	const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
	const deg = Math.atan2(y, x) / RAD;
	return (deg + 360) % 360;
}

/** Point reached from (lat, lon) after `distM` metres on initial bearing `bearingDeg`. */
export function destination(
	lat: number,
	lon: number,
	bearingDeg: number,
	distM: number
): { lat: number; lon: number } {
	const d = distM / config.geo.earthRadiusM;
	const b = bearingDeg * RAD;
	const p1 = lat * RAD;
	const l1 = lon * RAD;
	const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
	const l2 =
		l1 +
		Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
	return { lat: p2 / RAD, lon: ((((l2 / RAD + 540) % 360) + 360) % 360) - 180 };
}
