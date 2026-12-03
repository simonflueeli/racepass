import { expect, test } from '@playwright/test';
import { gotoApp, signIn, uniqueEmail } from './helpers';

// The e2e server is a local wrangler: Cloudflare adds no country, so the dev gate's
// `x-dev-country` header (honoured only while ENABLE_DEV_OUTBOX=1) stands in for `cf-ipcountry`.
test.describe('visitor in Switzerland', () => {
	test.use({ extraHTTPHeaders: { 'x-dev-country': 'CH' }, viewport: { width: 390, height: 844 } });

	test('landing pricing defaults to CHF; the switch overrides it and is remembered', async ({
		page
	}) => {
		await gotoApp(page, '/');
		await expect(page.getByTestId('price-race')).toHaveText('CHF 19');
		await expect(page.getByTestId('price-season')).toHaveText('CHF 49');
		await page.getByTestId('currency-switch').getByRole('button', { name: 'eur' }).click();
		await expect(page.getByTestId('price-race')).toHaveText('€19');
		const cookies = await page.context().cookies();
		expect(cookies.find((c) => c.name === 'pc_currency')?.value).toBe('eur');
		await gotoApp(page, '/');
		await expect(page.getByTestId('price-race')).toHaveText('€19');
	});

	test('dev checkout in CHF unlocks a Season Pass and /account shows CHF', async ({ page }) => {
		await signIn(page, uniqueEmail('chf-buyer'));
		await gotoApp(page, '/pass');
		await expect(page.getByRole('button', { name: 'Get Race Pass · CHF 19' })).toBeVisible();
		await page.getByRole('radio', { name: /Season Pass/ }).click();
		await page.getByRole('checkbox', { name: /waive my 14-day right of withdrawal/i }).check();
		await page.getByRole('button', { name: 'Get Season Pass · CHF 49' }).click();
		await expect(page).toHaveURL(/\/dev\/checkout\?kind=season_pass&currency=chf/, {
			timeout: 20_000
		});
		await expect(page.getByText('CHF 49')).toBeVisible();
		await page.getByRole('button', { name: 'Simulate successful payment' }).click();
		await expect(page.getByText('unlocked')).toBeVisible();
		await gotoApp(page, '/account');
		await expect(page.getByTestId('pass-amount')).toHaveText(/CHF 49\.00/);
	});
});

test.describe('visitor elsewhere', () => {
	test.use({ extraHTTPHeaders: { 'x-dev-country': 'DE' } });

	test('pricing and /pass are in EUR; the switch changes /pass to CHF', async ({ page }) => {
		await gotoApp(page, '/');
		await expect(page.getByTestId('price-race')).toHaveText('€19');
		await gotoApp(page, '/pass');
		await expect(page.getByRole('button', { name: 'Get Race Pass · €19' })).toBeVisible();
		await page.getByTestId('currency-switch').getByRole('button', { name: 'chf' }).click();
		await expect(page.getByRole('button', { name: 'Get Race Pass · CHF 19' })).toBeVisible();
		await gotoApp(page, '/pass');
		await expect(page.getByRole('button', { name: 'Get Race Pass · CHF 19' })).toBeVisible();
	});

	test('the API rejects unknown currencies', async ({ page }) => {
		const res = await page.request.post('/api/checkout', {
			data: { kind: 'season_pass', currency: 'usd', withdrawalWaiver: true }
		});
		expect([400, 401]).toContain(res.status());
	});
});
