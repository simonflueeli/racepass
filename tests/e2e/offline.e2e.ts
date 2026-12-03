import fs from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { gotoApp, hydrated, saveFixtureRace, serviceWorkerControls, trackCsp } from './helpers';

test.use({ viewport: { width: 390, height: 844 } });

const NAME = 'Offline Test 70.3';

test('race day offline: plan, fuel and export open from the cache; sign-out clears it', async ({
	page,
	context
}) => {
	test.setTimeout(120_000);
	// Service worker, manifest, cached pages (with their cached nonce) and the offline export: no CSP violations.
	const csp = trackCsp(page);
	const raceId = await saveFixtureRace(page, { name: NAME, emailPrefix: 'offline' });
	expect((await page.request.post('/api/dev/grant', { data: { raceId } })).status()).toBe(200);
	await serviceWorkerControls(page);

	// Visit each race-day page once online (the service worker keeps a copy).
	const pages = ['', '/plan', '/fuel', '/export'].map((p) => `/races/${raceId}${p}`);
	for (const url of pages) {
		await gotoApp(page, url);
		await expect(page.getByTestId('offline-indicator')).toHaveCount(0);
	}

	// Only race pages are in the private cache: no login, account, API or cheer responses.
	const cached = await page.evaluate(async () => {
		const cache = await caches.open('pacecard-pages');
		return (await cache.keys()).map((r) => new URL(r.url).pathname);
	});
	for (const url of pages) expect(cached).toContain(url);
	for (const path of cached) expect(path).toMatch(/^\/races\//);

	await context.setOffline(true);

	await gotoApp(page, `/races/${raceId}`);
	await expect(page.getByText(NAME).first()).toBeVisible();
	await expect(page.getByTestId('offline-indicator')).toHaveText('Offline · showing saved plan');

	await gotoApp(page, `/races/${raceId}/plan`);
	const mobile = page.getByTestId('plan-mobile');
	await expect(mobile.getByTestId('finish-time')).toHaveText(/^\d:\d\d:\d\d$/);
	await expect(mobile.getByTestId('run-block')).toHaveCount(3);
	await expect(page.getByTestId('offline-indicator')).toBeVisible();

	// Reload works too, and client-side navigation uses the cached __data.json.
	await page.reload();
	await hydrated(page);
	await expect(mobile.getByTestId('finish-time')).toHaveText(/^\d:\d\d:\d\d$/);
	await page.getByRole('link', { name: 'Fuel plan' }).first().click();
	await expect(page).toHaveURL(/\/fuel$/);
	await expect(page.getByTestId('fuel-tile-carbs')).toContainText('80');

	await gotoApp(page, `/races/${raceId}/fuel`);
	await expect(page.getByTestId('fuel-tile-carbs')).toContainText('80');
	await expect(page.getByTestId('offline-indicator')).toBeVisible();

	await gotoApp(page, `/races/${raceId}/export`);
	await expect(page.getByRole('heading', { name: /Take it with you/i })).toBeVisible();
	await expect(page.getByTestId('offline-indicator')).toBeVisible();

	// The lock-screen PNG is built on the device: lazy chunks and fonts come from the cache.
	const [download] = await Promise.all([
		page.waitForEvent('download', { timeout: 30_000 }),
		page.getByTestId('export-lockscreen').click()
	]);
	const png = await fs.readFile(await download.path());
	expect(download.suggestedFilename()).toBe('pacecard-offline-test-70-3-lockscreen.png');
	expect(png.subarray(1, 4).toString()).toBe('PNG');
	expect(png.readUInt32BE(16)).toBe(1179);

	// A page never visited online shows the offline notice, not someone's data.
	await page.goto('/races/00000000-0000-0000-0000-000000000000/plan');
	await expect(page.getByTestId('offline-fallback')).toBeVisible();

	// Sign out (online): the saved pages are gone.
	await context.setOffline(false);
	await gotoApp(page, '/account');
	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect
		.poll(() =>
			page.evaluate(async () => {
				const cache = await caches.open('pacecard-pages');
				return (await cache.keys()).length;
			})
		)
		.toBe(0);

	await context.setOffline(true);
	await page.goto(`/races/${raceId}/plan`);
	await expect(page.getByTestId('offline-fallback')).toBeVisible();
	await expect(page.getByTestId('finish-time')).toHaveCount(0);
	await context.setOffline(false);
	csp.expectNone();
});
