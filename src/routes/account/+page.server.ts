import { redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { getAuth } from '#lib/server/auth.ts';
import { getDb } from '#lib/server/db/index.ts';
import { user as userTable } from '#lib/server/db/schema.ts';
import { requireUser, requireUserOrLogin } from '#lib/server/guards.ts';
import { listPasses } from '#lib/server/entitlements.ts';

export const load: PageServerLoad = async (event) => {
	const user = requireUserOrLogin(event);
	const db = getDb();
	const row = await db
		.select({ weatherEmails: userTable.weatherEmails })
		.from(userTable)
		.where(eq(userTable.id, user.id))
		.get();
	return {
		email: user.email,
		name: user.name,
		weatherEmails: row?.weatherEmails ?? true,
		passes: await listPasses(db, user.id)
	};
};

export const actions: Actions = {
	/** Race-week weather emails on/off (M6). */
	weatherEmails: async (event) => {
		const user = requireUser(event);
		const on = (await event.request.formData()).get('on') === '1';
		await getDb().update(userTable).set({ weatherEmails: on }).where(eq(userTable.id, user.id));
		return { weatherEmails: on };
	},
	signOut: async (event) => {
		try {
			await getAuth(event).api.signOut({ headers: event.request.headers });
		} catch {
			// Already signed out.
		}
		redirect(303, '/');
	}
};
