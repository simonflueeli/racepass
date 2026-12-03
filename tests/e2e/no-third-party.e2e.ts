import { expect, test } from '@playwright/test';
import { gotoApp, saveFixtureRace, trackCsp } from './helpers';

// Privacy promise: fonts and everything else are self-hosted, so no page makes a request to
// another origin (Google Fonts in particular). Covers the landing page, the free flow and a plan.
test('landing, /plan/new and a plan page only talk to our own origin', async ({
	page,
	baseURL
}) => {
	const origin = new URL(baseURL!).origin;
	const foreign: string[] = [];
	const fontFiles: string[] = [];
	page.on('request', (req) => {
		const url = new URL(req.url());
		if (url.protocol === 'data:' || url.protocol === 'blob:') return;
		if (url.origin !== origin) foreign.push(req.url());
		if (/\.woff2(\?|$)/.test(url.pathname)) fontFiles.push(url.pathname);
	});
	const csp = trackCsp(page);

	await gotoApp(page, '/');
	await gotoApp(page, '/plan/new', { ready: true });
	const raceId = await saveFixtureRace(page, { name: 'Origin Test', emailPrefix: 'origin' });
	await gotoApp(page, `/races/${raceId}/plan`);

	expect(foreign, 'requests to other origins').toEqual([]);
	// The UI fonts really come from us.
	expect(fontFiles.some((f) => f.startsWith('/_app/immutable/'))).toBe(true);
	csp.expectNone();
});
