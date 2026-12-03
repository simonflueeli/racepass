import { expect, test, type Page } from '@playwright/test';
import { gotoApp, hydrated } from './helpers';

test.use({ viewport: { width: 390, height: 844 } });

const FIXTURE = 'tests/fixtures/bike-70.3-2loops.gpx';

async function step1(
	page: Page,
	file: string | { name: string; mimeType: string; buffer: Buffer }
) {
	await gotoApp(page, '/plan/new', { ready: true });
	await page.getByLabel('Race', { exact: true }).fill('Fixture Triathlon');
	await page.getByLabel('Date').fill('2027-06-14');
	await page.getByLabel('Bike course GPX file').setInputFiles(file);
}

async function athleteAndPredict(page: Page) {
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page).toHaveURL(/\/plan\/new\/athlete$/);
	await hydrated(page, { ready: true });
	await expect(page).toHaveURL(/\/plan\/new\/athlete$/);
	await page.getByRole('button', { name: 'Target time' }).click();
	await page.getByLabel('Target finish').fill('5:00');
	await page.getByLabel('Swim pace').fill('1:50');
	await page.getByLabel('Bike FTP').fill('280');
	await page.getByLabel('Run threshold').fill('4:25');
	await page.getByLabel('Body weight').fill('74');
	await page.getByLabel('Sweat rate').fill('0.9');
	await page.screenshot({ path: 'test-results/fixture-step2.png', fullPage: true });
	await page.getByRole('button', { name: 'Build my race plan' }).click();
	await expect(page).toHaveURL(/\/plan\/new\/prediction$/);
}

const toS = (t: string) => {
	const [h, m, s] = t.split(':').map(Number);
	return h * 3600 + m * 60 + s;
};

test('90 km 2-loop fixture with the mockup athlete', async ({ page }) => {
	await step1(page, FIXTURE);
	await expect(page.getByText('BIKE · 2 LOOPS')).toBeVisible();
	const stat = (label: string) => page.getByText(label, { exact: true }).locator('..');
	await expect(stat('Distance')).toContainText(/^90\.\ds?km/);
	// One waypoint, projected onto both loops.
	await expect(page.getByText('2 aid stations found on the course')).toBeVisible();
	await expect(page.getByRole('button', { name: /Remove aid station at km/ })).toHaveCount(2);
	// Course stats: 2 loops x 2 key climbs.
	await expect(stat('Key climbs')).toContainText(/^4/);
	await page.screenshot({ path: 'test-results/fixture-step1.png', fullPage: true });

	await athleteAndPredict(page);
	const finish = (await page.getByTestId('finish-time').textContent()) ?? '';
	expect(finish).toMatch(/^\d:\d\d:\d\d$/);
	expect(toS(finish)).toBeGreaterThanOrEqual(toS('4:54:00'));
	expect(toS(finish)).toBeLessThanOrEqual(toS('5:06:00'));

	// Range brackets the finish; splits add up (T1/T2 shown as m:ss).
	const range = (await page.getByText(/likely \d:\d\d – \d:\d\d/).textContent()) ?? '';
	const [lo, hi] = [...range.matchAll(/(\d):(\d\d)/g)].map(
		(m) => Number(m[1]) * 3600 + Number(m[2]) * 60
	);
	expect(lo).toBeLessThan(toS(finish));
	expect(hi).toBeGreaterThan(toS(finish));
	const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
	expect(text).not.toMatch(/NaN|Infinity|undefined/);
	const times = [...text.matchAll(/\b(\d):(\d\d):(\d\d)\b/g)].map((m) => toS(m[0]));
	// finish, swim, bike, run appear in this order after the label row.
	const [total, swim, bike, run] = times;
	const t = text.match(/T1 (\d+):(\d\d) · T2 (\d+):(\d\d)/)!;
	const trans = Number(t[1]) * 60 + Number(t[2]) + Number(t[3]) * 60 + Number(t[4]);
	expect(Math.abs(swim + bike + run + trans - total)).toBeLessThanOrEqual(3);
	await page.screenshot({ path: 'test-results/fixture-prediction.png', fullPage: true });

	// Split bar proportions follow the splits.
	const widths = await page
		.locator('[role="img"][aria-label^="Time split"] > span')
		.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
	expect(widths).toHaveLength(5);
	const sum = widths.reduce((a, b) => a + b, 0);
	expect(widths[2] / sum).toBeGreaterThan(0.45); // bike is about 53 %
	expect(widths[2] / sum).toBeLessThan(0.6);
	expect(widths[0] / widths[2]).toBeGreaterThan(0.18); // swim ~ 35 min vs bike ~ 2:42
	expect(widths[0] / widths[2]).toBeLessThan(0.26);
});

test('GPX without elevation shows the engine warning and still predicts', async ({ page }) => {
	const pts = Array.from({ length: 200 }, (_, i) => {
		const a = (i / 200) * 2 * Math.PI;
		return `<trkpt lat="${47 + 0.05 * Math.sin(a)}" lon="${8 + 0.07 * Math.cos(a)}"></trkpt>`;
	});
	pts.push(pts[0]);
	const gpx = `<?xml version="1.0"?><gpx version="1.1" creator="t"><trk><trkseg>${pts.join('')}</trkseg></trk></gpx>`;
	await step1(page, {
		name: 'flat.gpx',
		mimeType: 'application/gpx+xml',
		buffer: Buffer.from(gpx)
	});
	await expect(page.getByText(/No elevation data in this file/)).toBeVisible();
	await expect(page.getByText('No aid stations found on the course')).toBeVisible();
	await page.screenshot({ path: 'test-results/noele-step1.png', fullPage: true });
	await athleteAndPredict(page);
	await expect(page.getByTestId('finish-time')).toHaveText(/^\d:\d\d:\d\d$/);
	await expect(page.getByText(/No elevation data in this file/)).toBeVisible();
});

test('invalid GPX files show an inline error and do not crash', async ({ page }) => {
	await step1(page, {
		name: 'notes.gpx',
		mimeType: 'application/gpx+xml',
		buffer: Buffer.from('<gpx version="1.1"></gpx>')
	});
	await expect(page.getByRole('alert')).toContainText('notes.gpx');
	await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
	await page.getByLabel('Bike course GPX file').setInputFiles({
		name: 'garbage.gpx',
		mimeType: 'application/gpx+xml',
		buffer: Buffer.from('\u0000\u0001 <<<< not xml')
	});
	await expect(page.getByRole('alert')).toContainText('garbage.gpx');
	// A good file afterwards clears the error.
	await page.getByLabel('Bike course GPX file').setInputFiles(FIXTURE);
	await expect(page.getByText('BIKE · 2 LOOPS')).toBeVisible();
	await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a large GPX (180 km, 20k points) does not block the UI', async ({ page }) => {
	const n = 20000;
	const pts: string[] = [];
	for (let i = 0; i <= n; i++) {
		const a = (i / n) * 4 * Math.PI; // 2 loops
		const lat = 47 + 0.14 * Math.sin(a) + 0.0002 * Math.sin(i / 7);
		const lon = 8 + 0.2 * Math.cos(a);
		const ele = 400 + 80 * Math.sin(a * 3) + 5 * Math.sin(i / 50);
		pts.push(
			`<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><ele>${ele.toFixed(1)}</ele></trkpt>`
		);
	}
	const gpx = `<?xml version="1.0"?><gpx version="1.1" creator="t"><trk><trkseg>${pts.join('')}</trkseg></trk></gpx>`;
	await page.addInitScript(() => {
		(window as unknown as { __long: number[] }).__long = [];
		new PerformanceObserver((l) => {
			for (const e of l.getEntries())
				(window as unknown as { __long: number[] }).__long.push(e.duration);
		}).observe({ entryTypes: ['longtask'] });
	});
	await gotoApp(page, '/plan/new', { ready: true });
	const t0 = Date.now();
	await page.getByLabel('Bike course GPX file').setInputFiles({
		name: 'big.gpx',
		mimeType: 'application/gpx+xml',
		buffer: Buffer.from(gpx)
	});
	await expect(page.getByText(/BIKE ·|BIKE/).first()).toBeVisible();
	await expect(page.getByText('big.gpx')).toBeVisible();
	const elapsed = Date.now() - t0;
	const long = await page.evaluate(() => (window as unknown as { __long: number[] }).__long);
	console.log(`large gpx: ${elapsed} ms wall, long tasks: ${JSON.stringify(long.map(Math.round))}`);
	expect(Math.max(0, ...long)).toBeLessThan(500);
});
