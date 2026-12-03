import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '#lib/server/db/index.ts';
import { hasRaceAccess } from '#lib/server/entitlements.ts';
import { getOwnedRace, requireUser } from '#lib/server/guards.ts';
import { setCheerLink } from '#lib/server/cheer.ts';

/** 401 signed out, 404 not your race, 403 without a Race Pass. Returns {slug, enabled, url}. */
export const PUT: RequestHandler = async (event) => {
	const user = requireUser(event);
	let body: unknown;
	try {
		body = await event.request.json();
	} catch {
		error(400, 'Invalid JSON');
	}
	const b = body as { enabled?: unknown; displayName?: unknown } | null;
	if (typeof b?.enabled !== 'boolean') error(400, 'enabled must be true or false');
	if (b.displayName !== undefined && typeof b.displayName !== 'string')
		error(400, 'displayName must be text');

	const db = getDb();
	const race = await getOwnedRace(db, user.id, event.params.id);
	if (!(await hasRaceAccess(db, user.id, race.id))) error(403, 'Race Pass required');

	const state = await setCheerLink(db, user, race.id, b.enabled, b.displayName);
	if (!state) return json({ slug: null, enabled: false, url: null });
	return json({
		slug: state.slug,
		enabled: state.enabled,
		displayName: state.displayName,
		url: `${event.url.origin}/c/${state.slug}`
	});
};
