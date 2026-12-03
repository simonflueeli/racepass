import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import type { Plugin } from 'vite';
import { paraglideVitePlugin } from '@inlang/paraglide-js';

/**
 * Hashed client chunks that hold only the lazily loaded .FIT decoder (`@garmin/fitsdk` +
 * `src/lib/review/fit-decode.ts`, ~64 KB gzip). The client build records their paths; the service
 * worker build reads them from `virtual:pacecard-lazy-chunks` so the worker leaves them out of the
 * install precache and caches them on first use instead (`#lib/sw/policy.ts`, `precachePlan`).
 */
function lazyChunks(): Plugin {
	const VIRTUAL = 'virtual:pacecard-lazy-chunks';
	const lazy: string[] = [];
	const isFitModule = (id: string) => {
		const p = id.replace(/\\/g, '/');
		return (
			p.includes('/node_modules/@garmin/fitsdk/') || p.endsWith('/src/lib/review/fit-decode.ts')
		);
	};
	return {
		name: 'pacecard-lazy-chunks',
		resolveId(id) {
			return id === VIRTUAL ? `\0${VIRTUAL}` : undefined;
		},
		load(id) {
			return id === `\0${VIRTUAL}` ? `export default ${JSON.stringify(lazy)};` : undefined;
		},
		generateBundle(_, bundle) {
			if (this.environment?.name !== 'client') return;
			for (const out of Object.values(bundle)) {
				if (out.type !== 'chunk' || !out.moduleIds.length) continue;
				if (out.moduleIds.every(isFitModule)) lazy.push(`/${out.fileName}`);
			}
		}
	};
}

export default defineConfig({
	plugins: [
		// Compiles messages/{en,de}.json into tree-shakable message functions (src/lib/paraglide,
		// generated, not committed). Locale detection is ours (#lib/i18n): only the
		// `globalVariable` strategy is compiled in, and getLocale is overwritten at startup.
		paraglideVitePlugin({
			project: './project.inlang',
			outdir: './src/lib/paraglide',
			strategy: ['globalVariable', 'baseLocale'],
			outputStructure: 'message-modules',
			emitTsDeclarations: true
		}),
		lazyChunks(),
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter(),
			// The German marketing pages (/de, /de/privacy, /de/terms) are reached only through the
			// language switch and hreflang links: list them so they are always prerendered.
			prerender: { entries: ['*', '/de', '/de/privacy', '/de/terms'] },
			// SvelteKit adds nonces (dynamic pages) or hashes (prerendered pages, via <meta>) for its own
			// inline scripts and styles. No Stripe JS (Checkout is a redirect) and no Google JS (sign-in
			// is a redirect). Fonts are self-hosted. Same-origin service worker and
			// manifest are allowed. `frame-ancestors` is sent as a header (hooks.server.ts / _headers):
			// it is ignored in the meta tag of prerendered pages.
			csp: {
				mode: 'auto',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self'],
					// Inline style="" attributes (app.html wrapper, Svelte output). Attributes only; no <style>.
					'style-src-attr': ['unsafe-inline'],
					'font-src': ['self'],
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
