import { config, type DistanceCategory } from './config';
import { carbsFactorOf, fluidFactorOf } from './factors';
import { distanceAt, timeAt, type RunSim } from './run';
import type {
	AidStation,
	AthleteInputs,
	EngineText,
	FuelItem,
	FuelNoteKey,
	FuelWhatKey,
	Section
} from './types';

type What = EngineText<FuelWhatKey>;
type Note = EngineText<FuelNoteKey>;
type Params = Record<string, string | number>;

/** English text of the fuel keys (kept in the outputs next to the keys). */
const WHAT_EN: Record<FuelWhatKey, (p: Params) => string> = {
	breakfast: () => 'Breakfast',
	gelWithWater: (p) => `Gel + ${p.ml} ml water`,
	bottleCarbMixSip: () => 'Bottle: carb mix, sip throughout',
	waterSip: () => 'Water, sip throughout',
	waterOnly: () => 'Water only',
	swapBottle: (p) => `${p.aid}: swap bottle`,
	bottleN: (p) => `Bottle ${p.n}: carb mix`,
	caffeineGel: () => 'Caffeine gel',
	barTwoHalves: () => 'Bar, in two halves',
	gel: () => 'Gel',
	gelThenFluids: () => 'Gel, then only fluids',
	grabWater: (p) => `${p.aid}: grab water`,
	waterEveryAid: () => 'Water at every aid station',
	colaToFinish: () => 'Cola from here to the finish'
};

const WHERE_EN: Record<string, string> = {
	onDescent: 'on the descent',
	onFlat: 'on a flat bit',
	stayAero: 'stay aero'
};

const NOTE_EN: Record<FuelNoteKey, (p: Params) => string> = {
	breakfastFood: () => 'Rice, toast, honey; familiar food only',
	inStartPen: () => 'In the start pen',
	sipsBeforeT2: () => 'small sips, finish before T2',
	letHrSettle: () => 'let your heart rate settle',
	freshMixGrabWater: () => 'fresh carb mix, grab water',
	firstBottle: () => 'carb mix + electrolytes, drink steadily',
	nextBottle: () => 'next bottle from the frame or an aid station',
	caffeineMg: (p) => `${p.mg} mg caffeine`,
	chewWell: (p) => `${WHERE_EN[p.where]}, chew well`,
	onDescent: () => WHERE_EN.onDescent,
	onFlat: () => WHERE_EN.onFlat,
	stayAero: () => WHERE_EN.stayAero,
	onlyIfBottleLow: () => 'only if your bottle is low',
	fewSips: () => '2–3 sips, no more',
	withWaterNextAid: () => 'with water at the next aid station',
	sipsPerAid: () => 'a few sips per aid station'
};

const whatEn = (w: What) => WHAT_EN[w.key](w.params ?? {});
/** Bike notes start with the km: "km 23 · let your heart rate settle". */
const noteEn = (n: Note) =>
	(n.params?.km !== undefined ? `km ${n.params.km} · ` : '') + NOTE_EN[n.key](n.params ?? {});

const F = config.fuel;
const P = F.products;

export interface FuelInput {
	cat: DistanceCategory;
	athlete: AthleteInputs;
	/** °C. Hottest leg temperature (bike or run); raises the fluid rate in heat. */
	tempC: number;
	/** Flat intensity actually used and the category default (fraction of FTP). */
	factor: number;
	baseFactor: number;
	bikeStartS: number;
	bikeS: number;
	/** Bike time table: distance (m) → time from bike start (s). */
	bikeAtM: ArrayLike<number>;
	bikeAtS: ArrayLike<number>;
	bikeSections: Section[];
	bikeAid: AidStation[];
	runStartS: number;
	run: RunSim;
	runM: number;
	runAid: AidStation[];
}

export interface FuelPlan {
	carbsGPerH: number;
	fluidMlPerH: number;
	sodiumMgPerH: number;
	items: FuelItem[];
}

const round5 = (v: number) => Math.round(v / 5) * 5;
const km = (m: number) => Math.round(m / 1000);

/**
 * Fluid per hour: 80% of the sweat loss (× the calibrated `fluidFactor`), which grows in heat above
 * `sweatHeatThresholdC`; never more than the entered sweat rate (F8) nor the 800 ml/h cap.
 */
export function fluidRateMlPerH(
	sweatLPerH: number,
	tempC: number = F.sweatHeatThresholdC,
	fluidFactor = 1
): number {
	const heat = 1 + Math.max(0, tempC - F.sweatHeatThresholdC) * F.sweatHeatPerDegC;
	const sweatMl = sweatLPerH * 1000;
	const replace = F.fluidReplaceFraction * fluidFactorOf({ fluidFactor });
	const ml = Math.min(sweatMl * heat * replace, sweatMl, F.maxFluidMlPerH);
	return Math.max(0, Math.round(ml / F.fluidRoundMl) * F.fluidRoundMl);
}

interface Slot {
	t: number;
	kind: 'bottle' | 'item';
	aid: string | null;
}

export function buildFuel(i: FuelInput): FuelPlan {
	const hasPower = i.athlete.ftpW !== null && i.athlete.ftpW > 0;
	const ifAdj = hasPower ? ((i.factor - i.baseFactor) / 0.1) * F.carbsPerIfStepG : 0;
	const carbsGPerH = Math.max(
		0,
		round5((F.bikeCarbsGPerH[i.cat] + ifAdj) * carbsFactorOf(i.athlete))
	);
	const fluidMlPerH = fluidRateMlPerH(i.athlete.sweatLPerH, i.tempC, fluidFactorOf(i.athlete));
	const sodiumMgPerH = i.athlete.salty ? F.sodiumSaltyMgPerH : F.sodiumMgPerH;
	const fluidFor = (s: number) =>
		Math.round((fluidMlPerH * Math.max(0, s)) / 3600 / F.fluidRoundMl) * F.fluidRoundMl;

	const items: FuelItem[] = [];
	const bf = F.breakfast[i.cat];
	items.push(
		item(
			bf.atS,
			'pre',
			null,
			{ key: 'breakfast' },
			{ key: 'breakfastFood' },
			bf.carbsG,
			0,
			0,
			false
		)
	);
	if (i.cat !== 'sprint') {
		items.push(
			item(
				F.preGelAtS,
				'pre',
				null,
				{ key: 'gelWithWater', params: { ml: F.preGelWaterMl } },
				{ key: 'inStartPen' },
				P.gel.carbsG,
				0,
				F.preGelWaterMl,
				false
			)
		);
	}

	// ---- Bike ----
	const bikeT = (m: number) => timeAt(i.bikeAtM, i.bikeAtS, m);
	const bikeD = (s: number) => distanceAt(i.bikeAtM, i.bikeAtS, s);
	const sectionAt = (m: number) =>
		i.bikeSections.find((s) => m >= s.startM && m < s.endM) ??
		i.bikeSections[i.bikeSections.length - 1];
	const bikeItem = (
		t: number,
		what: What,
		note: Note,
		carbs: number,
		caf: number,
		fluid: number,
		aid: boolean
	) => {
		const m = bikeD(t);
		const withKm: Note = { key: note.key, params: { ...note.params, km: km(m) } };
		items.push(item(i.bikeStartS + t, 'bike', m, what, withKm, carbs, caf, fluid, aid));
	};
	const targetCarbs = (carbsGPerH * i.bikeS) / 3600;

	if (i.bikeS < 75 * 60) {
		// Short bike: one bottle sipped throughout covers it.
		const t = Math.min(F.waterOnlyS, i.bikeS / 3);
		const carbs = round5(targetCarbs);
		bikeItem(
			t,
			{ key: carbs > 0 ? 'bottleCarbMixSip' : 'waterSip' },
			{ key: 'sipsBeforeT2' },
			carbs,
			0,
			fluidFor(i.bikeS - t),
			false
		);
	} else {
		bikeItem(
			F.waterOnlyS,
			{ key: 'waterOnly' },
			{ key: 'letHrSettle' },
			0,
			0,
			fluidFor(F.firstBottleS),
			false
		);
		const lastT = i.bikeS - F.bikeEndQuietS;
		const slots: Slot[] = [];
		for (let t = F.firstBottleS; t <= lastT; t += F.bikeIntervalS) {
			slots.push({ t, kind: slots.length === 0 ? 'bottle' : 'item', aid: null });
		}
		// Bottle swaps at aid stations.
		for (const a of i.bikeAid) {
			const at = bikeT(a.atM);
			if (at < F.firstBottleS + F.bikeIntervalS / 2 || i.bikeS - at < F.bottleSwapMinLeftS)
				continue;
			let best = -1;
			for (let k = 1; k < slots.length; k++) {
				if (slots[k].kind === 'bottle') continue;
				if (Math.abs(slots[k].t - at) > F.maxShiftS) continue;
				if (best < 0 || Math.abs(slots[k].t - at) < Math.abs(slots[best].t - at)) best = k;
			}
			if (best >= 0) slots[best] = { t: at, kind: 'bottle', aid: a.label };
		}
		// Long gaps without a bottle (no aid station known): plan the next bottle when one runs dry.
		const bottleS = fluidMlPerH > 0 ? (P.bottle.fluidMl / fluidMlPerH) * 3600 : Infinity;
		let lastBottle = slots[0]?.t ?? 0;
		for (let k = 1; k < slots.length; k++) {
			if (slots[k].kind === 'bottle') {
				lastBottle = slots[k].t;
				continue;
			}
			const next = slots.find((s, j) => j > k && s.kind === 'bottle');
			const span = (next ? next.t : i.bikeS) - lastBottle;
			if (slots[k].t - lastBottle >= bottleS && span > F.bottleGapFactor * bottleS) {
				slots[k] = { t: slots[k].t, kind: 'bottle', aid: null };
				lastBottle = slots[k].t;
			}
		}
		// Never eat on a climb: move to just past its top.
		for (const s of slots) {
			if (s.aid) continue;
			const sec = sectionAt(bikeD(s.t));
			if (sec.kind === 'climb') {
				const nt = bikeT(Math.min(sec.endM + F.afterClimbM, i.bikeAtM[i.bikeAtM.length - 1]));
				s.t = Math.min(nt, lastT);
				if (sectionAt(bikeD(s.t)).kind === 'climb') s.t = bikeT(sec.endM);
			}
		}
		slots.sort((x, y) => x.t - y.t);
		// Drop items crowding a bottle swap (within 10 min).
		const kept = slots.filter(
			(s) =>
				s.kind === 'bottle' ||
				!slots.some((o) => o.kind === 'bottle' && Math.abs(o.t - s.t) < 10 * 60)
		);

		let remaining = targetCarbs - kept.filter((s) => s.kind === 'bottle').length * P.bottle.carbsG;
		let itemsLeft = kept.filter((s) => s.kind === 'item').length;
		let lastCaffeine = -Infinity;
		const bottles = kept.filter((s) => s.kind === 'bottle');
		let lastItemIdx = -1;
		kept.forEach((s) => {
			if (s.kind === 'bottle') {
				const next = bottles.find((b) => b.t > s.t);
				const fluid = Math.min(P.bottle.fluidMl, fluidFor((next ? next.t : i.bikeS) - s.t));
				const n = bottles.indexOf(s) + 1;
				if (s.aid)
					bikeItem(
						s.t,
						{ key: 'swapBottle', params: { aid: s.aid } },
						{ key: 'freshMixGrabWater' },
						P.bottle.carbsG,
						0,
						fluid,
						true
					);
				else
					bikeItem(
						s.t,
						{ key: 'bottleN', params: { n } },
						{ key: n === 1 ? 'firstBottle' : 'nextBottle' },
						P.bottle.carbsG,
						0,
						fluid,
						false
					);
				return;
			}
			const need = remaining / Math.max(1, itemsLeft);
			itemsLeft--;
			if (need < F.minSlotNeedG) return;
			const sec = sectionAt(bikeD(s.t));
			const where: FuelNoteKey =
				sec.kind === 'descent' ? 'onDescent' : sec.kind === 'rolling' ? 'onFlat' : 'stayAero';
			if (s.t >= F.caffeineAfterFraction * i.bikeS && s.t - lastCaffeine >= F.caffeineGapS) {
				bikeItem(
					s.t,
					{ key: 'caffeineGel' },
					{ key: 'caffeineMg', params: { mg: P.caffeineGel.caffeineMg } },
					P.caffeineGel.carbsG,
					P.caffeineGel.caffeineMg,
					0,
					false
				);
				lastCaffeine = s.t;
				remaining -= P.caffeineGel.carbsG;
			} else if (need >= F.barNeedG && s.t <= F.solidsBeforeFraction * i.bikeS) {
				bikeItem(
					s.t,
					{ key: 'barTwoHalves' },
					{ key: 'chewWell', params: { where } },
					P.bar.carbsG,
					0,
					0,
					false
				);
				remaining -= P.bar.carbsG;
			} else {
				bikeItem(s.t, { key: 'gel' }, { key: where }, P.gel.carbsG, 0, 0, false);
				remaining -= P.gel.carbsG;
			}
			lastItemIdx = items.length - 1;
		});
		if (lastItemIdx >= 0 && items[lastItemIdx].whatKey?.key === 'gel') {
			items[lastItemIdx].whatKey = { key: 'gelThenFluids' };
			items[lastItemIdx].what = whatEn({ key: 'gelThenFluids' });
		}
		// Mention any aid station not used for a swap.
		for (const a of i.bikeAid) {
			const at = bikeT(a.atM);
			if (at > lastT || at < F.firstBottleS) continue;
			if (items.some((it) => it.leg === 'bike' && Math.abs(it.atS - i.bikeStartS - at) < 8 * 60))
				continue;
			bikeItem(
				at,
				{ key: 'grabWater', params: { aid: a.label } },
				{ key: 'onlyIfBottleLow' },
				0,
				0,
				0,
				true
			);
		}
	}

	// ---- Run ----
	const runS = i.run.runS;
	const runT = (m: number) => timeAt(i.run.atM, i.run.atS, m);
	const runD = (s: number) => distanceAt(i.run.atM, i.run.atS, s);
	const runItem = (
		m: number,
		what: What,
		note: Note,
		carbs: number,
		caf: number,
		fluid: number,
		aid: boolean
	) => {
		items.push(item(i.runStartS + runT(m), 'run', m, what, note, carbs, caf, fluid, aid));
	};
	const firstWaterM = i.runAid.length ? i.runAid[0].atM : Math.min(F.runFirstWaterM, i.runM / 2);
	runItem(
		firstWaterM,
		{ key: 'waterEveryAid' },
		{ key: 'fewSips' },
		0,
		0,
		fluidFor(runS),
		i.runAid.length > 0
	);
	if (runS >= F.runGelMinRunS) {
		const colaM = Math.round((F.runColaFromFraction * i.runM) / 1000) * 1000;
		let caffeineUsed = false;
		for (let t = F.runGelIntervalS; t < runT(colaM) - 10 * 60; t += F.runGelIntervalS) {
			const m = Math.max(1000, Math.round(runD(t) / 1000) * 1000);
			if (!caffeineUsed && t >= F.runCaffeineAfterFraction * runS) {
				runItem(
					m,
					{ key: 'caffeineGel' },
					{ key: 'caffeineMg', params: { mg: P.caffeineGel.caffeineMg } },
					P.caffeineGel.carbsG,
					P.caffeineGel.caffeineMg,
					0,
					false
				);
				caffeineUsed = true;
			} else runItem(m, { key: 'gel' }, { key: 'withWaterNextAid' }, P.gel.carbsG, 0, 0, false);
		}
		runItem(
			colaM,
			{ key: 'colaToFinish' },
			{ key: 'sipsPerAid' },
			P.cola.carbsG,
			P.cola.caffeineMg,
			0,
			false
		);
	}

	items.sort((a, b) => a.atS - b.atS);
	return { carbsGPerH, fluidMlPerH, sodiumMgPerH, items };
}

function item(
	atS: number,
	leg: FuelItem['leg'],
	atM: number | null,
	what: What,
	note: Note,
	carbsG: number,
	caffeineMg: number,
	fluidMl: number,
	aidStation: boolean
): FuelItem {
	return {
		atS: Math.round(atS),
		leg,
		atM: atM === null ? null : Math.round(atM),
		what: whatEn(what),
		note: noteEn(note),
		whatKey: what,
		noteKey: note,
		carbsG,
		caffeineMg,
		fluidMl,
		aidStation
	};
}
