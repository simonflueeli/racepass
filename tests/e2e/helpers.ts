import { expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

/**
 * Wait until the current full page load is interactive. The root layout sets
 * `body[data-hydrated]` in onMount; acting before that races hydration (fills get reset,
 * clicks on JS-driven buttons are dropped). Pass `ready: true` for pages that restore the
 * local draft asynchronously (they expose `[data-ready="true"]` when done).
 */
export async function hydrated(page: Page, opts: { ready?: boolean } = {}) {
	await page.locator('body[data-hydrated="true"]').waitFor({ state: 'attached' });
	if (opts.ready) await page.locator('[data-ready="true"]').waitFor({ state: 'attached' });
}

/** page.goto + wait for hydration. */
export async function gotoApp(page: Page, url: string, opts: { ready?: boolean } = {}) {
	const res = await page.goto(url);
	await hydrated(page, opts);
	return res;
}

/** Unique per call and per parallel worker / repeat (Date.now() alone collides). */
export function uniqueEmail(prefix: string) {
	return `${prefix}-${randomUUID().slice(0, 8)}@example.com`;
}

/**
 * Magic-link sign-in. Works from /login (e.g. after "Save race") or from anywhere else (goes to
 * /login first). Returns after the link was opened and the landing page is interactive.
 */
export async function signIn(page: Page, email: string) {
	if (new URL(page.url()).pathname !== '/login') await page.goto('/login');
	await hydrated(page);
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
	await expect(page).toHaveURL(/\/login\/check-email/);
	let link = '';
	await expect
		.poll(async () => {
			const res = await page.request.get(`/api/dev/outbox?to=${encodeURIComponent(email)}`);
			const { items } = (await res.json()) as { items: { url: string }[] };
			link = items[items.length - 1]?.url ?? '';
			return link;
		})
		.not.toBe('');
	await page.goto(link);
	await hydrated(page);
}

/**
 * Records Content-Security-Policy violations on every page of this test: `securitypolicyviolation`
 * events (also from workers' parents) and console errors that mention the policy. Call
 * `expectNone()` at the end of the test.
 */
export function trackCsp(page: Page) {
	const seen: string[] = [];
	page.on('console', (m) => {
		if (m.type() === 'error' && /content security policy|refused to/i.test(m.text())) {
			seen.push(m.text());
		}
	});
	void page.addInitScript(() => {
		document.addEventListener('securitypolicyviolation', (e) => {
			console.error(
				`CSP-VIOLATION ${e.violatedDirective} blocked=${e.blockedURI} source=${e.sourceFile}:${e.lineNumber}`
			);
		});
	});
	page.on('console', (m) => {
		if (m.text().startsWith('CSP-VIOLATION')) seen.push(m.text());
	});
	return {
		expectNone() {
			expect([...new Set(seen)], 'CSP violations').toEqual([]);
		}
	};
}

/**
 * The mockup athlete with the 90 km two-loop fixture, saved under a fresh account (`noPower`: no FTP, speed targets only). Ends signed in
 * on the saved race page; returns the race id.
 */
export async function saveFixtureRace(
	page: Page,
	opts: { name: string; emailPrefix: string; noPower?: boolean; loops?: number }
) {
	await gotoApp(page, '/plan/new', { ready: true });
	await page.getByLabel('Race', { exact: true }).fill(opts.name);
	await page.getByLabel('Date').fill('2099-06-14');
	await page
		.getByLabel('Bike course GPX file')
		.setInputFiles('tests/fixtures/bike-70.3-2loops.gpx');
	await expect(page.getByText('BIKE · 2 LOOPS')).toBeVisible();
	if (opts.loops) {
		const control = page.getByTestId('loops-control');
		await control.getByRole('button', { name: 'change' }).click();
		await control.getByRole('button', { name: `${opts.loops} loops` }).click();
		await expect(page.getByText(`BIKE · ${opts.loops} LOOPS`)).toBeVisible();
	}
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page).toHaveURL(/\/plan\/new\/athlete$/);
	await hydrated(page, { ready: true });
	await page.getByLabel('Swim pace').fill('1:50');
	if (opts.noPower) await page.getByRole('button', { name: 'I have no power data' }).click();
	else await page.getByLabel('Bike FTP').fill('280');
	await page.getByLabel('Run threshold').fill('4:25');
	await page.getByLabel('Body weight').fill('74');
	await page.getByLabel('Sweat rate').fill('0.9');
	await page.getByRole('button', { name: 'Build my race plan' }).click();
	await expect(page.getByTestId('finish-time')).toHaveText(/^\d:\d\d:\d\d$/);
	await page.getByRole('button', { name: 'Save race' }).click();
	await expect(page).toHaveURL(/\/login\?next=/);
	await signIn(page, uniqueEmail(opts.emailPrefix));
	await expect(page).toHaveURL(/\/races\/[0-9a-f-]{36}$/, { timeout: 20_000 });
	return page.url().split('/').pop()!;
}

/** Resolves once a service worker controls the page (the first visit installs it). */
export async function serviceWorkerControls(page: Page) {
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
		if (navigator.serviceWorker.controller) return;
		await new Promise((r) =>
			navigator.serviceWorker.addEventListener('controllerchange', r, { once: true })
		);
	});
}
