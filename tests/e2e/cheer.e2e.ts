import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

/** The mockup athlete with the 90 km two-loop fixture; ends on the saved race page. */
async function saveFixtureRace(page: Page) {
	await page.goto('/plan/new');
	await page.getByLabel('Race', { exact: true }).fill('Cheer Test 70.3');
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
	const email = `cheer-${Date.now()}@example.com`;
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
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
	return { raceId: page.url().split('/').pop()!, email };
}

test('owner enables the cheer link, family sees it signed out, owner disables it', async ({
	page,
	browser
}) => {
	const { raceId } = await saveFixtureRace(page);

	// Without a Race Pass the API refuses (403); someone else's race is a 404.
	expect(
		(await page.request.put(`/api/races/${raceId}/cheer`, { data: { enabled: true } })).status()
	).toBe(403);
	expect((await page.request.post('/api/dev/grant', { data: { raceId } })).status()).toBe(200);

	// Enable from the plan page.
	await page.goto(`/races/${raceId}/plan`);
	const mobile = page.getByTestId('plan-mobile');
	await mobile.getByRole('button', { name: 'Share cheer link' }).click();
	const dialog = page.getByRole('dialog', { name: 'Cheer link' });
	await dialog.getByLabel('Name family will see').fill('Simon Meier');
	await dialog.getByRole('button', { name: 'Create cheer link' }).click();
	const urlText = await dialog.getByTestId('cheer-url').innerText();
	const slug = urlText.trim().split('/c/')[1];
	expect(slug).toMatch(/^simon-[a-z0-9]{4}$/);
	await expect(dialog.getByRole('switch', { name: 'Link active' })).toBeChecked();

	// A fresh, signed-out visitor.
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
	const fam = await ctx.newPage();
	const res = await fam.goto(`/c/${slug}`);
	expect(res?.status()).toBe(200);
	expect(res?.headers()['x-robots-tag']).toContain('noindex');
	expect(res?.headers()['cache-control']).toBe('public, max-age=0, s-maxage=60');
	await expect(fam.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
	await expect(fam.getByRole('heading', { level: 1 })).toContainText('Cheer');
	await expect(fam.getByRole('heading', { level: 1 })).toContainText('Simon');
	await expect(fam.getByTestId('cheer-race')).toContainText('Cheer Test 70.3');
	const spots = fam.getByTestId('cheer-spot');
	expect(await spots.count()).toBeGreaterThanOrEqual(4);
	await expect(spots.last()).toContainText('Finish line');
	await expect(spots.last()).toContainText(/\d\d:\d\d/);
	await expect(spots.last()).toContainText('Be there by');
	await expect(fam.getByText("Times come from Simon's race plan, not live tracking")).toBeVisible();
	await expect(fam.locator('meta[property="og:title"]')).toHaveAttribute(
		'content',
		'Cheer for Simon · Cheer Test 70.3'
	);
	await expect(fam.locator('meta[property="og:description"]')).toHaveAttribute(
		'content',
		/Sunday 14 June 2099.*planned finish \d\d:\d\d/
	);
	// Nothing private on the page.
	const html = await fam.content();
	for (const bad of ['74 kg', 'FTP', 'weight', '@example.com', raceId]) {
		expect(html).not.toContain(bad);
	}
	await fam.screenshot({ path: 'test-results/cheer-390.png', fullPage: true });
	expect((await fam.request.get('/og/cheer.png')).status()).toBe(200);

	// Calendar file.
	const ics = await fam.request.get(`/c/${slug}/calendar.ics`);
	expect(ics.status()).toBe(200);
	expect(ics.headers()['content-type']).toContain('text/calendar');
	expect(ics.headers()['x-robots-tag']).toContain('noindex');
	const body = await ics.text();
	expect(body).toContain('BEGIN:VCALENDAR\r\n');
	expect(body.match(/BEGIN:VEVENT/g)!.length).toBe(await spots.count());
	expect(body).toMatch(/DTSTART(;TZID=[A-Za-z_+/-]+)?:20990614T/);
	await expect(fam.getByRole('link', { name: 'Add to calendar' })).toHaveAttribute(
		'href',
		/calendar\.ics$/
	);
	await expect(fam.getByRole('link', { name: /Make your own plan/ })).toHaveAttribute('href', '/');

	// Disable: the page and the calendar go 404 with the friendly message.
	await dialog.getByRole('switch', { name: 'Link active' }).click();
	await expect(dialog.getByRole('switch', { name: 'Link active' })).not.toBeChecked();
	const off = await fam.goto(`/c/${slug}`);
	expect(off?.status()).toBe(404);
	expect(off?.headers()['x-robots-tag']).toContain('noindex');
	await expect(fam.getByTestId('cheer-404')).toHaveText('This cheer link is not active');
	expect((await fam.request.get(`/c/${slug}/calendar.ics`)).status()).toBe(404);

	// Re-enable keeps the same link.
	await dialog.getByRole('switch', { name: 'Link active' }).click();
	await expect(dialog.getByRole('switch', { name: 'Link active' })).toBeChecked();
	expect((await fam.goto(`/c/${slug}`))?.status()).toBe(200);
	expect((await fam.goto('/c/nobody-0000'))?.status()).toBe(404);
	await ctx.close();

	// Desktop card on the plan page.
	await page.setViewportSize({ width: 1440, height: 1000 });
	await page.goto(`/races/${raceId}/plan`);
	const card = page.getByTestId('cheer-card');
	await expect(card).toContainText('Family sees where to stand');
	await expect(card.getByTestId('cheer-url')).toContainText(slug);
	await expect(card.getByRole('button', { name: 'Copy' })).toBeVisible();
});
