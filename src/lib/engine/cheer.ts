import { config } from './config';
import { timeAt, type RunSim } from './run';
import type { CheerSpot, Course } from './types';

/** "HH:MM" start + seconds → "HH:MM" (wraps past midnight). */
export function clockAdd(startTime: string, s: number): string {
	const m = /^(\d{1,2}):(\d{2})/.exec(startTime.trim());
	const startMin = m ? Number(m[1]) * 60 + Number(m[2]) : 0;
	const total = (((startMin + Math.floor(s / 60)) % 1440) + 1440) % 1440;
	const hh = Math.floor(total / 60);
	const mm = total % 60;
	return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export interface CheerInput {
	startTime: string;
	swimS: number;
	t1S: number;
	bikeS: number;
	t2S: number;
	totalS: number;
	bikeCourse: Course;
	bikeAtM: ArrayLike<number>;
	bikeAtS: ArrayLike<number>;
	run: RunSim;
	runM: number;
	/** Laps assumed when there is no run course (null: one halfway spot). */
	assumedRunLaps: number | null;
}

export function buildCheer(i: CheerInput): CheerSpot[] {
	const spots: CheerSpot[] = [];
	const add = (label: string, note: string, raceS: number) => {
		const s = Math.round(raceS);
		spots.push({ label, note, raceS: s, clockTime: clockAdd(i.startTime, s) });
	};

	add('Swim exit', 'Where the swimmers run into transition', i.swimS);
	const bikeStart = i.swimS + i.t1S;
	const loopEnds: number[] = [];
	for (let l = 1; l < i.bikeCourse.loops; l++) {
		const secs = i.bikeCourse.sections.filter((s) => s.loop === l);
		if (secs.length) loopEnds.push(secs[secs.length - 1].endM);
	}
	loopEnds.forEach((m, k) =>
		add(
			`Bike, end of loop ${k + 1}`,
			'Best spot to wave as they start the next loop',
			bikeStart + timeAt(i.bikeAtM, i.bikeAtS, m)
		)
	);
	const runStart = bikeStart + i.bikeS + i.t2S;
	add('Back in transition', 'Off the bike, onto the run', bikeStart + i.bikeS);

	const runAt = (m: number) => runStart + timeAt(i.run.atM, i.run.atS, m);
	if (i.run.laps && i.run.laps > 1) {
		for (let l = 1; l < i.run.laps; l++) {
			const m = (i.runM * l) / i.run.laps;
			add(`Run, end of lap ${l}`, `About ${Math.round(m / 1000)} km in`, runAt(m));
		}
	} else if (i.assumedRunLaps && i.assumedRunLaps > 1 && !i.run.laps) {
		const n = i.assumedRunLaps;
		for (let l = 1; l <= n; l++) {
			const m = (i.runM * l) / (n + 1);
			add(
				`Run, lap ${l}`,
				l === n ? 'The hard part, cheer loud' : `About ${Math.round(m / 1000)} km in`,
				runAt(m)
			);
		}
	} else {
		add('Run, halfway', 'The hard part, cheer loud', runAt(i.runM / 2));
	}
	add(
		'Finish line',
		`Be there by ${clockAdd(i.startTime, i.totalS - config.cheer.finishEarlyS)}`,
		i.totalS
	);
	return spots;
}
