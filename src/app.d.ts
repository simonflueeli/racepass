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
		/** "1" exposes /api/dev/outbox. Local dev and e2e only; never set in production. */
		ENABLE_DEV_OUTBOX?: string;
	}

	interface SessionUser {
		id: string;
		email: string;
		name: string;
		isAdmin: boolean;
	}

	namespace App {
		interface Locals {
			user: SessionUser | null;
			session: { id: string; expiresAt: Date } | null;
		}
		// interface Error {}
		// interface PageData {}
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
