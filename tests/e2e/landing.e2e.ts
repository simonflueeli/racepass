import { expect, test } from '@playwright/test';

test('hero CTA links to /plan/new', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	await expect(page.getByRole('link', { name: "Upload a GPX, it's free" })).toHaveAttribute(
		'href',
		'/plan/new'
	);
});

test('no horizontal overflow at 390 px', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/');
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});
