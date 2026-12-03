import { expect, test } from '@playwright/test';
import { gotoApp, hydrated, saveFixtureRace } from './helpers';

test('loop override in step 1: auto stays default, the chosen count carries into the saved plan', async ({
	page
}) => {
	await gotoApp(page, '/plan/new', { ready: true });
	await page
		.getByLabel('Bike course GPX file')
		.setInputFiles('tests/fixtures/bike-70.3-2loops.gpx');
	await expect(page.getByText('BIKE · 2 LOOPS')).toBeVisible();
	const control = page.getByTestId('loops-control');
	await expect(control).toContainText('Loops: auto (2)');

	await control.getByRole('button', { name: 'change' }).click();
	await control.getByRole('button', { name: '3 loops' }).click();
	await expect(page.getByText('BIKE · 3 LOOPS')).toBeVisible();
	await expect(control).toContainText('Loops: 3');

	// Survives a reload (persisted in the draft); auto can be restored.
	await page.waitForTimeout(500);
	await page.reload();
	await hydrated(page, { ready: true });
	await expect(page.getByText('BIKE · 3 LOOPS')).toBeVisible();
	await control.getByRole('button', { name: 'change' }).click();
	await expect(control.getByRole('button', { name: 'Auto (2)' })).toBeVisible();
	await control.getByRole('button', { name: 'Auto (2)' }).click();
	await expect(page.getByText('BIKE · 2 LOOPS')).toBeVisible();
	await expect(control).toContainText('Loops: auto (2)');
});

test('a saved race keeps the chosen loop count in the plan section list', async ({ page }) => {
	await saveFixtureRace(page, { name: 'Loops Test', emailPrefix: 'loops', loops: 3 });
	const raceId = page.url().split('/').pop()!;
	expect((await page.request.post('/api/dev/grant', { data: { raceId } })).status()).toBe(200);
	await page.setViewportSize({ width: 1440, height: 1000 });
	await gotoApp(page, `/races/${raceId}/plan`);
	await expect(page.getByTestId('plan-desktop')).toBeVisible();
	for (const loop of ['Loop 1', 'Loop 2', 'Loop 3']) {
		await expect(page.getByRole('button', { name: loop })).toBeVisible();
	}
	await expect(page.getByRole('button', { name: 'Loop 4' })).toHaveCount(0);
	await expect(page.getByTestId('bike-card').first()).toBeAttached();
});
