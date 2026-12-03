// Renders the PWA / home-screen icons from the Pacecard mark (src/lib/components/Logo.svelte) into
// static/icons. Run after changing the logo: `node scripts/generate-icons.mjs` (needs the
// Playwright Chromium that e2e uses). The PNGs are committed; this script is not part of the build.
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const OUT = path.resolve(import.meta.dirname, '../static/icons');
const GROUND = '#F3F3EF';
const INK = '#0E1116';
const ACCENT = '#FF5A1F';

/**
 * The 24x24 mark from Logo.svelte; `scale` is the mark's width as a share of the icon.
 * @param {number} size
 * @param {{ scale: number; radius: number }} opts
 */
function svg(size, { scale, radius }) {
	const mark = size * scale;
	const offset = (size - mark) / 2;
	const k = mark / 24;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
	<rect width="${size}" height="${size}" rx="${size * radius}" fill="${GROUND}"/>
	<g transform="translate(${offset} ${offset}) scale(${k})">
		<rect x="2" y="5" width="20" height="14" rx="3" fill="${INK}"/>
		<path d="M6 15l3-6 3 4 2-2 4 4" stroke="${ACCENT}" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
	</g>
</svg>`;
}

// any: rounded tile, mark fills most of it. maskable: full bleed, mark inside the 80% safe circle.
// apple-touch: full bleed (iOS rounds the corners itself).
const ICONS = [
	{ file: 'icon-192.png', size: 192, scale: 0.86, radius: 0.22 },
	{ file: 'icon-512.png', size: 512, scale: 0.86, radius: 0.22 },
	{ file: 'maskable-192.png', size: 192, scale: 0.7, radius: 0 },
	{ file: 'maskable-512.png', size: 512, scale: 0.7, radius: 0 },
	{ file: 'apple-touch-icon.png', size: 180, scale: 0.74, radius: 0 }
];

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const icon of ICONS) {
	await page.setViewportSize({ width: icon.size, height: icon.size });
	await page.setContent(
		`<html><body style="margin:0;background:transparent">${svg(icon.size, icon)}</body></html>`
	);
	await page.locator('svg').screenshot({ path: path.join(OUT, icon.file), omitBackground: true });
	console.log('wrote', icon.file);
}
await browser.close();
