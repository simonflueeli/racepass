import { describe, expect, it } from 'vitest';
import { createRaceSchema, patchRaceSchema } from './race-schema';

const valid = () => ({
	race: {
		name: ' Test ',
		distanceType: '70.3',
		customSwimM: null,
		customBikeKm: null,
		customRunKm: null,
		date: '2027-06-14',
		startTime: '08:00'
	},
	bikeGpx: { fileName: 'a.gpx', text: '<gpx/>' },
	athlete: {
		goal: { type: 'finish_strong' },
		inputs: {
			swimPaceSPer100m: 110,
			ftpW: 280,
			position: 'tt',
			runThresholdSPerKm: 265,
			weightKg: 74,
			sweatLPerH: 0.9,
			salty: false
		}
	}
});

describe('createRaceSchema', () => {
	it('accepts a draft and applies defaults and trimming', () => {
		const r = createRaceSchema.parse(valid());
		expect(r.race.name).toBe('Test');
		expect(r.runGpx).toBeNull();
		expect(r.aidStations).toBeNull();
	});

	it('accepts an empty date and a null FTP', () => {
		const v = valid();
		v.race.date = '';
		v.athlete.inputs.ftpW = null as unknown as number;
		expect(createRaceSchema.safeParse(v).success).toBe(true);
	});

	it.each([
		['bad distance type', (v: ReturnType<typeof valid>) => (v.race.distanceType = 'marathon')],
		['bad date', (v: ReturnType<typeof valid>) => (v.race.date = '14/06/2027')],
		['bad start time', (v: ReturnType<typeof valid>) => (v.race.startTime = '25:00')],
		['empty gpx', (v: ReturnType<typeof valid>) => (v.bikeGpx.text = '')],
		[
			'gpx over 10 MB',
			(v: ReturnType<typeof valid>) => (v.bikeGpx.text = 'x'.repeat(10 * 1024 * 1024 + 1))
		],
		['absurd weight', (v: ReturnType<typeof valid>) => (v.athlete.inputs.weightKg = 5000)],
		['custom without distances', (v: ReturnType<typeof valid>) => (v.race.distanceType = 'custom')]
	])('rejects %s', (_n, mutate) => {
		const v = valid();
		mutate(v);
		expect(createRaceSchema.safeParse(v).success).toBe(false);
	});

	it('rejects too many aid stations', () => {
		const v = {
			...valid(),
			aidStations: Array.from({ length: 101 }, () => ({ atM: 1, label: 'x', source: 'user' }))
		};
		expect(createRaceSchema.safeParse(v).success).toBe(false);
	});
});

describe('patchRaceSchema', () => {
	it('needs at least one known field', () => {
		expect(patchRaceSchema.safeParse({}).success).toBe(false);
		expect(patchRaceSchema.safeParse({ userId: 'x' }).success).toBe(false);
		expect(patchRaceSchema.safeParse({ name: 'New' }).success).toBe(true);
		expect(patchRaceSchema.safeParse({ startTime: '07:30', date: '' }).success).toBe(true);
	});

	it('accepts run aid stations and enforces the station limits', () => {
		const st = { atM: 1000, label: 'Aid', source: 'user' };
		expect(patchRaceSchema.safeParse({ runAidStations: [st] }).success).toBe(true);
		expect(patchRaceSchema.safeParse({ runAidStations: [{ ...st, label: '' }] }).success).toBe(
			false
		);
		expect(
			patchRaceSchema.safeParse({ aidStations: Array.from({ length: 101 }, () => st) }).success
		).toBe(false);
	});
});

describe('bikeLoops', () => {
	it('defaults to null (auto) and accepts 1-6 only', () => {
		expect(createRaceSchema.parse(valid()).bikeLoops).toBeNull();
		for (const n of [1, 6]) {
			expect(createRaceSchema.parse({ ...valid(), bikeLoops: n }).bikeLoops).toBe(n);
		}
		for (const n of [0, 7, 2.5]) {
			expect(createRaceSchema.safeParse({ ...valid(), bikeLoops: n }).success).toBe(false);
		}
	});
});
