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
			prerender: {
				// Landing links to app routes that are not prerendered (login, plan flow).
				handleHttpError: ({ path, message }) => {
					if (path === '/login' || path.startsWith('/plan/')) return;
					throw new Error(message);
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
