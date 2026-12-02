import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getAuth } from '#lib/server/auth.ts';
import { requireUserOrLogin } from '#lib/server/guards.ts';

export const load: PageServerLoad = (event) => {
	const user = requireUserOrLogin(event);
	return { email: user.email, name: user.name };
};

export const actions: Actions = {
	signOut: async (event) => {
		try {
			await getAuth(event).api.signOut({ headers: event.request.headers });
		} catch {
			// Already signed out.
		}
		redirect(303, '/');
	}
};
