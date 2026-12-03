import { expect, test, type Page } from '@playwright/test';
import { gotoApp, hydrated, signIn, uniqueEmail } from './helpers';

test.use({ viewport: { width: 390, height: 844 } });

async function buildDraft(page: Page, name: string) {
	await gotoApp(page, '/plan/new', { ready: true });
	await page.getByLabel('Race', { exact: true }).fill(name);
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

async function payOnDevCheckout(page: Page) {
	await expect(page).toHaveURL(/\/dev\/checkout\?kind=race_pass&currency=eur&race=/, {
		timeout: 20_000
	});
	await expect(
		page.getByRole('heading', { name: 'Test checkout (no real payment)' })
	).toBeVisible();
	await page.getByRole('button', { name: 'Simulate successful payment' }).click();
}

test('saved race → /pass?race → dev checkout → unlocked; second purchase is refused', async ({
	page
}) => {
	const email = uniqueEmail('buyer');
	await buildDraft(page, 'Pay Test 70.3');
	await page.getByRole('button', { name: 'Save race' }).click();
	await expect(page).toHaveURL(/\/login\?next=/);
	await signIn(page, email);
	await expect(page).toHaveURL(/\/races\/[0-9a-f-]{36}$/, { timeout: 20_000 });
	const raceId = new URL(page.url()).pathname.split('/').pop()!;
	const finish = await page.getByTestId('finish-time').textContent();

	let status = await page.request.get(`/api/pass/status?race=${raceId}`);
	expect(await status.json()).toEqual({ raceId, hasAccess: false });

	await gotoApp(page, `/pass?race=${raceId}`);
	await expect(page.getByTestId('pass-race')).toHaveText('Pay Test 70.3');
	await expect(page.getByTestId('pass-prediction')).toHaveText(`Your free prediction: ${finish}`);
	await page.getByRole('button', { name: 'Get Race Pass · €19' }).click();
	// No consent yet: no checkout.
	await expect(page.getByRole('alert')).toContainText('immediate access');
	await expect(page).toHaveURL(/\/pass\?race=/);
	await page.getByRole('checkbox', { name: /waive my 14-day right of withdrawal/i }).check();
	await page.getByRole('button', { name: 'Get Race Pass · €19' }).click();
	await payOnDevCheckout(page);

	await expect(page.getByText('unlocked')).toBeVisible();
	await expect(page).toHaveURL(new RegExp(`/races/${raceId}$`), { timeout: 10_000 });

	status = await page.request.get(`/api/pass/status?race=${raceId}`);
	expect(await status.json()).toEqual({ raceId, hasAccess: true });

	// Second purchase attempt.
	await gotoApp(page, `/pass?race=${raceId}`);
	await expect(page.getByTestId('already-have-access')).toHaveText('You already have access');
	await expect(page.getByRole('link', { name: 'Open my race plan' })).toHaveAttribute(
		'href',
		`/races/${raceId}`
	);
	const again = await page.request.post('/api/checkout', {
		data: { kind: 'race_pass', raceId, withdrawalWaiver: true }
	});
	expect(again.status()).toBe(409);
});

test('signed-out draft: /pass signs in, saves the race, then checks out', async ({ page }) => {
	const email = uniqueEmail('draft-buyer');
	await buildDraft(page, 'Draft Pay 70.3');
	await page.getByRole('link', { name: 'Get Race Pass · €19' }).click();
	await expect(page).toHaveURL(/\/pass$/);
	await expect(page.getByTestId('pass-prediction')).toHaveText(
		/Your free prediction: \d:\d\d:\d\d/
	);
	await page.getByRole('checkbox', { name: /waive my 14-day right of withdrawal/i }).check();
	await page.getByRole('button', { name: 'Get Race Pass · €19' }).click();
	await expect(page).toHaveURL(/\/login\?next=/);
	await signIn(page, email);

	await payOnDevCheckout(page);
	await expect(page).toHaveURL(/\/races\/[0-9a-f-]{36}$/, { timeout: 20_000 });
	await expect(page.getByText(/Draft Pay 70\.3/).first()).toBeVisible();
	const raceId = new URL(page.url()).pathname.split('/').pop()!;
	const status = await page.request.get(`/api/pass/status?race=${raceId}`);
	expect(await status.json()).toEqual({ raceId, hasAccess: true });
});

test('webhook rejects unsigned requests', async ({ request }) => {
	const res = await request.post('/api/webhooks/stripe', { data: { type: 'x' } });
	// Not configured in e2e (no webhook secret): never a 2xx without a valid signature.
	expect(res.status()).toBe(503);
});
