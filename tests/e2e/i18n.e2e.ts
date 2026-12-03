import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { gotoApp, hydrated, saveFixtureRace, trackCsp, uniqueEmail } from './helpers';

/** Optional: copy screenshots and the German sticker PDF here (manual evidence runs). */
const EVIDENCE = process.env.I18N_EVIDENCE_DIR;

test('German landing at /de, hreflang, and the language switch', async ({ page }) => {
	const csp = trackCsp(page);
	const res = await gotoApp(page, '/de');
	expect(res?.status()).toBe(200);
	await expect(page.locator('html')).toHaveAttribute('lang', 'de');
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Dein Rennen,');
	await expect(page.getByText('GPX hochladen, kostenlos').first()).toBeVisible();
	await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveAttribute('href', /\/$/);
	await expect(page.locator('link[rel="alternate"][hreflang="de"]')).toHaveAttribute(
		'href',
		/\/de$/
	);
	if (EVIDENCE) {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.screenshot({ path: path.join(EVIDENCE, 'landing-de-390.png'), fullPage: true });
		await page.setViewportSize({ width: 1440, height: 1000 });
		await page.screenshot({ path: path.join(EVIDENCE, 'landing-de-1440.png') });
	}

	// German legal pages, marked as drafts.
	await page.locator('footer').getByRole('link', { name: 'Datenschutz' }).click();
	await expect(page).toHaveURL(/\/de\/privacy$/);
	await hydrated(page);
	await expect(page.getByTestId('legal-draft-note')).toContainText('Entwurf');

	// Switch to English: the same page without the prefix, and the choice is remembered.
	await page.getByTestId('language-switch').first().getByRole('link', { name: 'English' }).click();
	await expect(page).toHaveURL(/:\d+\/privacy$/);
	await hydrated(page);
	await expect(page.locator('html')).toHaveAttribute('lang', 'en');
	expect((await page.context().cookies()).find((c) => c.name === 'pc_locale')?.value).toBe('en');

	// Back to German from the English landing; app pages (no prefix) follow the cookie.
	await gotoApp(page, '/');
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Your race,');
	await page.getByTestId('language-switch').first().getByRole('link', { name: 'Deutsch' }).click();
	await expect(page).toHaveURL(/\/de$/);
	await hydrated(page);
	await gotoApp(page, '/login');
	await expect(page.getByRole('button', { name: 'Anmeldelink per E-Mail senden' })).toBeVisible();
	csp.expectNone();
});

test('Accept-Language picks German for app pages; the sitemap lists both locales', async ({
	browser,
	request
}) => {
	// A Swiss-German browser (Playwright sends Accept-Language from the context locale).
	const ctx = await browser.newContext({
		locale: 'de-CH',
		extraHTTPHeaders: { 'x-dev-country': 'DE' }
	});
	const page = await ctx.newPage();
	await gotoApp(page, '/login');
	await expect(page.locator('html')).toHaveAttribute('lang', 'de');
	// The marketing landing stays English at "/" whatever the browser says.
	await gotoApp(page, '/');
	await expect(page.locator('html')).toHaveAttribute('lang', 'en');
	await ctx.close();

	const xml = await (await request.get('/sitemap.xml')).text();
	expect(xml).toContain('/de/privacy</loc>');
	expect(xml).toContain('hreflang="x-default"');
});

test('German magic-link email for a visitor who chose German', async ({ page, context }) => {
	await context.addCookies([
		{ name: 'pc_locale', value: 'de', url: test.info().project.use.baseURL ?? 'http://localhost' }
	]);
	const email = uniqueEmail('i18n-mail');
	await gotoApp(page, '/login');
	await page.getByLabel('E-Mail').fill(email);
	await page.getByRole('button', { name: 'Anmeldelink per E-Mail senden' }).click();
	await expect(page).toHaveURL(/\/login\/check-email/);
	await expect(page.getByRole('heading', { name: 'Schau in dein Postfach' })).toBeVisible();
	let item: { subject?: string; text?: string } | undefined;
	await expect
		.poll(async () => {
			const res = await page.request.get(`/api/dev/outbox?to=${encodeURIComponent(email)}`);
			const { items } = (await res.json()) as { items: { subject?: string; text?: string }[] };
			item = items[items.length - 1];
			return item?.subject ?? '';
		})
		.toBe('Dein Pacecard-Anmeldelink');
	expect(item?.text).toContain('Hallo,');
});

test('user with locale=de: German account, plan, fuel and sticker PDF', async ({ page }) => {
	test.setTimeout(90_000);
	await page.setViewportSize({ width: 390, height: 844 });
	const raceId = await saveFixtureRace(page, { name: 'Ironman 70.3 Thun', emailPrefix: 'i18n' });
	expect((await page.request.post('/api/dev/grant', { data: { raceId } })).status()).toBe(200);

	// Switch on /account: saved on the user, the page re-renders in German.
	await gotoApp(page, '/account');
	await page.getByTestId('account-locale-de').click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Konto/i);
	await expect(page.getByTestId('account-locale-de')).toHaveAttribute('aria-pressed', 'true');

	// The saved preference wins over the cookie and the browser.
	await page.context().clearCookies({ name: 'pc_locale' });
	await gotoApp(page, `/races/${raceId}`);
	await expect(page.locator('html')).toHaveAttribute('lang', 'de');
	await expect(page.getByRole('link', { name: 'Rennplan' })).toBeVisible();

	await page.getByRole('link', { name: 'Rennplan' }).click();
	await expect(page).toHaveURL(/\/plan$/);
	const mobile = page.getByTestId('plan-mobile');
	await expect(mobile.getByTestId('finish-time')).toHaveText(/^\d:\d\d:\d\d$/);
	await expect(mobile.getByTestId('section-row').filter({ hasText: 'Anstieg 1' })).toContainText(
		/max\. \d+ W/
	);
	await expect(mobile.getByTestId('loop-note')).toContainText('Runde 2');
	if (EVIDENCE) {
		await page.screenshot({ path: path.join(EVIDENCE, 'plan-de-390.png'), fullPage: true });
		await page.setViewportSize({ width: 1440, height: 1000 });
		await gotoApp(page, `/races/${raceId}/plan`);
		await page.screenshot({ path: path.join(EVIDENCE, 'plan-de-1440.png'), fullPage: true });
		await page.setViewportSize({ width: 390, height: 844 });
		await gotoApp(page, `/races/${raceId}/plan`);
	}

	await page.getByRole('link', { name: 'Verpflegung' }).first().click();
	await expect(page).toHaveURL(/\/fuel$/);
	await expect(page.getByTestId('fuel-tile-carbs')).toContainText('KH / h auf dem Rad');
	await expect(page.getByText('Summen pro Disziplin')).toBeAttached();

	// German sticker sheet.
	await gotoApp(page, `/races/${raceId}/export`);
	await expect(page.getByTestId('export-preview')).toContainText('LOCKER');
	const [download] = await Promise.all([
		page.waitForEvent('download', { timeout: 30_000 }),
		page.getByTestId('export-stickers').click()
	]);
	const bytes = await fs.readFile(await download.path());
	expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
	expect(bytes.length).toBeGreaterThan(10_000);
	// The document metadata carries the German subject.
	const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
	expect(pdf.getSubject()).toBe('Pacecard Renn-Sticker, mit 100 % drucken');
	await expect(page.getByRole('status')).toContainText(
		'Stickerbogen in deinen Downloads gespeichert'
	);
	if (EVIDENCE) await download.saveAs(path.join(EVIDENCE, 'stickers-de.pdf'));
});
