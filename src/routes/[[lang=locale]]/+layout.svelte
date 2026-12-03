<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { building } from '$app/env';
	import { PUBLIC_SITE_ORIGIN } from '#lib/site.ts';
	import {
		BASE_LOCALE,
		LOCALES,
		delocalizePath,
		type Locale,
		type MarketingPath
	} from '#lib/i18n/index.ts';
	import { rememberLocale } from '#lib/i18n/cookie.ts';
	import { localizedHref } from '#lib/i18n/href.ts';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	const path = $derived(delocalizePath(page.url.pathname) as MarketingPath);
	// hreflang/canonical need absolute URLs; the prerendered HTML has no real origin to take.
	const origin = $derived(building ? PUBLIC_SITE_ORIGIN : page.url.origin);
	const alternate = (l: Locale) => new URL(localizedHref(path, l), origin).href;

	// Visiting a German page counts as choosing German: the app (no locale in its URLs) follows.
	onMount(() => {
		if (data.locale !== BASE_LOCALE) rememberLocale(data.locale);
	});
</script>

<svelte:head>
	<link rel="canonical" href={alternate(data.locale)} />
	{#each LOCALES as l (l)}
		<link rel="alternate" hreflang={l} href={alternate(l)} />
	{/each}
	<link rel="alternate" hreflang="x-default" href={alternate(BASE_LOCALE)} />
</svelte:head>

<!-- Full page loads out of the static pages: the app then starts from the server's locale. -->
<div data-sveltekit-reload style="display: contents">
	{@render children()}
</div>
