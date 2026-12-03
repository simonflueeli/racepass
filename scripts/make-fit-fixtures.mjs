/**
 * Writes the synthetic .FIT fixtures for the post-race review (M7) with the Garmin FIT SDK
 * Encoder. Deterministic (no randomness, fixed start time). Run: `node scripts/make-fit-fixtures.mjs`.
 *
 * The race: the mockup athlete on the 2-loop 70.3 fixture course (tests/fixtures/bike-70.3-2loops.gpx),
 * 74 kg, TT bike with a slightly draggier setup than the model's (CdA 0.25 vs 0.24).
 *   swim 1,900 m at 1:45/100 m · T1 4:41 · bike: flats 212 W, climbs 268 W (over the 255 W cap),
 *   descents 110 W · T2 2:44 · run 4:52/km to km 13, then fading to ~5:20/km.
 * Bike record distances read 1% long (GPS), so the summary has to scale them to the course.
 *
 * Output (tests/fixtures/fit/):
 *   multisport-70.3.fit  one triathlon file: sessions swim / transition / bike / transition / run
 *   swim.fit, bike.fit, run.fit  the same race as three separate activity files
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { Encoder, Profile } from '@garmin/fitsdk';

const OUT = new URL('../tests/fixtures/fit/', import.meta.url);
const GPX = new URL('../tests/fixtures/bike-70.3-2loops.gpx', import.meta.url);
const START = Date.UTC(2027, 5, 14, 6, 0, 0); // 08:00 local (Europe/Zurich, CEST)

/**
 * @typedef {{ t: number, distance: number, heartRate?: number, power?: number, speed?: number }} Rec
 * @typedef {{ sport: string, t0: number, durationS: number, distance: number, records: Rec[], avgHeartRate: number, avgPower?: number }} Leg
 */

/** FIT SDK message objects are typed loosely here (field names as in the FIT profile). */
const mesg = (/** @type {Record<string, unknown>} */ m) =>
	/** @type {import('@garmin/fitsdk').Mesg} */ (m);

// ---------- course ----------
function courseFromGpx() {
	const xml = readFileSync(GPX, 'utf8');
	const pts = [
		...xml.matchAll(/<trkpt lat="([\d.-]+)" lon="([\d.-]+)"><ele>([\d.-]+)<\/ele>/g)
	].map((m) => ({ lat: +m[1], lon: +m[2], ele: +m[3] }));
	const R = 6371008.8;
	const rad = Math.PI / 180;
	let d = 0;
	/** @type {{ d: number, ele: number }[]} */
	const out = [];
	pts.forEach((p, i) => {
		if (i > 0) {
			const a = pts[i - 1];
			const dLat = (p.lat - a.lat) * rad;
			const dLon = (p.lon - a.lon) * rad;
			const h =
				Math.sin(dLat / 2) ** 2 +
				Math.cos(a.lat * rad) * Math.cos(p.lat * rad) * Math.sin(dLon / 2) ** 2;
			d += 2 * R * Math.asin(Math.sqrt(h));
		}
		out.push({ d, ele: p.ele });
	});
	return out;
}

const course = courseFromGpx();
const courseM = course[course.length - 1].d;

/** @param {number} d */
function eleAt(d) {
	let lo = 0;
	let hi = course.length - 1;
	while (hi - lo > 1) {
		const m = (lo + hi) >> 1;
		if (course[m].d <= d) lo = m;
		else hi = m;
	}
	const a = course[lo];
	const b = course[hi];
	const t = b.d > a.d ? Math.min(1, Math.max(0, (d - a.d) / (b.d - a.d))) : 0;
	return a.ele + (b.ele - a.ele) * t;
}

/** Grade over ±100 m. */
const gradeAt = (/** @type {number} */ d) => {
	const a = Math.max(0, d - 100);
	const b = Math.min(courseM, d + 100);
	return b > a ? (eleAt(b) - eleAt(a)) / (b - a) : 0;
};

/** @param {number} powerW @param {number} grade */
function speed(powerW, grade) {
	const mass = 74 + 9;
	const g = 9.80665;
	const theta = Math.atan(grade);
	const f = mass * g * (0.004 * Math.cos(theta) + Math.sin(theta));
	const k = 0.5 * 1.16 * 0.25;
	const pw = powerW * 0.98;
	let lo = 0.5;
	let hi = 65 / 3.6;
	if (hi * (f + k * hi * hi) <= pw) return hi;
	for (let i = 0; i < 50; i++) {
		const v = (lo + hi) / 2;
		if (v * (f + k * v * v) > pw) hi = v;
		else lo = v;
	}
	return Math.max(6 / 3.6, (lo + hi) / 2);
}

// ---------- legs ----------
/** @param {number} t0 @returns {Leg} */
function swimLeg(t0) {
	const durationS = 1995; // 1,900 m at 1:45/100 m
	const records = [];
	for (let s = 0; s <= durationS; s += 10) {
		records.push({ t: t0 + s * 1000, distance: (1900 * s) / durationS, heartRate: 145 });
	}
	return { sport: 'swimming', t0, durationS, distance: 1900, records, avgHeartRate: 145 };
}

/** @param {number} t0 @returns {Leg} */
function bikeLeg(t0) {
	const records = [];
	let d = 0;
	let s = 0;
	let work = 0;
	while (d < courseM) {
		const grade = gradeAt(d);
		const powerW = grade > 0.03 ? 268 : grade < -0.03 ? 110 : 212;
		const v = speed(powerW, grade);
		if (s % 5 === 0) {
			records.push({
				t: t0 + s * 1000,
				distance: d * 1.01,
				power: powerW,
				speed: v,
				heartRate: grade > 0.03 ? 152 : 140
			});
		}
		work += powerW;
		d += v;
		s++;
	}
	records.push({ t: t0 + s * 1000, distance: courseM * 1.01, power: 0, speed: 0, heartRate: 138 });
	return {
		sport: 'cycling',
		t0,
		durationS: s,
		distance: courseM * 1.01,
		records,
		avgHeartRate: 143,
		avgPower: Math.round(work / s)
	};
}

/** @param {number} t0 @returns {Leg} */
function runLeg(t0) {
	const runM = 21097.5;
	const paceAt = (/** @type {number} */ m) => {
		const km = m / 1000;
		if (km < 13) return 292;
		if (km < 20) return 292 + ((km - 13) / 7) * 28;
		return 315;
	};
	const records = [];
	let d = 0;
	let s = 0;
	while (d < runM) {
		if (s % 5 === 0)
			records.push({ t: t0 + s * 1000, distance: d, speed: 1000 / paceAt(d), heartRate: 158 });
		d += 1000 / paceAt(d);
		s++;
	}
	records.push({ t: t0 + s * 1000, distance: runM, speed: 0, heartRate: 160 });
	return { sport: 'running', t0, durationS: s, distance: runM, records, avgHeartRate: 158 };
}

/** @param {number} t0 @param {number} durationS @returns {Leg} */
function transition(t0, durationS) {
	return { sport: 'transition', t0, durationS, distance: 0, records: [], avgHeartRate: 130 };
}

// ---------- encoding ----------
/** @param {Encoder} enc @param {number} t */
function fileId(enc, t) {
	enc.onMesg(
		Profile.MesgNum.FILE_ID,
		mesg({
			type: 'activity',
			manufacturer: 'development',
			product: 1,
			serialNumber: 12345,
			timeCreated: new Date(t)
		})
	);
}

/** @param {Encoder} enc @param {Leg} leg @param {number} lapIndex */
function writeLeg(enc, leg, lapIndex) {
	const end = new Date(leg.t0 + leg.durationS * 1000);
	for (const r of leg.records) {
		/** @type {Record<string, unknown>} */
		const rec = { timestamp: new Date(r.t), distance: r.distance };
		if (r.heartRate !== undefined) rec.heartRate = r.heartRate;
		if (r.power !== undefined) rec.power = r.power;
		if (r.speed !== undefined) rec.enhancedSpeed = r.speed;
		enc.onMesg(Profile.MesgNum.RECORD, mesg(rec));
	}
	const common = {
		timestamp: end,
		startTime: new Date(leg.t0),
		totalElapsedTime: leg.durationS,
		totalTimerTime: leg.durationS,
		totalDistance: leg.distance,
		sport: leg.sport,
		avgHeartRate: leg.avgHeartRate,
		...(leg.avgPower ? { avgPower: leg.avgPower } : {})
	};
	enc.onMesg(
		Profile.MesgNum.LAP,
		mesg({ ...common, event: 'lap', eventType: 'stop', messageIndex: lapIndex })
	);
	enc.onMesg(
		Profile.MesgNum.SESSION,
		mesg({
			...common,
			event: 'session',
			eventType: 'stop',
			firstLapIndex: lapIndex,
			numLaps: 1
		})
	);
}

/** @param {string} name @param {Leg[]} legs */
function writeFile(name, legs) {
	const enc = new Encoder();
	fileId(enc, legs[0].t0);
	enc.onMesg(
		Profile.MesgNum.EVENT,
		mesg({
			timestamp: new Date(legs[0].t0),
			event: 'timer',
			eventType: 'start'
		})
	);
	legs.forEach((leg, i) => writeLeg(enc, leg, i));
	const last = legs[legs.length - 1];
	const end = last.t0 + last.durationS * 1000;
	enc.onMesg(
		Profile.MesgNum.EVENT,
		mesg({ timestamp: new Date(end), event: 'timer', eventType: 'stopAll' })
	);
	enc.onMesg(
		Profile.MesgNum.ACTIVITY,
		mesg({
			timestamp: new Date(end),
			totalTimerTime: (end - legs[0].t0) / 1000,
			numSessions: legs.length,
			type: 'manual',
			event: 'activity',
			eventType: 'stop'
		})
	);
	const bytes = enc.close();
	writeFileSync(new URL(name, OUT), bytes);
	return bytes.byteLength;
}

const swim = swimLeg(START);
const t1 = transition(swim.t0 + swim.durationS * 1000, 281);
const bike = bikeLeg(t1.t0 + t1.durationS * 1000);
const t2 = transition(bike.t0 + bike.durationS * 1000, 164);
const run = runLeg(t2.t0 + t2.durationS * 1000);

mkdirSync(OUT, { recursive: true });
const sizes = {
	'multisport-70.3.fit': writeFile('multisport-70.3.fit', [swim, t1, bike, t2, run]),
	'swim.fit': writeFile('swim.fit', [swim]),
	'bike.fit': writeFile('bike.fit', [bike]),
	'run.fit': writeFile('run.fit', [run])
};
console.log(
	JSON.stringify(
		{
			sizes,
			legs: { swim: swim.durationS, t1: 281, bike: bike.durationS, t2: 164, run: run.durationS },
			bikeAvgW: bike.avgPower
		},
		null,
		1
	)
);
