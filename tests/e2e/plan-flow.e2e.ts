import { expect, test } from '@playwright/test';
import { gotoApp, hydrated } from './helpers';

test.use({ viewport: { width: 390, height: 844 } });

test('free flow: upload GPX, enter inputs, see predicted finish', async ({ page }) => {
	await gotoApp(page, '/plan/new', { ready: true });

	// Continue is disabled until a course and a date exist.
	await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();

	await page.getByLabel('Race', { exact: true }).fill('Test Triathlon 70.3');
	await page.getByLabel('Date').fill('2027-06-14');
	await page.getByLabel('Bike course GPX file').setInputFiles('tests/fixtures/small-loop.gpx');

	await expect(page.getByText('BIKE · 2 LOOPS')).toBeVisible();
	// The real engine projects each of the 3 GPX waypoints onto both loops: 6 stations, all listed.
	await expect(page.getByText('6 aid stations found on the course')).toBeVisible();
	await expect(page.getByRole('button', { name: /Remove aid station at km/ })).toHaveCount(6);
	await expect(page.getByRole('button', { name: 'Remove aid station at km 2.5' })).toBeVisible();
	await page.screenshot({ path: 'test-results/step1-course.png', fullPage: true });

	// Add and remove an aid station by km.
	await page.getByLabel('Add aid station at kilometre').fill('7.3');
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(page.getByText('6 aid stations found on the course + 1 added by you')).toBeVisible();
	await expect(page.getByRole('button', { name: /Remove aid station at km/ })).toHaveCount(7);
	await page.getByRole('button', { name: /Remove aid station at km 7\.3/ }).click();
	await expect(page.getByText('6 aid stations found on the course')).toBeVisible();
	await expect(page.getByRole('button', { name: /Remove aid station at km/ })).toHaveCount(6);

	// Invalid file shows an inline error.
	await page.getByLabel('Run course GPX file (optional)').setInputFiles({
		name: 'broken.gpx',
		mimeType: 'application/gpx+xml',
		buffer: Buffer.from('not a gpx')
	});
	await expect(page.getByRole('alert')).toContainText('broken.gpx');

	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page).toHaveURL(/\/plan\/new\/athlete$/);
	await hydrated(page, { ready: true });
	await expect(page).toHaveURL(/\/plan\/new\/athlete$/);

	// Validation messages.
	await page.getByRole('button', { name: 'Build my race plan' }).click();
	await expect(
		page.getByText('Enter a pace between 1:00 and 4:00 per 100 m, e.g. 1:50.')
	).toBeVisible();

	await page.getByLabel('Swim pace').fill('1:50');
	await page.getByLabel('Bike FTP').fill('280');
	await page.getByLabel('Run threshold').fill('4:25');
	await page.getByLabel('Body weight').fill('74');
	await page.getByLabel('Sweat rate').fill('0.9');
	await page.screenshot({ path: 'test-results/step2-inputs.png', fullPage: true });
	await page.getByRole('button', { name: 'Build my race plan' }).click();

	await expect(page).toHaveURL(/\/plan\/new\/prediction$/);
	const finish = page.getByTestId('finish-time');
	await expect(finish).toHaveText(/^\d:\d\d:\d\d$/);
	await expect(page.getByText(/likely \d:\d\d – \d:\d\d/)).toBeVisible();
	await expect(page.getByText(/^T1 \d+:\d\d · T2 \d+:\d\d$/)).toBeVisible();
	await expect(page.locator('main, body')).not.toContainText('NaN');
	await expect(page.getByText('Test Triathlon 70.3 · 14 Jun')).toBeVisible();
	await page.screenshot({ path: 'test-results/prediction.png', fullPage: true });

	// Draft survives a reload on step 1.
	await gotoApp(page, '/plan/new', { ready: true });
	await expect(page.getByLabel('Race', { exact: true })).toHaveValue('Test Triathlon 70.3');
	await expect(page.getByText('BIKE · 2 LOOPS')).toBeVisible();

	// Paywall.
	await gotoApp(page, '/plan/new/prediction');
	await page.getByRole('link', { name: 'Get Race Pass · €19' }).click();
	await expect(page).toHaveURL(/\/pass$/);
	await expect(page.getByText(/Your free prediction: \d:\d\d:\d\d/)).toBeVisible();
	await page.screenshot({ path: 'test-results/paywall.png', fullPage: true });
	// Signed out: buying starts with sign-in, then saves the draft and checks out (payments.e2e.ts).
	await page.getByTestId('withdrawal-consent').check();
	await page.getByRole('button', { name: 'Get Race Pass · €19' }).click();
	await expect(page).toHaveURL(/\/login\?next=%2Fpass%3Fcheckout%3Drace_pass%26consent%3D1$/);

	// Start over clears the draft.
	await gotoApp(page, '/plan/new', { ready: true });
	await page.getByRole('button', { name: 'Start over' }).click();
	await expect(page.getByLabel('Race', { exact: true })).toHaveValue('');
	await gotoApp(page, '/plan/new/prediction');
	await expect(page).toHaveURL(/\/plan\/new$/);
});
