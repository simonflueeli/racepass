import { fail } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { authSecret } from '#lib/server/auth.ts';
import { getDb } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema.ts';
import { emailKindOf, verifyUnsubscribeToken } from '#lib/server/unsubscribe.ts';

async function check(url: URL) {
	const u = url.searchParams.get('u') ?? '';
	const t = url.searchParams.get('t') ?? '';
	const kind = emailKindOf(url.searchParams.get('k'));
	const valid = kind !== null && (await verifyUnsubscribeToken(authSecret(), u, t, kind));
	return { u, kind: kind ?? 'weather', valid };
}

/**
 * Signed link from weather (`k` absent) and post-race (`k=review`) emails: works without signing
 * in; the click (POST) turns off only that kind of email.
 */
export const load: PageServerLoad = async ({ url }) => {
	const { kind, valid } = await check(url);
	return { valid, kind };
};

export const actions: Actions = {
	default: async ({ url }) => {
		const { u, kind, valid } = await check(url);
		if (!valid) return fail(400, { error: 'This link is not valid.' });
		await getDb()
			.update(user)
			.set(kind === 'review' ? { reviewEmails: false } : { weatherEmails: false })
			.where(eq(user.id, u));
		return { done: true };
	}
};
