import { expect, test } from '@playwright/test';
import { gotoApp, saveFixtureRace, trackCsp, uniqueEmail, signIn } from './helpers';

test('security headers on a prerendered page and a dynamic page', async ({ request }) => {
	for (const path of ['/', '/privacy', '/login']) {
		const res = await request.get(path);
		expect(res.status(), path).toBe(200);
		const h = res.headers();
		expect(h['x-content-type-options'], path).toBe('nosniff');
		expect(h['referrer-policy'], path).toBe('strict-origin-when-cross-origin');
		expect(h['strict-transport-security'], path).toContain('max-age=');
		expect(h['permissions-policy'], path).toContain('camera=()');
		expect(h['content-security-policy'], path).toContain("frame-ancestors 'none'");
	}
	// Dynamic pages carry the full SvelteKit policy with a nonce.
	const login = await request.get('/login');
	const csp = login.headers()['content-security-policy'];
	expect(csp).toContain("default-src 'self'");
	expect(csp).toContain("script-src 'self' 'nonce-");
	expect(csp).toContain("object-src 'none'");
});

test('robots.txt and sitemap.xml', async ({ request }) => {
	const robots = await (await request.get('/robots.txt')).text();
	for (const p of ['/c/', '/api/', '/races', '/account', '/dev/']) {
		expect(robots).toContain(`Disallow: ${p}`);
	}
	expect(robots).toMatch(/Sitemap: http\S+\/sitemap\.xml/);
	const sitemap = await (await request.get('/sitemap.xml')).text();
	for (const p of ['/privacy', '/terms']) expect(sitemap).toContain(`${p}</loc>`);
});

test('public pages: no CSP violations, legal drafts have the note, 404 shows an error id', async ({
	page
}) => {
	const csp = trackCsp(page);
	await gotoApp(page, '/');
	await expect(page.getByText('Pacecard').first()).toBeVisible();
	for (const path of ['/privacy', '/terms']) {
		await gotoApp(page, path);
		await expect(page.getByTestId('legal-draft-note')).toContainText('to be reviewed by a lawyer');
		await expect(page.getByText('[OWNER: contact email]').first()).toBeVisible();
	}
	await gotoApp(page, '/login');
	await gotoApp(page, '/plan/new', { ready: true });
	await page.goto('/this-page-does-not-exist');
	await expect(page.getByTestId('error-title')).toHaveText('Page not found');
	await expect(page.getByTestId('error-id')).toHaveText(/^[0-9a-f]{10}$/);
	csp.expectNone();
});

test('signed-in pages: no CSP violations', async ({ page }) => {
	const csp = trackCsp(page);
	await signIn(page, uniqueEmail('csp'));
	for (const path of ['/races', '/account', '/pass']) {
		await gotoApp(page, path);
	}
	csp.expectNone();
});

test('sign-in never puts the email address in the URL', async ({ page }) => {
	await gotoApp(page, '/login');
	await page.getByLabel('Email').fill(uniqueEmail('nourl'));
	await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
	await expect(page).toHaveURL(/\/login\/check-email$/);
	await expect(page.getByText('We sent a sign-in link to your inbox.')).toBeVisible();
});

test('race with a Race Pass: delete warns, /account then lists "Race Pass (race deleted)"; race API is paywalled', async ({
	page
}) => {
	const raceId = await saveFixtureRace(page, { name: 'Pass Loss 70.3', emailPrefix: 'passloss' });
	// Without access the race API returns the free prediction fields only.
	const free = (await (await page.request.get(`/api/races/${raceId}`)).json()) as {
		plan: { prediction: Record<string, unknown> };
	};
	expect(Object.keys(free.plan.prediction).sort()).toEqual(
		['bikeS', 'engineVersion', 'rangeS', 'runS', 'swimS', 't1S', 't2S', 'totalS'].sort()
	);

	expect((await page.request.post('/api/dev/grant', { data: { raceId } })).status()).toBe(200);
	await gotoApp(page, `/races/${raceId}`);
	await page.getByRole('button', { name: 'Delete race' }).click();
	await expect(page.getByTestId('race-pass-loss-warning')).toHaveText(
		'Your Race Pass for this race will be lost.'
	);
	await page.getByRole('button', { name: 'Yes, delete race' }).click();
	await expect(page).toHaveURL(/\/races$/);

	await gotoApp(page, '/account');
	await expect(page.getByTestId('passes')).toContainText('Race Pass (race deleted)');
});
