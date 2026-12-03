import { config, type DistanceCategory } from './config';
import type {
	AthleteInputs,
	BikeCueKey,
	BikeSectionPlan,
	Conditions,
	Course,
	EngineText,
	Section
} from './types';

const B = config.bike;
const RAD = Math.PI / 180;

/** Air density (kg/m³) from altitude (m) and temperature (°C), standard atmosphere pressure. */
export function airDensity(eleM: number, tempC: number): number {
	const p = B.seaLevelPressurePa * Math.pow(Math.max(0, 1 - 2.25577e-5 * eleM), 5.25588);
	return p / (B.airGasConstant * (tempC + 273.15));
}

export interface PhysicsInput {
	powerW: number;
	grade: number;
	massKg: number;
	cdaM2: number;
	rho: number;
	/** Wind component against the rider, m/s (negative = tailwind). */
	headwindMS: number;
}

/** Steady-state speed (m/s) for a given rider power, clamped to [minSpeed, maxSpeed]. */
export function solveSpeed(i: PhysicsInput): number {
	const theta = Math.atan(i.grade);
	const fGravRoll = i.massKg * B.gravity * (B.crr * Math.cos(theta) + Math.sin(theta));
	const pWheel = Math.max(0, i.powerW) * B.drivetrainEfficiency;
	const k = 0.5 * i.rho * i.cdaM2;
	const f = (v: number) => {
		const va = v + i.headwindMS;
		return v * (fGravRoll + k * va * Math.abs(va)) - pWheel;
	};
	let lo = 0.05;
	let hi = B.maxSpeedMS;
	if (f(hi) <= 0) return B.maxSpeedMS;
	for (let n = 0; n < B.speedSolveIterations; n++) {
		const mid = (lo + hi) / 2;
		if (f(mid) > 0) hi = mid;
		else lo = mid;
	}
	return Math.max(B.minSpeedMS, (lo + hi) / 2);
}

/** CdA used for an athlete: position default × calibrated factor (clamped to the config bounds). */
export function effectiveCda(athlete: Pick<AthleteInputs, 'position' | 'cdaFactor'>): number {
	const f = athlete.cdaFactor;
	const c = config.calibration;
	const factor =
		typeof f === 'number' && Number.isFinite(f) ? Math.min(c.cdaMax, Math.max(c.cdaMin, f)) : 1;
	return B.cdaM2[athlete.position] * factor;
}

/**
 * Time (s) to ride the profile between `startM` and `endM` at a constant power, with the
 * position CdA scaled by `cdaFactor`. Used by calibration (actual power → expected time).
 */
export function sectionTimeAtPower(
	course: Course,
	athlete: AthleteInputs,
	cond: Conditions,
	startM: number,
	endM: number,
	powerW: number,
	cdaFactor: number
): number {
	const prof = course.profile;
	const mass = athlete.weightKg + B.bikeMassKg;
	const cda = B.cdaM2[athlete.position] * cdaFactor;
	let t = 0;
	for (let k = 0; k < prof.length - 1; k++) {
		const a = prof[k];
		const b = prof[k + 1];
		const mid = (a.d + b.d) / 2;
		if (mid < startM || mid >= endM) continue;
		const dist = b.d - a.d;
		if (dist <= 0) continue;
		const v = solveSpeed({
			powerW,
			grade: (b.ele - a.ele) / dist,
			massKg: mass,
			cdaM2: cda,
			rho: airDensity((a.ele + b.ele) / 2, cond.tempC),
			headwindMS: cond.windMS * Math.cos((cond.windFromDeg - a.heading) * RAD)
		});
		t += dist / v;
	}
	return t;
}

export function bikeCategory(distanceType: string, bikeM: number): DistanceCategory {
	if (
		distanceType === 'sprint' ||
		distanceType === 'olympic' ||
		distanceType === '70.3' ||
		distanceType === 'full'
	)
		return distanceType;
	const t = config.customCategoryBikeM;
	if (bikeM <= t.sprint) return 'sprint';
	if (bikeM <= t.olympic) return 'olympic';
	if (bikeM <= t['70.3']) return '70.3';
	return 'full';
}

function roundW(w: number): number {
	return Math.round(w / B.roundW) * B.roundW;
}

export interface BikeSim {
	totalS: number;
	/** Time at each profile point (s from bike start). */
	cumT: Float64Array;
	/** Power per profile segment (W, using the estimated FTP when there is no power meter). */
	segP: Float64Array;
	segT: Float64Array;
	sections: BikeSectionPlan[];
	avgW: number;
	npW: number;
	ftpW: number;
	hasPower: boolean;
	flatTargetW: number;
}

interface SectionPacing {
	mode: 'steady' | 'cap' | 'spin';
	targetW: number;
	capW: number;
	rideW: number;
	isRunIn: boolean;
}

function meanHeadwind(course: Course, s: Section, cond: Conditions): number {
	let sum = 0;
	let n = 0;
	for (const p of course.profile) {
		if (p.d < s.startM || p.d > s.endM) continue;
		sum += cond.windMS * Math.cos((cond.windFromDeg - p.heading) * RAD);
		n++;
	}
	return n ? sum / n : 0;
}

/** Simulate the bike leg at a flat-target intensity `factor` (fraction of FTP). */
export function simulateBike(
	course: Course,
	athlete: AthleteInputs,
	cond: Conditions,
	cat: DistanceCategory,
	factor: number,
	baseFactor: number
): BikeSim {
	const hasPower = athlete.ftpW !== null && athlete.ftpW > 0;
	const ftp = hasPower ? (athlete.ftpW as number) : athlete.weightKg * B.noFtpWPerKg;
	const flatW = roundW(ftp * factor);
	// Climb cap is fixed by FTP (owner decision): a target goal pushes the flats, not the climbs.
	const capBase = ftp * B.climbCapOfFtp[cat];
	void baseFactor;
	const mass = athlete.weightKg + B.bikeMassKg;
	const cda = effectiveCda(athlete);

	const pacing: SectionPacing[] = course.sections.map((s) => {
		const isRunIn = s.label === 'Run-in';
		if (s.kind === 'climb') {
			const bonus = meanHeadwind(course, s, cond) > B.headwindCapMinMS ? B.headwindCapBonusW : 0;
			const capW = roundW(capBase) + bonus;
			return { mode: 'cap', targetW: flatW, capW, rideW: capW * B.climbRideOfCap, isRunIn };
		}
		if (s.kind === 'descent') {
			const w = flatW * B.spinOfTarget;
			return { mode: 'spin', targetW: w, capW: 0, rideW: w, isRunIn };
		}
		const t = roundW(
			flatW * (isRunIn ? B.runInOfTarget : s.kind === 'rolling' ? B.rollingOfTarget : 1)
		);
		return { mode: 'steady', targetW: t, capW: 0, rideW: t, isRunIn };
	});

	const prof = course.profile;
	const nSeg = prof.length - 1;
	const segP = new Float64Array(nSeg);
	const segT = new Float64Array(nSeg);
	const cumT = new Float64Array(prof.length);
	const secT = new Float64Array(course.sections.length);
	const secHead = new Float64Array(course.sections.length);
	let si = 0;
	for (let k = 0; k < nSeg; k++) {
		const a = prof[k];
		const b = prof[k + 1];
		const mid = (a.d + b.d) / 2;
		while (si < course.sections.length - 1 && mid > course.sections[si].endM) si++;
		const pc = pacing[si];
		const dist = b.d - a.d;
		const grade = dist > 0 ? (b.ele - a.ele) / dist : 0;
		const hw = cond.windMS * Math.cos((cond.windFromDeg - a.heading) * RAD);
		const rho = airDensity((a.ele + b.ele) / 2, cond.tempC);
		const spinW = flatW * B.spinOfTarget;
		let p: number;
		if (pc.mode === 'spin') p = spinW;
		else if (pc.mode === 'cap') p = grade >= B.climbCapMinGrade ? pc.rideW : pc.targetW;
		else if (grade < B.spinBelowGrade) p = spinW;
		else {
			// Variable pacing: a bit more on rises, a bit less on dips, never above the climb cap.
			const capW = roundW(capBase);
			p = Math.min(capW, Math.max(spinW, pc.rideW * (1 + B.gradePowerGain * grade)));
		}
		const phys = { powerW: p, grade, massKg: mass, cdaM2: cda, rho, headwindMS: hw };
		let v = solveSpeed(phys);
		if (pc.mode !== 'spin' && p > spinW && v > B.spinAboveSpeedMS) {
			p = spinW;
			v = Math.max(B.spinAboveSpeedMS, solveSpeed({ ...phys, powerW: p }));
		}
		const t = dist / v;
		segP[k] = p;
		segT[k] = t;
		cumT[k + 1] = cumT[k] + t;
		secT[si] += t;
		secHead[si] += hw * t;
	}
	const totalS = cumT[nSeg];

	let work = 0;
	for (let k = 0; k < nSeg; k++) work += segP[k] * segT[k];
	const avgW = totalS > 0 ? work / totalS : 0;
	const npW = normalizedPower(segP, segT);

	const sections: BikeSectionPlan[] = course.sections.map((s, i) => {
		const pc = pacing[i];
		const durationS = secT[i];
		const speedKmh = durationS > 0 ? ((s.endM - s.startM) / durationS) * 3.6 : 0;
		const headwind = durationS > 0 ? secHead[i] / durationS : 0;
		return {
			sectionIndex: s.index,
			loop: s.loop,
			kind: s.kind,
			label: s.label,
			...(s.labelKey ? { labelKey: s.labelKey } : {}),
			...(s.labelN ? { labelN: s.labelN } : {}),
			startM: s.startM,
			endM: s.endM,
			avgGrade: s.avgGrade,
			targetW: hasPower && pc.mode === 'steady' ? pc.targetW : null,
			capW: hasPower && pc.mode === 'cap' ? pc.capW : null,
			mode: pc.mode,
			speedKmh,
			durationS,
			...cueFor(s, pc, i, course, hasPower, speedKmh, headwind)
		};
	});

	return { totalS, cumT, segP, segT, sections, avgW, npW, ftpW: ftp, hasPower, flatTargetW: flatW };
}

/** Normalized Power: 30 s rolling mean of power sampled at 1 s, 4th-power mean, 4th root. */
export function normalizedPower(segP: Float64Array, segT: Float64Array): number {
	const total = segT.reduce((a, b) => a + b, 0);
	const n = Math.floor(total);
	if (n < 1) return 0;
	const samples = new Float64Array(n);
	let k = 0;
	let segEnd = segT[0] ?? 0;
	for (let s = 0; s < n; s++) {
		const t = s + 0.5;
		while (t > segEnd && k < segT.length - 1) {
			k++;
			segEnd += segT[k];
		}
		samples[s] = segP[k];
	}
	const w = Math.min(config.bike.npWindowS, n);
	let sum = 0;
	let acc = 0;
	let count = 0;
	for (let s = 0; s < n; s++) {
		sum += samples[s];
		if (s >= w) sum -= samples[s - w];
		if (s >= w - 1) {
			acc += Math.pow(sum / w, 4);
			count++;
		}
	}
	return count ? Math.pow(acc / count, 0.25) : 0;
}

/**
 * Coaching cue as parts (keys for the UI) and as the English text: the parts joined with ". ",
 * except ", " before `headwind`.
 */
function cueFor(
	s: Section,
	pc: SectionPacing,
	i: number,
	course: Course,
	hasPower: boolean,
	speedKmh: number,
	headwindMS: number
): { cue: string; cueParts: EngineText<BikeCueKey>[] } {
	const aid = course.aidStations.find((a) => a.atM >= s.startM && a.atM < s.endM);
	const lastSection = i === course.sections.length - 1;
	const parts: EngineText<BikeCueKey>[] = [];
	if (s.loop > 1 && course.sections[i - 1]?.loop !== s.loop) {
		parts.push({ key: 'loopRepeat', params: { loop: s.loop } });
	}
	if (s.kind === 'climb') {
		if (!hasPower) parts.push({ key: 'easyGear' });
		parts.push({ key: s.avgGrade >= 0.05 ? 'seatedNoChase' : 'shortStayAero' });
		if (headwindMS > config.bike.headwindCapMinMS) parts.push({ key: 'headwind' });
	} else if (s.kind === 'descent') {
		parts.push({ key: 'spinRecoverEat' });
	} else if (pc.isRunIn) {
		parts.push({ key: lastSection ? 'easeOffT2' : 'smoothEatBeforeLoop' });
	} else if (s.kind === 'rolling') {
		parts.push({ key: 'smoothOverTops' });
	} else if (i === 0) {
		parts.push({ key: 'settleWaterOnly' });
	} else {
		parts.push({ key: 'stayAeroSteady' });
	}
	if (aid) {
		parts.push({ key: 'aidAt', params: { label: aid.label, km: Math.round(aid.atM / 1000) } });
	}
	if (!hasPower && s.kind !== 'descent') {
		parts.push({ key: 'noPowerHold', params: { kmh: Math.round(speedKmh) } });
	}
	return { cue: englishCue(parts), cueParts: parts };
}

const CUE_EN: Record<BikeCueKey, (p: Record<string, string | number>) => string> = {
	loopRepeat: (p) => `Loop ${p.loop}: same targets, −5 W if HR drifts`,
	easyGear: () => 'Easy gear, breathe steady',
	seatedNoChase: () => "Seated, don't chase riders",
	shortStayAero: () => 'Short, stay aero where you can',
	headwind: () => 'headwind',
	spinRecoverEat: () => 'Spin, recover, eat at the bottom',
	easeOffT2: () => 'Ease off, spin up for T2',
	smoothEatBeforeLoop: () => 'Smooth, eat and drink before the next loop',
	smoothOverTops: () => 'Smooth over the tops',
	settleWaterOnly: () => 'Settle, water only first 10 min',
	stayAeroSteady: () => 'Stay aero, steady pressure',
	aidAt: (p) => `${p.label} at km ${p.km}`,
	noPowerHold: (p) => `No power meter: hold about ${p.kmh} km/h`
};

function englishCue(parts: EngineText<BikeCueKey>[]): string {
	return parts
		.map(
			(p, k) => (k === 0 ? '' : p.key === 'headwind' ? ', ' : '. ') + CUE_EN[p.key](p.params ?? {})
		)
		.join('');
}
