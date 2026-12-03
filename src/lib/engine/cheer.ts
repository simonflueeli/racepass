import { config } from './config';
import { timeAt, type RunSim } from './run';
import type { CheerLabelKey, CheerNoteKey, CheerSpot, Course, EngineText } from './types';

type Params = Record<string, string | number>;

const LABEL_EN: Record<CheerLabelKey, (p: Params) => string> = {
	swimExit: () => 'Swim exit',
	bikeLoopEnd: (p) => `Bike, end of loop ${p.n}`,
	backInTransition: () => 'Back in transition',
	runLapEnd: (p) => `Run, end of lap ${p.n}`,
	runLap: (p) => `Run, lap ${p.n}`,
	runHalfway: () => 'Run, halfway',
	finishLine: () => 'Finish line'
};

const NOTE_EN: Record<CheerNoteKey, (p: Params) => string> = {
	swimExit: () => 'Where the swimmers run into transition',
	waveNextLoop: () => 'Best spot to wave as they start the next loop',
	offBikeOntoRun: () => 'Off the bike, onto the run',
	aboutKmIn: (p) => `About ${p.km} km in`,
	hardPart: () => 'The hard part, cheer loud',
	beThereBy: (p) => `Be there by ${p.time}`
};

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
	const add = (
		labelKey: EngineText<CheerLabelKey>,
		noteKey: EngineText<CheerNoteKey>,
		raceS: number
	) => {
		const s = Math.round(raceS);
		spots.push({
			label: LABEL_EN[labelKey.key](labelKey.params ?? {}),
			note: NOTE_EN[noteKey.key](noteKey.params ?? {}),
			labelKey,
			noteKey,
			raceS: s,
			clockTime: clockAdd(i.startTime, s)
		});
	};

	add({ key: 'swimExit' }, { key: 'swimExit' }, i.swimS);
	const bikeStart = i.swimS + i.t1S;
	const loopEnds: number[] = [];
	for (let l = 1; l < i.bikeCourse.loops; l++) {
		const secs = i.bikeCourse.sections.filter((s) => s.loop === l);
		if (secs.length) loopEnds.push(secs[secs.length - 1].endM);
	}
	loopEnds.forEach((m, k) =>
		add(
			{ key: 'bikeLoopEnd', params: { n: k + 1 } },
			{ key: 'waveNextLoop' },
			bikeStart + timeAt(i.bikeAtM, i.bikeAtS, m)
		)
	);
	const runStart = bikeStart + i.bikeS + i.t2S;
	add({ key: 'backInTransition' }, { key: 'offBikeOntoRun' }, bikeStart + i.bikeS);

	const runAt = (m: number) => runStart + timeAt(i.run.atM, i.run.atS, m);
	if (i.run.laps && i.run.laps > 1) {
		for (let l = 1; l < i.run.laps; l++) {
			const m = (i.runM * l) / i.run.laps;
			add(
				{ key: 'runLapEnd', params: { n: l } },
				{ key: 'aboutKmIn', params: { km: Math.round(m / 1000) } },
				runAt(m)
			);
		}
	} else if (i.assumedRunLaps && i.assumedRunLaps > 1 && !i.run.laps) {
		const n = i.assumedRunLaps;
		for (let l = 1; l <= n; l++) {
			const m = (i.runM * l) / (n + 1);
			add(
				{ key: 'runLap', params: { n: l } },
				l === n ? { key: 'hardPart' } : { key: 'aboutKmIn', params: { km: Math.round(m / 1000) } },
				runAt(m)
			);
		}
	} else {
		add({ key: 'runHalfway' }, { key: 'hardPart' }, runAt(i.runM / 2));
	}
	add(
		{ key: 'finishLine' },
		{
			key: 'beThereBy',
			params: { time: clockAdd(i.startTime, i.totalS - config.cheer.finishEarlyS) }
		},
		i.totalS
	);
	return spots;
}
