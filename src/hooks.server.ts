import type { Handle } from '@sveltejs/kit/hooks';
import { getEnv } from '#lib/server/bindings.ts';
import { getAuth } from '#lib/server/auth.ts';

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.user = null;
	event.locals.session = null;

	// Skip the lookup when there is no database (prerender) or no cookie at all.
	if (event.request.headers.get('cookie') && getEnv().DB) {
		try {
			const result = await getAuth(event).api.getSession({ headers: event.request.headers });
			if (result) {
				const u = result.user as typeof result.user & { isAdmin?: boolean };
				event.locals.user = {
					id: u.id,
					email: u.email,
					name: u.name,
					isAdmin: Boolean(u.isAdmin)
				};
				event.locals.session = { id: result.session.id, expiresAt: result.session.expiresAt };
			}
		} catch (e) {
			console.error('session lookup failed', e);
		}
	}
	const response = await resolve(event);
	// Public cheer links (pages, .ics and their 404s) are never indexed; errors are never cached.
	if (event.url.pathname.startsWith('/c/')) {
		response.headers.set('x-robots-tag', 'noindex');
		if (response.status >= 400) response.headers.set('cache-control', 'no-store');
	}
	return response;
};
