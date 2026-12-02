import { expect, test } from '@playwright/test';

test('home page renders Pacecard', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByText('Pacecard').first()).toBeVisible();
});
