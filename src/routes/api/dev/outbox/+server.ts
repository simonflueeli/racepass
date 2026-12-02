import { error, json } from '@sveltejs/kit';
import { dev } from '$app/env';
import type { RequestHandler } from './$types';
import { getEnv } from '#lib/server/bindings.ts';
import { getOutbox, isOutboxEnabled } from '#lib/server/email.ts';

/** Dev/e2e only: lists magic links "sent" without a mail provider. 404 unless enabled. */
export const GET: RequestHandler = ({ url }) => {
	if (!isOutboxEnabled(dev, getEnv())) error(404, 'Not found');
	const to = url.searchParams.get('to');
	const items = getOutbox().filter((m) => !to || m.to === to);
	return json({ items });
};
