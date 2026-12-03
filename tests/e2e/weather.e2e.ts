import { expect, test, type Page } from '@playwright/test';
import { gotoApp, saveFixtureRace } from './helpers';

/**
 * Race-week weather (M6). The race is moved to 5 days out and the dev endpoint runs the cron job
 * with the synthetic hot, windy MET fixture (no network): ~24 °C on the bike, ~30 °C on the run,
 * 29 km/h from the south-west.
 */
async function raceInFiveDays(page: Page, emailPrefix: string) {
	const raceId = await saveFixtureRace(page, { name: 'Weather race', emailPrefix });
	const date = new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString().slice(0, 10);
	expect((await page.request.patch(`/api/races/${raceId}`, { data: { date } })).status()).toBe(200);
	await gotoApp(page, '/account');
	const email = (await page.getByTestId('account-email').textContent())!.trim();
	return { raceId, email };
}

async function runDevCron(page: Page, raceId: string) {
	const res = await page.request.post('/api/dev/weather', {
		data: { raceId, fixture: 'hot-windy' }
	});
	expect(res.status()).toBe(200);
	const body = (await res.json()) as { races: { raceId: string; outcome: string }[] };
	expect(body.races).toEqual([expect.objectContaining({ raceId, outcome: 'applied' })]);
}

async function weatherEmails(page: Page, email: string) {
	const res = await page.request.get(
		`/api/dev/outbox?kind=weather&to=${encodeURIComponent(email)}`
	);
	return ((await res.json()) as { items: { subject: string; text: string; url: string }[] }).items;
}

test('paid: forecast updates the plan, card shows what changed, email sent', async ({ page }) => {
	const { raceId, email } = await raceInFiveDays(page, 'weather-paid');
	expect((await page.request.post('/api/dev/grant', { data: { raceId } })).status()).toBe(200);

	await runDevCron(page, raceId);

	await gotoApp(page, `/races/${raceId}`);
	const card = page.getByTestId('weather-card');
	await expect(card.getByTestId('weather-line')).toHaveText(
		/^Updated for forecast: 2\d °C, 29 km\/h from SW$/
	);
	await expect(card.getByTestId('weather-delta')).toContainText(/Finish \+\d+:\d\d/);
	await expect(card.getByTestId('weather-delta')).toContainText('fluid +100 ml/h');

	await gotoApp(page, `/races/${raceId}/plan`);
	await expect(page.locator('[data-testid="weather-card"]:visible')).toContainText(
		'Updated for forecast'
	);
	// Fluid rate in the stored plan: 0.9 L/h sweat in heat → capped at 800 ml/h (was 700).
	await gotoApp(page, `/races/${raceId}/fuel`);
	await expect(page.locator('[data-testid="fuel-tile-fluid"]:visible').first()).toContainText(
		/^800\s*ml/
	);

	const items = await weatherEmails(page, email);
	expect(items).toHaveLength(1);
	expect(items[0].subject).toMatch(
		/^Race-week forecast for Weather race: 2\d °C, 29 km\/h from SW$/
	);
	expect(items[0].text).toContain('Fluid: +100 ml/h');
	expect(items[0].text).toMatch(/Stop weather emails: http\S+\/unsubscribe\?u=/);
	expect(items[0].url).toMatch(new RegExp(`/races/${raceId}$`));

	// Running again the same day: no second email.
	await runDevCron(page, raceId);
	expect(await weatherEmails(page, email)).toHaveLength(1);
});

test('free: forecast card and finish delta only; unsubscribe link works', async ({ page }) => {
	const { raceId, email } = await raceInFiveDays(page, 'weather-free');
	await runDevCron(page, raceId);

	await gotoApp(page, `/races/${raceId}`);
	const card = page.getByTestId('weather-card');
	await expect(card.getByTestId('weather-line')).toHaveText(/^Forecast: 2\d °C, 29 km\/h from SW$/);
	await expect(card.getByTestId('weather-delta')).toContainText(/Finish \+\d+:\d\d/);
	await expect(card.getByTestId('weather-delta')).not.toContainText('fluid');
	await expect(card).toContainText('With a Race Pass');

	const [mail] = await weatherEmails(page, email);
	expect(mail.text).toContain('Finish: +');
	expect(mail.text).not.toMatch(/Fluid|Carbs/);

	// One-click unsubscribe page (no sign-in needed), then the account shows "Off".
	const unsub = /Stop weather emails: (\S+)/.exec(mail.text)![1];
	await gotoApp(page, new URL(unsub).pathname + new URL(unsub).search);
	await page.getByRole('button', { name: 'Stop weather emails' }).click();
	await expect(page.getByRole('status')).toContainText("You won't get race-week weather emails");
	await gotoApp(page, '/account');
	await expect(page.getByTestId('weather-emails-state')).toHaveText('Off · turn on');
	await page.getByRole('button', { name: /Race-week weather emails/ }).click();
	await expect(page.getByTestId('weather-emails-state')).toHaveText('On · turn off');
});

test('dev weather endpoint needs a signed-in owner', async ({ request }) => {
	const res = await request.post('/api/dev/weather', { data: { raceId: 'nope' } });
	expect(res.status()).toBe(401);
});
