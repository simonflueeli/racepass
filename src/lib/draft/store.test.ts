import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearDraft, loadDraft, loadProfile, patchDraft, saveProfile } from './store';
import { emptyRace, type AthleteProfile } from './types';

const profile: AthleteProfile = {
	ftpMode: 'ftp',
	twentyMinW: null,
	inputs: {
		swimPaceSPer100m: 110,
		ftpW: 280,
		position: 'tt',
		runThresholdSPerKm: 265,
		weightKg: 74,
		sweatLPerH: 0.9,
		salty: false
	}
};

beforeEach(async () => {
	await clearDraft();
});

describe('draft store', () => {
	it('returns null when there is no draft', async () => {
		expect(await loadDraft()).toBeNull();
	});

	it('creates a draft from a patch and merges later patches', async () => {
		await patchDraft({ race: { ...emptyRace(), name: 'Test Race', date: '2027-06-14' } });
		await patchDraft({ bikeGpx: { fileName: 'a.gpx', text: '<gpx/>' } });
		const d = await loadDraft();
		expect(d?.race.name).toBe('Test Race');
		expect(d?.race.distanceType).toBe('70.3');
		expect(d?.bikeGpx?.fileName).toBe('a.gpx');
		expect(d?.athlete).toBeNull();
	});

	it('stores aid station edits', async () => {
		await patchDraft({ aidStations: [{ atM: 1200, label: 'Aid station', source: 'user' }] });
		expect((await loadDraft())?.aidStations).toEqual([
			{ atM: 1200, label: 'Aid station', source: 'user' }
		]);
	});

	it('clears the draft', async () => {
		await patchDraft({ bikeGpx: { fileName: 'a.gpx', text: 'x' } });
		await clearDraft();
		expect(await loadDraft()).toBeNull();
	});

	it('keeps the profile when the draft is cleared', async () => {
		expect(await loadProfile()).toBeNull();
		await saveProfile(profile);
		await clearDraft();
		expect(await loadProfile()).toEqual(profile);
	});
});
