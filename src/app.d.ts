// See https://svelte.dev/docs/kit/types#app.d.ts
// Platform bindings come from `wrangler types` (worker-configuration.d.ts, interface Env).
declare global {
	namespace Cloudflare {
		// eslint-disable-next-line @typescript-eslint/no-empty-object-type
		interface Env extends OptionalEnv {}
	}
	// eslint-disable-next-line @typescript-eslint/no-empty-object-type
	interface Env extends OptionalEnv {}

	/** Secrets and optional vars (set in .dev.vars locally, `wrangler secret put` in production). */
	interface OptionalEnv {
		BETTER_AUTH_SECRET?: string;
		BETTER_AUTH_URL?: string;
		RESEND_API_KEY?: string;
		EMAIL_FROM?: string;
		GOOGLE_CLIENT_ID?: string;
		GOOGLE_CLIENT_SECRET?: string;
		/**
		 * "1" opens the dev tools gate: /api/dev/outbox, and the test checkout (/dev/checkout) when
		 * STRIPE_SECRET_KEY is not set. Local dev and e2e only; never set in production.
		 */
		ENABLE_DEV_OUTBOX?: string;
		/**
		 * User-Agent for MET Norway weather requests (their terms: identify the app with a contact,
		 * e.g. "Pacecard/1.0 https://pacecard.app"). Default: "Pacecard/1.0 https://<BETTER_AUTH_URL host>".
		 * Never a personal email address.
		 */
		WEATHER_USER_AGENT?: string;
		/** Stripe secret key (sk_live_… / sk_test_…). Without it, payments are off (503). */
		STRIPE_SECRET_KEY?: string;
		/** Signing secret of the webhook endpoint (whsec_…). */
		STRIPE_WEBHOOK_SECRET?: string;
		/** Price id of the Race Pass in EUR (one-time, tax inclusive). */
		STRIPE_PRICE_RACE_PASS?: string;
		/** Price id of the Season Pass in EUR (one-time, tax inclusive). */
		STRIPE_PRICE_SEASON_PASS?: string;
		/** Race Pass price id in CHF. Unset: CHF buyers are charged the EUR price. */
		STRIPE_PRICE_RACE_PASS_CHF?: string;
		/** Season Pass price id in CHF. Unset: CHF buyers are charged the EUR price. */
		STRIPE_PRICE_SEASON_PASS_CHF?: string;
	}

	interface SessionUser {
		id: string;
		email: string;
		name: string;
		isAdmin: boolean;
		/** Saved UI/email language; null = never chosen. */
		locale: import('#lib/i18n/resolve.ts').Locale | null;
	}

	namespace App {
		interface Locals {
			user: SessionUser | null;
			session: { id: string; expiresAt: Date } | null;
			/**
			 * Locale of this response (hooks.server.ts, `resolveLocale`). The public cheer page
			 * replaces it with the athlete's locale in its load.
			 */
			locale: import('#lib/i18n/resolve.ts').Locale;
		}
		interface Error {
			message: string;
			/** Short id shown to the user and written to the log (see #lib/error-log.ts). */
			errorId?: string;
		}
		interface PageData {
			/** Locale the page renders in (root layout; marketing and cheer pages override it). */
			locale: import('#lib/i18n/resolve.ts').Locale;
		}
		// interface PageState {}
		interface Platform {
			env: Env;
			ctx: ExecutionContext;
			caches: CacheStorage;
			cf?: IncomingRequestCfProperties;
		}
	}
}

export {};
