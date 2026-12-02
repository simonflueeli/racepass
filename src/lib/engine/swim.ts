import { config } from './config';

/** Open-water swim split: pool pace + a small open-water cost. */
export function swimSplit(
	swimM: number,
	poolPaceSPer100m: number
): { swimS: number; paceSPer100m: number } {
	const pace = poolPaceSPer100m + config.swim.paceAddSPer100m;
	return { swimS: Math.round((swimM / 100) * pace), paceSPer100m: pace };
}
