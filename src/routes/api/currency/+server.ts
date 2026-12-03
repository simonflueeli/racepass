import { json } from '@sveltejs/kit';
import { dev } from '$app/env';
import type { RequestHandler } from './$types';
import { getEnv } from '#lib/server/bindings.ts';
import { resolveCurrency } from '#lib/server/currency.ts';
import { isDevToolsEnabled } from '#lib/server/devtools.ts';

/**
 * The visitor's default currency (cookie choice, else Cloudflare country: CH/LI → CHF). The
 * prerendered landing page asks this after load. Per-visitor, so never cached.
 */
export const GET: RequestHandler = ({ request }) => {
	const currency = resolveCurrency(request, isDevToolsEnabled(dev, getEnv()));
	return json({ currency }, { headers: { 'cache-control': 'private, no-store' } });
};
