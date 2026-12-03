import { expect, test, type Page } from '@playwright/test';
import { gotoApp, hydrated, signIn, uniqueEmail } from './helpers';

test.use({ viewport: { width: 390, height: 844 } });

async function buildDraft(page: Page) {
	await gotoApp(page, '/plan/new', { ready: true });
	await page.getByLabel('Race', { exact: true }).fill('Account Test 70.3');
	await page.getByLabel('Date').fill('2099-06-14');
	await page.getByLabel('Bike course GPX file').setInputFiles('tests/fixtures/small-loop.gpx');
	await expect(page.getByText('BIKE · 2 LOOPS')).toBeVisible();
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page).toHaveURL(/\/plan\/new\/athlete$/);
	await hydrated(page, { ready: true });
	await page.getByLabel('Swim pace').fill('1:50');
	await page.getByLabel('Bike FTP').fill('280');
	await page.getByLabel('Run threshold').fill('4:25');
	await page.getByLabel('Body weight').fill('74');
	await page.getByLabel('Sweat rate').fill('0.9');
	await page.getByRole('button', { name: 'Build my race plan' }).click();
	await expect(page).toHaveURL(/\/plan\/new\/prediction$/);
	await expect(page.getByTestId('finish-time')).toHaveText(/^\d:\d\d:\d\d$/);
}

test('signed-out visitors are sent to login and open redirects are ignored', async ({ page }) => {
	await gotoApp(page, '/races');
	await expect(page).toHaveURL(/\/login\?next=%2Fraces$/);
	await gotoApp(page, '/login?next=//evil.example');
	await expect(page.locator('input[name="next"]')).toHaveValue('/races');
	const other = await page.request.get('/api/races/nope');
	expect(other.status()).toBe(401);
});

test('save a race, see it in My races, then delete the account', async ({ page, browser }) => {
	const email = uniqueEmail('runner');
	await buildDraft(page);

	// Signed out: Save race goes through login and comes back to save automatically.
	await page.getByRole('button', { name: 'Save race' }).click();
	await expect(page).toHaveURL(/\/login\?next=/);
	await signIn(page, email);
	await expect(page).toHaveURL(/\/races\/[0-9a-f-]{36}$/, { timeout: 20_000 });
	const raceUrl = page.url();

	await expect(page.getByTestId('finish-time')).toHaveText(/^\d:\d\d:\d\d$/);
	await expect(page.getByText(/Account Test 70\.3/).first()).toBeVisible();
	await expect(page.getByRole('link', { name: 'Get Race Pass · €19' })).toBeVisible();
	await page.screenshot({ path: 'test-results/race-detail.png', fullPage: true });

	// The draft was cleared after saving.
	await gotoApp(page, '/plan/new/prediction');
	await expect(page).toHaveURL(/\/plan\/new$/);

	// My races shows it as the next race.
	await gotoApp(page, '/races');
	const card = page.getByTestId('next-race');
	await expect(card).toContainText('Account Test 70.3');
	await expect(card).toContainText('days to go');
	await page.screenshot({ path: 'test-results/my-races.png', fullPage: true });

	// Rename through the details form (PATCH).
	await card.click();
	await page.getByLabel('Race', { exact: true }).fill('Renamed 70.3');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Saved.')).toBeVisible();

	// Another user cannot open it: 404, not 403.
	const ctx = await browser.newContext();
	const other = await ctx.newPage();
	await gotoApp(other, '/login');
	await signIn(other, uniqueEmail('other'));
	await other.waitForURL(/\/races$/);
	const res = await gotoApp(other, raceUrl);
	expect(res?.status()).toBe(404);
	expect((await other.request.get(raceUrl.replace('/races/', '/api/races/'))).status()).toBe(404);
	await ctx.close();

	// Export and account deletion.
	await gotoApp(page, '/account');
	await expect(page.getByTestId('account-email')).toHaveText(email);
	const exp = await page.request.get('/api/me/export');
	expect(exp.ok()).toBe(true);
	const data = (await exp.json()) as { races: { name: string }[]; user: { email: string } };
	expect(data.user.email).toBe(email);
	expect(data.races[0].name).toBe('Renamed 70.3');

	await page.getByRole('button', { name: 'Delete account' }).click();
	await page.getByRole('button', { name: 'Yes, delete everything' }).click();
	await expect(page).toHaveURL(/\/$/);
	await gotoApp(page, '/races');
	await expect(page).toHaveURL(/\/login/);
});

test('dev outbox is available only because the e2e server enables it', async ({ request }) => {
	const res = await request.get('/api/dev/outbox');
	expect(res.status()).toBe(200);
});
