import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { gotoApp, saveFixtureRace, trackCsp } from './helpers';

test.use({ viewport: { width: 390, height: 844 } });

/** Optional: also copy the downloads and a page screenshot here (manual evidence runs). */
const EVIDENCE = process.env.EXPORT_EVIDENCE_DIR;

async function grab(page: Page, testId: string) {
	const [download] = await Promise.all([
		page.waitForEvent('download', { timeout: 30_000 }),
		page.getByTestId(testId).click()
	]);
	const file = await download.path();
	const bytes = await fs.readFile(file);
	if (EVIDENCE) await download.saveAs(path.join(EVIDENCE, download.suggestedFilename()));
	return { name: download.suggestedFilename(), bytes };
}

test('export page: paywalled, then sticker sheet, lock screen and plan PDF download', async ({
	page
}) => {
	const csp = trackCsp(page);
	const raceId = await saveFixtureRace(page, {
		name: 'Export Test 70.3 Zürich',
		emailPrefix: 'export'
	});

	// No Race Pass yet: the export page sends the owner to the paywall for this race.
	await gotoApp(page, `/races/${raceId}/export`);
	await expect(page).toHaveURL(new RegExp(`/pass\\?race=${raceId}$`));

	expect((await page.request.post('/api/dev/grant', { data: { raceId } })).status()).toBe(200);

	await gotoApp(page, `/races/${raceId}`);
	await page.getByRole('link', { name: 'Export' }).click();
	await expect(page).toHaveURL(new RegExp(`/races/${raceId}/export$`));
	await expect(page.getByRole('heading', { name: /Take it with you/i })).toBeVisible();
	await expect(page.getByTestId('export-preview')).toContainText('SPIN');
	if (EVIDENCE) await page.screenshot({ path: path.join(EVIDENCE, 'export-page-390.png') });

	const stickers = await grab(page, 'export-stickers');
	expect(stickers.name).toBe('pacecard-export-test-70-3-zurich-stickers.pdf');
	expect(stickers.bytes.subarray(0, 5).toString()).toBe('%PDF-');
	expect(stickers.bytes.length).toBeGreaterThan(10_000);
	await expect(page.getByRole('status')).toContainText('Sticker sheet saved');

	const lock = await grab(page, 'export-lockscreen');
	expect(lock.name).toBe('pacecard-export-test-70-3-zurich-lockscreen.png');
	expect(lock.bytes.subarray(1, 4).toString()).toBe('PNG');
	expect(lock.bytes.readUInt32BE(16)).toBe(1179);
	expect(lock.bytes.readUInt32BE(20)).toBe(2556);
	expect(lock.bytes.length).toBeGreaterThan(30_000);

	const plan = await grab(page, 'export-plan');
	expect(plan.name).toBe('pacecard-export-test-70-3-zurich-plan.pdf');
	expect(plan.bytes.subarray(0, 5).toString()).toBe('%PDF-');
	expect(plan.bytes.length).toBeGreaterThan(10_000);

	// Desktop: the plan tabs link here too.
	await page.setViewportSize({ width: 1440, height: 1000 });
	await gotoApp(page, `/races/${raceId}/plan`);
	await page.getByRole('link', { name: 'Export PDF & sticker' }).click();
	await expect(page).toHaveURL(new RegExp(`/races/${raceId}/export$`));
	if (EVIDENCE) await page.screenshot({ path: path.join(EVIDENCE, 'export-page-1440.png') });

	// Generating the PDFs/PNG and the whole flow raised no Content-Security-Policy violation.
	csp.expectNone();
});
