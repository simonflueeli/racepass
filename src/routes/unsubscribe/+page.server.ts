import { fail } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { authSecret } from '#lib/server/auth.ts';
import { getDb } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema.ts';
import { verifyUnsubscribeToken } from '#lib/server/unsubscribe.ts';

/** Signed link from weather emails: works without signing in; the click (POST) unsubscribes. */
export const load: PageServerLoad = async ({ url }) => {
	const u = url.searchParams.get('u') ?? '';
	const t = url.searchParams.get('t') ?? '';
	return { valid: await verifyUnsubscribeToken(authSecret(), u, t) };
};

export const actions: Actions = {
	default: async ({ url }) => {
		const u = url.searchParams.get('u') ?? '';
		const t = url.searchParams.get('t') ?? '';
		if (!(await verifyUnsubscribeToken(authSecret(), u, t))) {
			return fail(400, { error: 'This link is not valid.' });
		}
		await getDb().update(user).set({ weatherEmails: false }).where(eq(user.id, u));
		return { done: true };
	}
};
