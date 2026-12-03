import { expect, test } from '@playwright/test';
import { gotoApp, saveFixtureRace } from './helpers';

test.use({ viewport: { width: 390, height: 844 } });

test('owner enables the cheer link, family sees it signed out, owner disables it', async ({
	page,
	browser
}) => {
	const raceId = await saveFixtureRace(page, { name: 'Cheer Test 70.3', emailPrefix: 'cheer' });

	// Without a Race Pass the API refuses (403); someone else's race is a 404.
	expect(
		(await page.request.put(`/api/races/${raceId}/cheer`, { data: { enabled: true } })).status()
	).toBe(403);
	expect((await page.request.post('/api/dev/grant', { data: { raceId } })).status()).toBe(200);

	// Enable from the plan page.
	await gotoApp(page, `/races/${raceId}/plan`);
	const mobile = page.getByTestId('plan-mobile');
	await mobile.getByRole('button', { name: 'Share cheer link' }).click();
	const dialog = page.getByRole('dialog', { name: 'Cheer link' });
	await dialog.getByLabel('Name family will see').fill('Simon Meier');
	await dialog.getByRole('button', { name: 'Create cheer link' }).click();
	const urlText = await dialog.getByTestId('cheer-url').innerText();
	const slug = urlText.trim().split('/c/')[1];
	expect(slug).toMatch(/^simon-[a-z0-9]{8}$/);
	await expect(dialog.getByRole('switch', { name: 'Link active' })).toBeChecked();

	// A fresh, signed-out visitor.
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
	const fam = await ctx.newPage();
	const res = await gotoApp(fam, `/c/${slug}`);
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
	const off = await gotoApp(fam, `/c/${slug}`);
	expect(off?.status()).toBe(404);
	expect(off?.headers()['x-robots-tag']).toContain('noindex');
	await expect(fam.getByTestId('cheer-404')).toHaveText('This cheer link is not active');
	expect((await fam.request.get(`/c/${slug}/calendar.ics`)).status()).toBe(404);

	// Re-enable keeps the same link.
	await dialog.getByRole('switch', { name: 'Link active' }).click();
	await expect(dialog.getByRole('switch', { name: 'Link active' })).toBeChecked();
	expect((await gotoApp(fam, `/c/${slug}`))?.status()).toBe(200);
	expect((await gotoApp(fam, '/c/nobody-0000'))?.status()).toBe(404);
	await ctx.close();

	// Desktop card on the plan page.
	await page.setViewportSize({ width: 1440, height: 1000 });
	await gotoApp(page, `/races/${raceId}/plan`);
	const card = page.getByTestId('cheer-card');
	await expect(card).toContainText('Family sees where to stand');
	await expect(card.getByTestId('cheer-url')).toContainText(slug);
	await expect(card.getByRole('button', { name: 'Copy' })).toBeVisible();
});
