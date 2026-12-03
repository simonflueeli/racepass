import { error, json } from '@sveltejs/kit';
import { dev } from '$app/env';
import type { RequestHandler } from './$types';
import { getEnv } from '#lib/server/bindings.ts';
import { getOutbox, isOutboxEnabled } from '#lib/server/email.ts';

/** Dev/e2e only: lists emails "sent" without a mail provider (`?to=`, `?kind=`). 404 unless enabled. */
export const GET: RequestHandler = ({ url }) => {
	if (!isOutboxEnabled(dev, getEnv())) error(404, 'Not found');
	const to = url.searchParams.get('to');
	const kind = url.searchParams.get('kind');
	const items = getOutbox().filter((m) => (!to || m.to === to) && (!kind || m.kind === kind));
	return json({ items });
};
