/**
 * Cloudflare bindings and secrets. With adapter-cloudflare 8 there is no `event.platform`:
 * the Worker env comes from `cloudflare:workers` (in `vite dev` / `vite preview` the adapter backs
 * this with the wrangler platform proxy, so local D1/R2 and `.dev.vars` work the same way).
 * Keep this the only importer of `cloudflare:workers` so unit tests can avoid it.
 */
import { env } from 'cloudflare:workers';

export function getEnv(): Env {
	return env;
}
