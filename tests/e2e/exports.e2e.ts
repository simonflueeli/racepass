import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

/** Optional: also copy the downloads and a page screenshot here (manual evidence runs). */
const EVIDENCE = process.env.EXPORT_EVIDENCE_DIR;

/** The mockup athlete with the 90 km two-loop fixture; ends on the saved race page. */
async function saveFixtureRace(page: Page) {
	await page.goto('/plan/new');
	await page.getByLabel('Race', { exact: true }).fill('Export Test 70.3 Zürich');
	await page.getByLabel('Date').fill('2099-06-14');
	await page
		.getByLabel('Bike course GPX file')
		.setInputFiles('tests/fixtures/bike-70.3-2loops.gpx');
	await expect(page.getByText('BIKE · 2 LOOPS')).toBeVisible();
	await page.getByRole('button', { name: 'Continue' }).click();
	await page.getByLabel('Swim pace').fill('1:50');
	await page.getByLabel('Bike FTP').fill('280');
	await page.getByLabel('Run threshold').fill('4:25');
	await page.getByLabel('Body weight').fill('74');
	await page.getByLabel('Sweat rate').fill('0.9');
	await page.getByRole('button', { name: 'Build my race plan' }).click();
	await expect(page.getByTestId('finish-time')).toHaveText(/^\d:\d\d:\d\d$/);
	await page.getByRole('button', { name: 'Save race' }).click();
	await expect(page).toHaveURL(/\/login\?next=/);
	// Let the login page hydrate first, or the typed email can be reset before the submit.
	await page.waitForLoadState('networkidle');
	const email = `export-${Date.now()}@example.com`;
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
	// The link is in the outbox once the check-email page shows.
	await expect(page).toHaveURL(/\/login\/check-email/);
	const res = await page.request.get(`/api/dev/outbox?to=${encodeURIComponent(email)}`);
	const { items } = (await res.json()) as { items: { url: string }[] };
	await page.goto(items[items.length - 1].url);
	await expect(page).toHaveURL(/\/races\/[0-9a-f-]{36}$/, { timeout: 20_000 });
	return page.url().split('/').pop()!;
}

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
	const raceId = await saveFixtureRace(page);

	// No Race Pass yet: the export page sends the owner to the paywall for this race.
	await page.goto(`/races/${raceId}/export`);
	await expect(page).toHaveURL(new RegExp(`/pass\\?race=${raceId}$`));

	expect((await page.request.post('/api/dev/grant', { data: { raceId } })).status()).toBe(200);

	await page.goto(`/races/${raceId}`);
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
	await page.goto(`/races/${raceId}/plan`);
	await page.getByRole('link', { name: 'Export PDF & sticker' }).click();
	await expect(page).toHaveURL(new RegExp(`/races/${raceId}/export$`));
	if (EVIDENCE) await page.screenshot({ path: path.join(EVIDENCE, 'export-page-1440.png') });
});
