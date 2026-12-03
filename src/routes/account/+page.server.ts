import { fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { getAuth } from '#lib/server/auth.ts';
import { getDb } from '#lib/server/db/index.ts';
import { user as userTable } from '#lib/server/db/schema.ts';
import { requireUser, requireUserOrLogin } from '#lib/server/guards.ts';
import { listPasses } from '#lib/server/entitlements.ts';
import { LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE_S, isLocale } from '#lib/i18n/index.ts';

export const load: PageServerLoad = async (event) => {
	const user = requireUserOrLogin(event);
	const db = getDb();
	const row = await db
		.select({ weatherEmails: userTable.weatherEmails, reviewEmails: userTable.reviewEmails })
		.from(userTable)
		.where(eq(userTable.id, user.id))
		.get();
	return {
		email: user.email,
		locale: event.locals.locale,
		name: user.name,
		weatherEmails: row?.weatherEmails ?? true,
		reviewEmails: row?.reviewEmails ?? true,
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
	/** "How did it go?" email the day after race day (M7 follow-up) on/off. */
	reviewEmails: async (event) => {
		const user = requireUser(event);
		const on = (await event.request.formData()).get('on') === '1';
		await getDb().update(userTable).set({ reviewEmails: on }).where(eq(userTable.id, user.id));
		return { reviewEmails: on };
	},
	/** UI and email language; also remembered in the `pc_locale` cookie for signed-out pages. */
	locale: async (event) => {
		const user = requireUser(event);
		const locale = (await event.request.formData()).get('locale');
		if (!isLocale(locale)) return fail(400, { error: 'locale' });
		await getDb().update(userTable).set({ locale }).where(eq(userTable.id, user.id));
		event.cookies.set(LOCALE_COOKIE, locale, {
			path: '/',
			maxAge: LOCALE_COOKIE_MAX_AGE_S,
			httpOnly: false,
			sameSite: 'lax'
		});
		event.locals.locale = locale;
		return { locale };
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
