import { expect, test } from '@playwright/test';
import { gotoApp, hydrated, saveFixtureRace, signIn, uniqueEmail } from './helpers';

test.use({ viewport: { width: 390, height: 844 } });

test('edit bike aid stations on a saved race: fuel plan follows, validation and ownership', async ({
	page,
	browser
}) => {
	const raceId = await saveFixtureRace(page, { name: 'Aid Edit 70.3', emailPrefix: 'aidedit' });
	expect((await page.request.post('/api/dev/grant', { data: { raceId } })).status()).toBe(200);
	await gotoApp(page, `/races/${raceId}`);

	const editor = page.getByTestId('aid-editor-bike');
	await expect(editor).toBeVisible();
	// The fixture's single waypoint is projected onto both loops.
	await expect(editor.getByLabel(/^Bike aid station \d+ km$/)).toHaveCount(2);

	// Replace both with one station at km 33.3, renamed.
	await editor.getByRole('button', { name: 'Delete bike aid station 2' }).click();
	await editor.getByLabel('Bike aid station 1 km').fill('33.3');
	await editor.getByLabel('Bike aid station 1 name').fill('My test aid');

	// Validation: beyond the course is refused, nothing is saved.
	await editor.getByRole('button', { name: 'Add bike aid station' }).click();
	await editor.getByLabel('Bike aid station 2 km').fill('500');
	await editor.getByRole('button', { name: 'Save bike aid stations' }).click();
	await expect(editor.getByRole('alert')).toContainText('between 0 and');
	await editor.getByLabel('Bike aid station 2 km').fill('33.3');
	await editor.getByRole('button', { name: 'Save bike aid stations' }).click();
	await expect(editor.getByRole('alert')).toContainText('Two aid stations');
	await editor.getByLabel('Bike aid station 2 km').fill('60');
	await editor.getByLabel('Bike aid station 2 name').fill('Second');
	await editor.getByRole('button', { name: 'Save bike aid stations' }).click();
	await expect(editor.getByRole('status')).toContainText('Saved');

	// Persisted, and sorted.
	await page.reload();
	await hydrated(page);
	await expect(page.getByTestId('aid-editor-bike').getByLabel('Bike aid station 1 km')).toHaveValue(
		'33.3'
	);
	await expect(
		page.getByTestId('aid-editor-bike').getByLabel('Bike aid station 2 name')
	).toHaveValue('Second');
	await expect(page.getByText('2 aid stations')).toBeVisible();

	// The recomputed full plan uses the new stations.
	const api = await page.request.get(`/api/races/${raceId}/plan`);
	const plan = (await api.json()) as {
		course: { aidStations: { atM: number; label: string }[] };
		plan: { fuel: { items: { leg: string; aidStation: boolean; atM: number }[] } };
	};
	expect(plan.course.aidStations.map((a) => [a.atM, a.label])).toEqual([
		[33_300, 'My test aid'],
		[60_000, 'Second']
	]);
	await gotoApp(page, `/races/${raceId}/fuel`);
	const aidRows = page.locator('[data-testid="fuel-row"][data-aid="true"][data-leg="bike"]');
	await expect(aidRows.first()).toBeVisible();
	await expect(aidRows.filter({ hasText: /My test aid.*km 33/ })).toHaveCount(1);
	await expect(aidRows.filter({ hasText: /Second.*km 60/ })).toHaveCount(1);

	// API validation and ownership.
	const bad = await page.request.patch(`/api/races/${raceId}`, {
		data: { aidStations: [{ atM: 999_999, label: 'x', source: 'user' }] }
	});
	expect(bad.status()).toBe(400);
	const ctx = await browser.newContext();
	const other = await ctx.newPage();
	await signIn(other, uniqueEmail('aidedit-other'));
	const res = await other.request.patch(`/api/races/${raceId}`, { data: { aidStations: [] } });
	expect(res.status()).toBe(404);
	await ctx.close();
});
