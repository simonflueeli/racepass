import { expect, test } from '@playwright/test';
import { gotoApp, saveFixtureRace } from './helpers';

// A power value such as "210 W" or "cap 250 W"; "Water" or "W" inside words does not match.
const WATTS = /\d\s?W\b/;

async function grant(page: import('@playwright/test').Page, raceId: string) {
	const res = await page.request.post('/api/dev/grant', { data: { raceId } });
	expect(res.status()).toBe(200);
}

test('no power meter: plan, fuel and desktop views show speed targets and no watts', async ({
	page
}) => {
	test.setTimeout(90_000);
	await page.setViewportSize({ width: 390, height: 844 });
	const raceId = await saveFixtureRace(page, {
		name: 'No Power 70.3',
		emailPrefix: 'nopower',
		noPower: true
	});
	await grant(page, raceId);

	// Phone plan.
	await gotoApp(page, `/races/${raceId}/plan`);
	const mobile = page.getByTestId('plan-mobile');
	const card = mobile.getByTestId('bike-card');
	await expect(card.getByTestId('bike-avg')).toContainText(/\d+\.\d km\/h/);
	await expect(card.getByTestId('bike-avg-w')).toHaveCount(0);
	const rows = card.getByTestId('section-row');
	expect(await rows.count()).toBeGreaterThan(3);
	for (const text of await rows.allInnerTexts()) {
		expect(text).toMatch(/\d+ km\/h|spin/);
		expect(text).not.toMatch(WATTS);
	}
	await expect(card).not.toContainText(WATTS);
	await expect(card).not.toContainText('HR drifts');

	// Phone fuel plan.
	await gotoApp(page, `/races/${raceId}/fuel`);
	await expect(page.getByTestId('fuel-tile-carbs')).toBeVisible();
	await expect(page.getByTestId('fuel-timeline')).not.toContainText(WATTS);

	// Desktop plan: headline, chart strip and table are speeds.
	await page.setViewportSize({ width: 1440, height: 1000 });
	await gotoApp(page, `/races/${raceId}/plan`);
	const desktop = page.getByTestId('plan-desktop');
	await expect(desktop.getByTestId('pacing-chart')).toContainText(/\d+\.\d km\/h/);
	await expect(desktop).not.toContainText(WATTS);
	await expect(desktop.getByTestId('section-table')).toContainText(/\d+ km\/h/);
	for (const title of await desktop
		.getByTestId('strip-label')
		.evaluateAll((els) => els.map((e) => e.getAttribute('title') ?? ''))) {
		expect(title).toMatch(/(km\/h|spin)$/);
	}

	// Desktop fuel plan.
	await gotoApp(page, `/races/${raceId}/fuel`);
	await expect(page.getByTestId('fuel-totals')).toBeVisible();
	await expect(page.getByTestId('fuel-timeline')).not.toContainText(WATTS);
});

test('desktop: chart strip labels fit, terrain shows grade, fuel page is two columns', async ({
	page
}) => {
	test.setTimeout(90_000);
	await page.setViewportSize({ width: 1440, height: 1000 });
	const raceId = await saveFixtureRace(page, { name: 'Wide 70.3', emailPrefix: 'wide' });
	await grant(page, raceId);

	await gotoApp(page, `/races/${raceId}/plan`);
	const desktop = page.getByTestId('plan-desktop');
	// Climb rows carry the average grade, other terrain does not.
	await expect(
		desktop.getByTestId('table-row').filter({ hasText: 'Climb 1' }).locator('td').nth(1)
	).toHaveText(/^Climb 1 · \d+%$/);
	await expect(
		desktop.getByTestId('table-row').filter({ hasText: 'Flat' }).first().locator('td').nth(1)
	).toHaveText(/^Flat$/);
	// No strip label wraps or is cut off: each text line is one line high and inside its box.
	for (const loop of ['Loop 1', 'Loop 2']) {
		await desktop.getByRole('button', { name: loop }).click();
		const bad = await desktop.getByTestId('strip-label').evaluateAll((els) =>
			els.flatMap((el) =>
				[...el.querySelectorAll('span')].flatMap((sp) => {
					const lh = parseFloat(getComputedStyle(sp).lineHeight) || 16;
					const wrapped = sp.getBoundingClientRect().height > lh * 1.5;
					const cut = sp.scrollWidth > sp.clientWidth + 1;
					return wrapped || cut ? [`${el.getAttribute('title')} / ${sp.textContent}`] : [];
				})
			)
		);
		expect(bad).toEqual([]);
	}
	// Full text stays available as tooltip.
	await expect(desktop.getByTestId('strip-label').first()).toHaveAttribute('title', /W$/);

	// Fuel page: timeline left, summary right, both inside one wide row.
	await gotoApp(page, `/races/${raceId}/fuel`);
	const timeline = await page.getByTestId('fuel-timeline').boundingBox();
	const totals = await page.getByTestId('fuel-totals').boundingBox();
	const tiles = await page.getByTestId('fuel-tiles').boundingBox();
	expect(timeline && totals && tiles).toBeTruthy();
	expect(timeline!.width).toBeGreaterThan(600);
	expect(totals!.x).toBeGreaterThan(timeline!.x + timeline!.width - 1);
	expect(tiles!.x).toBeGreaterThan(timeline!.x + timeline!.width - 1);
	await expect(page.getByTestId('fuel-totals')).toContainText('Race total');
	await expect(page.getByTestId('fuel-safety')).toBeVisible();

	// Phone: still one column, totals hidden.
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(page.getByTestId('fuel-totals')).toBeHidden();
	const t2 = await page.getByTestId('fuel-timeline').boundingBox();
	expect(t2!.width).toBeLessThanOrEqual(390);
});
