import { expect, test, type Page } from '@playwright/test';
import { gotoApp, saveFixtureRace, trackCsp } from './helpers';

/**
 * Post-race review (M7) with the synthetic multisport .FIT fixture
 * (tests/fixtures/fit/, written by scripts/make-fit-fixtures.mjs): swim 33:15, T1 4:41,
 * climbs at 268 W over the 255 W cap, T2 2:44, a run that fades from km 13.
 * Set EVIDENCE_DIR to also save screenshots of the review at 390 and 1440 px.
 */
const FIT = 'tests/fixtures/fit/multisport-70.3.fit';

async function moveRaceToPast(page: Page, raceId: string) {
	const res = await page.request.patch(`/api/races/${raceId}`, { data: { date: '2026-06-14' } });
	expect(res.status()).toBe(200);
}

test('paid: review unlocks after race day, .FIT read on the device, calibration on confirm', async ({
	page
}) => {
	const csp = trackCsp(page);
	const raceId = await saveFixtureRace(page, { name: 'Review race', emailPrefix: 'review-paid' });
	expect((await page.request.post('/api/dev/grant', { data: { raceId } })).status()).toBe(200);

	// Race still ahead (fixture date 2099): explained, nothing to upload yet.
	await gotoApp(page, `/races/${raceId}/review`);
	await expect(page.getByTestId('review-not-yet')).toContainText(
		'Your review unlocks after the race.'
	);
	expect((await page.request.put(`/api/races/${raceId}/review`, { data: {} })).status()).toBe(409);

	await moveRaceToPast(page, raceId);
	await gotoApp(page, `/races/${raceId}`);
	await page.getByTestId('review-link').click();
	await expect(page).toHaveURL(new RegExp(`/races/${raceId}/review$`));
	await expect(page.getByTestId('review-import')).toBeVisible();

	// Only the derived summary leaves the device unless "keep the original" is ticked.
	const uploads: { url: string; bytes: number }[] = [];
	page.on('request', (r) => {
		if (r.url().includes('/review')) {
			uploads.push({ url: r.url(), bytes: r.postDataBuffer()?.byteLength ?? 0 });
		}
	});
	await page.getByLabel('Activity .FIT file').setInputFiles(FIT);
	await expect(page.getByTestId('review-verdict')).toBeVisible({ timeout: 20_000 });
	expect(uploads.some((u) => u.url.endsWith('/review/file'))).toBe(false);
	const put = uploads.find((u) => u.url.endsWith(`/api/races/${raceId}/review`));
	expect(put?.bytes).toBeGreaterThan(0);
	expect(put!.bytes).toBeLessThan(8 * 1024);

	// Planned vs actual.
	await expect(page.getByTestId('import-chip')).toContainText('multisport-70.3.fit imported');
	const legs = page.getByTestId('review-legs');
	await expect(legs.getByTestId('leg-swim')).toContainText('33:15');
	await expect(legs.getByTestId('leg-t1')).toContainText('4:41');
	await expect(legs.getByTestId('leg-t1')).toContainText('+0:41');
	await expect(legs.getByTestId('leg-t2')).toContainText('2:44');
	await expect(page.getByTestId('actual-time')).toHaveText(/^\d:\d\d:\d\d$/);
	await expect(page.getByTestId('review-climbs')).toContainText('vs cap 255');
	await expect(page.getByTestId('section-row').first()).toBeVisible();
	await expect(page.getByTestId('run-blocks')).toContainText('hold back');
	await expect(page.getByTestId('verdict-headline')).toHaveText(
		/^Bike: rode climbs \d+% over cap, lost ~\d+ min on the run$/
	);
	await expect(page.getByTestId('review-run')).toContainText('fade from km');

	// Optional fuel self-report.
	const fuel = page.getByTestId('review-fuel');
	await fuel.getByRole('button', { name: 'Most', exact: true }).click();
	await fuel.getByRole('button', { name: 'Mild', exact: true }).click();
	await fuel.getByRole('button', { name: 'Save answers' }).click();
	await expect(fuel.getByRole('status')).toHaveText('Thanks, saved.');
	await expect(page.getByTestId('verdict-headline')).toBeVisible();

	if (process.env.EVIDENCE_DIR) {
		for (const width of [390, 1440]) {
			await page.setViewportSize({ width, height: width < 1024 ? 844 : 1000 });
			await page.screenshot({
				path: `${process.env.EVIDENCE_DIR}/review-${width}.png`,
				fullPage: true
			});
		}
		await page.setViewportSize({ width: 1280, height: 720 });
	}

	// Suggestions apply only on confirm.
	const before = (await (await page.request.get('/api/me/profile')).json()) as {
		profile: { inputs: { swimPaceSPer100m: number; cdaFactor?: number } };
	};
	expect(before.profile.inputs.swimPaceSPer100m).toBe(110);
	expect(before.profile.inputs.cdaFactor).toBeUndefined();
	const cal = page.getByTestId('calibration');
	await expect(cal).toContainText('Swim pace');
	await expect(cal).toContainText('Bike aero drag');
	await page.getByRole('button', { name: 'Use these numbers for your next race' }).click();
	await expect(page.getByTestId('calibration-saved')).toBeVisible();
	await expect(page.getByTestId('learns-from')).toHaveText('Your model now learns from 1 race.');
	const after = (await (await page.request.get('/api/me/profile')).json()) as {
		profile: {
			inputs: { swimPaceSPer100m: number; cdaFactor?: number; runThresholdSPerKm: number };
		};
	};
	expect(after.profile.inputs.swimPaceSPer100m).toBeLessThan(110);
	expect(after.profile.inputs.cdaFactor).toBeGreaterThan(1);
	expect(after.profile.inputs.runThresholdSPerKm).toBe(265);

	csp.expectNone();
});

test('paid: opt-in keeps the original file; manual splits without a file', async ({ page }) => {
	const raceId = await saveFixtureRace(page, { name: 'Review opt-in', emailPrefix: 'review-opt' });
	expect((await page.request.post('/api/dev/grant', { data: { raceId } })).status()).toBe(200);
	await moveRaceToPast(page, raceId);

	await gotoApp(page, `/races/${raceId}/review`);
	await page.getByRole('button', { name: 'No file? Enter your splits' }).click();
	await page.getByLabel('Swim').fill('34:12');
	await page.getByLabel('T1').fill('4:41');
	await page.getByLabel('Bike', { exact: true }).fill('2:30:05');
	await page.getByLabel('T2').fill('2:44');
	await page.getByLabel('Run', { exact: true }).fill('1:46:30');
	await page.getByRole('button', { name: 'Save splits' }).click();
	await expect(page.getByTestId('import-chip')).toHaveText(/Splits entered/);
	await expect(page.getByTestId('leg-run')).toContainText('1:46:30');
	await expect(page.getByTestId('review-sections')).toHaveCount(0);

	await page.getByRole('button', { name: 'Replace' }).click();
	await page.getByLabel('Keep the original file in my account').check();
	await page.getByLabel('Activity .FIT file').setInputFiles(FIT);
	await expect(page.getByTestId('kept-file')).toContainText('Original file kept', {
		timeout: 20_000
	});
	const file = await page.request.get(`/api/races/${raceId}/review/file`);
	expect(file.status()).toBe(200);
	expect((await file.body()).subarray(8, 12).toString()).toBe('.FIT');
});

test('free: review is locked behind Race Pass', async ({ page }) => {
	const raceId = await saveFixtureRace(page, { name: 'Free review', emailPrefix: 'review-free' });
	await moveRaceToPast(page, raceId);
	await gotoApp(page, `/races/${raceId}/review`);
	await expect(page.getByTestId('plan-locked')).toContainText('Your race review');
	await expect(page.getByRole('link', { name: 'Get Race Pass · €19' })).toBeVisible();
	expect((await page.request.put(`/api/races/${raceId}/review`, { data: {} })).status()).toBe(403);
});
