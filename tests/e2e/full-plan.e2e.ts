import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

async function signIn(page: Page, email: string) {
	await page.goto('/login');
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
	await expect(page).toHaveURL(/\/login\/check-email/);
	let link = '';
	await expect
		.poll(async () => {
			const res = await page.request.get(`/api/dev/outbox?to=${encodeURIComponent(email)}`);
			const { items } = (await res.json()) as { items: { url: string }[] };
			link = items[items.length - 1]?.url ?? '';
			return link;
		})
		.not.toBe('');
	await page.goto(link);
	await page.waitForURL(/\/races$/);
}

/** The mockup athlete with the 90 km two-loop fixture; ends on the saved race page. */
async function saveFixtureRace(page: Page) {
	await page.goto('/plan/new');
	await page.getByLabel('Race', { exact: true }).fill('Plan Test 70.3');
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
	const email = `plan-${Date.now()}@example.com`;
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
	await expect(page).toHaveURL(/\/login\/check-email/);
	let link = '';
	await expect
		.poll(async () => {
			const res = await page.request.get(`/api/dev/outbox?to=${encodeURIComponent(email)}`);
			const { items } = (await res.json()) as { items: { url: string }[] };
			link = items[items.length - 1]?.url ?? '';
			return link;
		})
		.not.toBe('');
	await page.goto(link);
	await expect(page).toHaveURL(/\/races\/[0-9a-f-]{36}$/, { timeout: 20_000 });
	return page.url().split('/').pop()!;
}

test('locked, then full plan, fuel plan and desktop layout after a (dev) grant', async ({
	page,
	browser
}) => {
	const raceId = await saveFixtureRace(page);

	// Locked: teaser and CTA, no plan data over the API.
	await expect(page.getByRole('link', { name: 'Get Race Pass · €19' })).toHaveAttribute(
		'href',
		`/pass?race=${raceId}`
	);
	await expect(page.getByRole('link', { name: 'Race plan' })).toHaveCount(0);
	expect((await page.request.get(`/api/races/${raceId}/plan`)).status()).toBe(402);
	await page.goto(`/races/${raceId}/plan`);
	await expect(page.getByTestId('plan-locked')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Get Race Pass · €19' })).toBeVisible();
	await expect(page.getByTestId('bike-card')).toHaveCount(0);
	await page.goto(`/races/${raceId}/fuel`);
	await expect(page.getByTestId('plan-locked')).toBeVisible();
	await page.screenshot({ path: 'test-results/plan-locked-390.png', fullPage: true });

	// Another user gets 404 for plan pages and API.
	const ctx = await browser.newContext();
	const other = await ctx.newPage();
	await signIn(other, `plan-other-${Date.now()}@example.com`);
	expect((await other.goto(`/races/${raceId}/plan`))?.status()).toBe(404);
	expect((await other.request.get(`/api/races/${raceId}/plan`)).status()).toBe(404);
	expect((await other.request.post('/api/dev/grant', { data: { raceId } })).status()).toBe(404);
	await ctx.close();

	// Grant (test-only endpoint).
	const grant = await page.request.post('/api/dev/grant', { data: { raceId } });
	expect(grant.status()).toBe(200);

	// Race page now links to the paid screens.
	await page.goto(`/races/${raceId}`);
	await expect(page.getByRole('link', { name: 'Race plan' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Fuel plan' })).toBeVisible();
	await expect(page.getByRole('button', { name: /Cheer link/ })).toBeEnabled();
	await page.screenshot({ path: 'test-results/race-pass-390.png', fullPage: true });

	// API
	const api = await page.request.get(`/api/races/${raceId}/plan`);
	expect(api.status()).toBe(200);
	const json = (await api.json()) as {
		plan: {
			fuel: { items: { leg: string; atM: number; carbsG: number; aidStation: boolean }[] };
			bike: {
				sections: { kind: string; mode: string; startM: number; endM: number }[];
			};
		};
	};

	// Full plan on a phone.
	await page.getByRole('link', { name: 'Race plan' }).click();
	await expect(page).toHaveURL(/\/plan$/);
	const mobile = page.getByTestId('plan-mobile');
	await expect(mobile.getByTestId('finish-time')).toHaveText(/^\d:\d\d:\d\d$/);
	const avg = Number(await mobile.getByTestId('bike-avg-w').innerText());
	expect(avg).toBeGreaterThanOrEqual(200);
	expect(avg).toBeLessThanOrEqual(215);
	const climb1 = mobile.getByTestId('section-row').filter({ hasText: 'Climb 1' });
	await expect(climb1).toContainText(/cap \d+ W/);
	await expect(mobile.getByTestId('run-block')).toHaveCount(3);
	await expect(mobile.getByTestId('loop-note')).toContainText('Loop 2');
	await expect(mobile.getByRole('button', { name: /Share cheer link/ })).toBeEnabled();
	await page.screenshot({ path: 'test-results/plan-390.png', fullPage: true });

	// Fuel plan.
	await page.getByRole('link', { name: 'Fuel plan' }).click();
	await expect(page).toHaveURL(/\/fuel$/);
	await expect(page.getByTestId('fuel-tile-carbs')).toContainText('80');
	await expect(page.getByTestId('fuel-tile-fluid')).toContainText('700');
	await expect(page.getByTestId('fuel-tile-sodium')).toContainText('700');
	await expect(page.locator('[data-testid="fuel-row"][data-aid="true"]').first()).toBeVisible();
	await expect(page.getByTestId('fuel-row').filter({ hasText: '−3:00' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Print top-tube sticker' })).toHaveAttribute(
		'href',
		`/races/${raceId}/export`
	);
	await page.screenshot({ path: 'test-results/fuel-390.png', fullPage: true });

	// No eating item sits on a climb (bike leg distance matches section ranges within a loop).
	const climbs = json.plan.bike.sections.filter((s) => s.kind === 'climb');
	expect(climbs.length).toBeGreaterThan(0);
	const eating = json.plan.fuel.items.filter((i) => i.leg === 'bike' && i.carbsG > 0);
	expect(eating.length).toBeGreaterThan(3);
	for (const it of eating) {
		expect(climbs.some((c) => it.atM > c.startM && it.atM < c.endM)).toBe(false);
	}
	expect(json.plan.fuel.items.some((i) => i.aidStation)).toBe(true);

	// Desktop layout.
	await page.setViewportSize({ width: 1440, height: 1000 });
	await page.goto(`/races/${raceId}/plan`);
	const desktop = page.getByTestId('plan-desktop');
	await expect(desktop).toBeVisible();
	await expect(page.getByTestId('plan-mobile')).toBeHidden();
	await expect(page.getByTestId('plan-tabs')).toBeVisible();
	await expect(page.getByTestId('section-table')).toBeVisible();
	await expect(page.getByTestId('section-table').getByRole('row')).toHaveCount(7);
	await expect(page.getByTestId('pacing-chart')).toBeVisible();
	await page.getByRole('button', { name: 'Loop 2' }).click();
	await expect(page.getByTestId('section-table')).toContainText('km 45–62');
	await page.screenshot({ path: 'test-results/plan-1440.png', fullPage: true });
	await page.goto(`/races/${raceId}/fuel`);
	await page.screenshot({ path: 'test-results/fuel-1440.png', fullPage: true });
});
