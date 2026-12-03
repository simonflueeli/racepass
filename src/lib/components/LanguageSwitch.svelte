<script lang="ts">
	import { page } from '$app/state';
	import {
		LOCALES,
		LOCALE_NAMES,
		currentLocale,
		delocalizePath,
		m,
		type Locale,
		type MarketingPath
	} from '#lib/i18n/index.ts';
	import { rememberLocale } from '#lib/i18n/cookie.ts';
	import { resolve } from '$app/paths';
	import { langParam } from '#lib/i18n/href.ts';

	/** Light text on the dark footer, dark text in the header. */
	let { tone = 'dark' }: { tone?: 'dark' | 'light' } = $props();

	const path = $derived(delocalizePath(page.url.pathname) as MarketingPath);
	const active = $derived(currentLocale());

	function pick(locale: Locale) {
		rememberLocale(locale);
	}
</script>

<nav
	aria-label={m.lang_switch_label()}
	class="flex items-center gap-1"
	data-testid="language-switch"
>
	{#each LOCALES as locale (locale)}
		<a
			href={path === '/privacy'
				? resolve('/[[lang=locale]]/privacy', { lang: langParam(locale) })
				: path === '/terms'
					? resolve('/[[lang=locale]]/terms', { lang: langParam(locale) })
					: resolve('/[[lang=locale]]', { lang: langParam(locale) })}
			hreflang={locale}
			lang={locale}
			data-sveltekit-reload
			aria-current={locale === active ? 'true' : undefined}
			onclick={() => pick(locale)}
			class={[
				'inline-flex min-h-11 items-center rounded-lg px-2 text-[13px]',
				locale === active ? 'font-bold' : 'underline-offset-2 hover:underline',
				tone === 'light' ? 'text-[#C9CCD3] hover:text-white' : 'text-ink',
				locale === active && tone === 'light' && 'text-white'
			]}
		>
			{LOCALE_NAMES[locale]}
		</a>
	{/each}
</nav>
