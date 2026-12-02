// See https://svelte.dev/docs/kit/types#app.d.ts
// Platform bindings come from `wrangler types` (worker-configuration.d.ts, interface Env).
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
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
