import { fail, redirect } from '@sveltejs/kit';
import { dev } from '$app/env';
import { isAPIError } from 'better-auth/api';
import { z } from 'zod';
import type { Actions, PageServerLoad } from './$types';
import { getAuth, isGoogleEnabled } from '#lib/server/auth.ts';
import { getEnv } from '#lib/server/bindings.ts';
import { getDb } from '#lib/server/db/index.ts';
import { isDevToolsEnabled } from '#lib/server/devtools.ts';
import { consumeLoginRateLimit, normaliseEmail } from '#lib/server/rate-limit.ts';
import { safeNext } from '#lib/server/redirect.ts';
import { logEvent } from '#lib/error-log.ts';

const field = (form: FormData, k: string) => {
	const v = form.get(k);
	return typeof v === 'string' ? v : '';
};

const TOO_MANY = 'Too many attempts. Please try again in 10 minutes.';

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
		const address = normaliseEmail(email.data);
		// Shared D1 limiter (per IP and per email): this action calls the auth API directly, so
		// Better Auth's router limiter never sees it. Off with the dev gate open (e2e workers share
		// one IP).
		if (!isDevToolsEnabled(dev, getEnv())) {
			const limit = await consumeLoginRateLimit(getDb(), {
				ip: event.request.headers.get('cf-connecting-ip'),
				email: address
			});
			if (!limit.allowed) {
				logEvent('warn', 'login_rate_limited');
				return fail(429, { error: TOO_MANY, email: email.data, next });
			}
		}
		try {
			await getAuth(event).api.signInMagicLink({
				body: {
					email: address,
					callbackURL: next,
					errorCallbackURL: '/login?error=1'
				},
				headers: event.request.headers
			});
		} catch (e) {
			if (isAPIError(e) && e.statusCode === 429) {
				return fail(429, { error: TOO_MANY, email: email.data, next });
			}
			logEvent('error', 'magic_link_failed', {}, e);
			return fail(500, {
				error: 'We could not send the email. Please try again in a minute.',
				email: email.data,
				next
			});
		}
		// No address in the URL (history, logs, referrers): the page just says "check your inbox".
		redirect(303, '/login/check-email');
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
