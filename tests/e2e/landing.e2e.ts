import { expect, test } from '@playwright/test';
import { gotoApp } from './helpers';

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

test('mobile menu: opens, lists the links, closes on Escape and on navigation', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await gotoApp(page, '/');
	const button = page.getByTestId('menu-button');
	await expect(button).toHaveAttribute('aria-expanded', 'false');
	await expect(page.getByTestId('site-menu')).toHaveCount(0);
	await button.click();
	await expect(button).toHaveAttribute('aria-expanded', 'true');
	const menu = page.getByTestId('site-menu');
	for (const name of ['How it works', 'Pricing', 'FAQ', 'Log in']) {
		await expect(menu.getByRole('link', { name })).toBeVisible();
	}
	await page.keyboard.press('Escape');
	await expect(button).toHaveAttribute('aria-expanded', 'false');
	await expect(button).toBeFocused();
	await button.click();
	await menu.getByRole('link', { name: 'Pricing' }).click();
	await expect(page).toHaveURL(/#pricing$/);
	await expect(button).toHaveAttribute('aria-expanded', 'false');
	await button.click();
	await expect(menu.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
});

test('desktop: header keeps the inline links and has no menu button', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await gotoApp(page, '/');
	await expect(page.getByTestId('menu-button')).toBeHidden();
	await expect(
		page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Log in' })
	).toBeVisible();
});
