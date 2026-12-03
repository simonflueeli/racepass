/**
 * Better Auth, created per request: on Workers the D1 binding comes from the request's env, so
 * there is no module-level instance. Magic link (15 min, single use) plus optional Google.
 */
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { magicLink } from 'better-auth/plugins';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { dev } from '$app/env';
import { getRequestEvent } from '$app/server';
import type { RequestEvent } from '@sveltejs/kit';
import { getDb } from './db/index';
import * as schema from './db/schema';
import { getEnv } from './bindings';
import { sendMagicLink } from './email';
import { isDevToolsEnabled, missingAuthConfig } from './devtools';
import { betterAuthRateLimitStorage } from './rate-limit';
import { eq } from 'drizzle-orm';
import { BASE_LOCALE, isLocale, type Locale } from '#lib/i18n/resolve.ts';

/** The locale of the request being served (hooks.server.ts), English outside a request. */
function requestLocale(): Locale {
	try {
		return getRequestEvent().locals.locale ?? BASE_LOCALE;
	} catch {
		return BASE_LOCALE;
	}
}

/** A known user's saved language, else the language of the page they signed in from. */
async function recipientLocale(email: string): Promise<Locale> {
	try {
		const row = await getDb()
			.select({ locale: schema.user.locale })
			.from(schema.user)
			.where(eq(schema.user.email, email.toLowerCase()))
			.get();
		if (isLocale(row?.locale)) return row.locale;
	} catch {
		// Fall back to the request's language.
	}
	return requestLocale();
}

export const SESSION_MAX_AGE_S = 60 * 60 * 24 * 30;
export const MAGIC_LINK_TTL_S = 15 * 60;

export function isGoogleEnabled(env: Env = getEnv()): boolean {
	return Boolean(env?.GOOGLE_CLIENT_ID && env?.GOOGLE_CLIENT_SECRET);
}

/** BETTER_AUTH_SECRET, or a fixed dev-only fallback in `vite dev`. Throws when missing in production. */
export function authSecret(env: Pick<Env, 'BETTER_AUTH_SECRET'> | undefined = getEnv()): string {
	const secret =
		env?.BETTER_AUTH_SECRET || (dev ? 'pacecard-dev-only-secret-change-me-0123456789' : '');
	if (!secret) throw new Error('BETTER_AUTH_SECRET is not set');
	return secret;
}

export function createAuth(origin: string) {
	const env = getEnv();
	const missing = missingAuthConfig(env, dev);
	if (missing.length) throw new Error(`Auth is misconfigured: ${missing.join(', ')} not set`);
	const secret = authSecret(env);
	const baseURL = env?.BETTER_AUTH_URL || origin;
	const db = getDb();
	const secure = baseURL.startsWith('https://');

	return betterAuth({
		appName: 'Pacecard',
		baseURL,
		secret,
		trustedOrigins: [new URL(baseURL).origin],
		database: drizzleAdapter(db, { provider: 'sqlite', schema }),
		user: {
			additionalFields: {
				isAdmin: { type: 'boolean', defaultValue: false, input: false },
				locale: { type: 'string', required: false, input: false }
			}
		},
		// New accounts keep the language of the page they signed up on, so emails sent later (cron,
		// no visitor) are in that language. /account changes it.
		databaseHooks: {
			user: {
				create: {
					before: (user) => Promise.resolve({ data: { ...user, locale: requestLocale() } })
				}
			}
		},
		session: {
			expiresIn: SESSION_MAX_AGE_S,
			// Rolling: the expiry is pushed out when the session is used and older than a day.
			updateAge: 60 * 60 * 24
		},
		// Better Auth's limiter is on in production (magic-link verify: 5/min per IP), counted in D1
		// (`rate_limit`) so every isolate shares the limits. The e2e server (dev gate open) turns it
		// off: all parallel test workers share one IP against one server.
		rateLimit: {
			enabled: !isDevToolsEnabled(dev, env),
			customStorage: betterAuthRateLimitStorage(db)
		},
		advanced: {
			// Behind Cloudflare the client IP is cf-connecting-ip; without it every visitor would
			// share one rate-limit bucket.
			ipAddress: { ipAddressHeaders: ['cf-connecting-ip', 'x-forwarded-for'] },
			useSecureCookies: secure,
			defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', secure }
		},
		socialProviders: isGoogleEnabled(env)
			? {
					google: {
						clientId: env.GOOGLE_CLIENT_ID!,
						clientSecret: env.GOOGLE_CLIENT_SECRET!
					}
				}
			: {},
		plugins: [
			magicLink({
				expiresIn: MAGIC_LINK_TTL_S,
				sendMagicLink: async ({ email, url }) => {
					await sendMagicLink(email, url, env, { isDev: dev }, await recipientLocale(email));
				}
			}),
			sveltekitCookies(getRequestEvent)
		]
	});
}

export type Auth = ReturnType<typeof createAuth>;

const perRequest = new WeakMap<Request, Auth>();

/** One auth instance per request. */
export function getAuth(event: Pick<RequestEvent, 'request' | 'url'>): Auth {
	let a = perRequest.get(event.request);
	if (!a) {
		a = createAuth(event.url.origin);
		perRequest.set(event.request, a);
	}
	return a;
}
