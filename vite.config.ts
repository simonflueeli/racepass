import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter(),
			// SvelteKit adds nonces (dynamic pages) or hashes (prerendered pages, via <meta>) for its own
			// inline scripts and styles. No Stripe JS (Checkout is a redirect) and no Google JS (sign-in
			// is a redirect). Fonts come from Google Fonts (app.html). Same-origin service worker and
			// manifest are allowed. `frame-ancestors` is sent as a header (hooks.server.ts / _headers):
			// it is ignored in the meta tag of prerendered pages.
			csp: {
				mode: 'auto',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self', 'https://fonts.googleapis.com'],
					// Inline style="" attributes (app.html wrapper, Svelte output). Attributes only; no <style>.
					'style-src-attr': ['unsafe-inline'],
					'font-src': ['self', 'data:', 'https://fonts.gstatic.com'],
					'img-src': ['self', 'data:', 'blob:'],
					'connect-src': ['self'],
					'worker-src': ['self'],
					'manifest-src': ['self'],
					'object-src': ['none'],
					'base-uri': ['self'],
					'form-action': ['self', 'https://accounts.google.com']
				}
			}
		})
	],
	// Better Auth's SvelteKit helper imports @sveltejs/kit; if Vite pre-bundles it separately, thrown
	// redirect()/error() objects stop being recognised in `vite dev` (500s instead of redirects).
	ssr: { optimizeDeps: { exclude: ['@sveltejs/kit'] } },
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
