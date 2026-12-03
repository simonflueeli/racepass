import { fail, redirect } from '@sveltejs/kit';
import { isAPIError } from 'better-auth/api';
import { z } from 'zod';
import type { Actions, PageServerLoad } from './$types';
import { getAuth, isGoogleEnabled } from '#lib/server/auth.ts';
import { safeNext } from '#lib/server/redirect.ts';

const field = (form: FormData, k: string) => {
	const v = form.get(k);
	return typeof v === 'string' ? v : '';
};

export const load: PageServerLoad = ({ locals, url }) => {
	const next = safeNext(url.searchParams.get('next'));
	if (locals.user) redirect(303, next);
	return {
		next,
		googleEnabled: isGoogleEnabled(),
		linkError: url.searchParams.has('error')
	};
};

export const actions: Actions = {
	email: async (event) => {
		const form = await event.request.formData();
		const next = safeNext(field(form, 'next'));
		const email = z.email().safeParse(field(form, 'email').trim());
		if (!email.success) {
			return fail(400, { error: 'Enter a valid email address.', email: '', next });
		}
		try {
			await getAuth(event).api.signInMagicLink({
				body: {
					email: email.data.toLowerCase(),
					callbackURL: next,
					errorCallbackURL: '/login?error=1'
				},
				headers: event.request.headers
			});
		} catch (e) {
			if (isAPIError(e) && e.statusCode === 429) {
				return fail(429, {
					error: 'Too many attempts, try again in a minute.',
					email: email.data,
					next
				});
			}
			console.error('magic link failed', e);
			return fail(500, {
				error: 'We could not send the email. Please try again in a minute.',
				email: email.data,
				next
			});
		}
		redirect(303, `/login/check-email?email=${encodeURIComponent(email.data)}`);
	},

	google: async (event) => {
		if (!isGoogleEnabled()) return fail(404, { error: 'Google sign-in is off.' });
		const form = await event.request.formData();
		const next = safeNext(field(form, 'next'));
		const res = await getAuth(event).api.signInSocial({
			body: { provider: 'google', callbackURL: next }
		});
		if (!res.url) return fail(500, { error: 'Google sign-in is not available right now.' });
		redirect(303, res.url);
	}
};
