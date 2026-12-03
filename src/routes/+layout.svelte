<script lang="ts">
	import './layout.css';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import interLatin from '#lib/assets/fonts/inter-latin.woff2?url';
	import archivoLatin from '#lib/assets/fonts/archivo-latin.woff2?url';
	import favicon from '#lib/assets/favicon.svg';
	import OfflineIndicator from '#lib/components/app/OfflineIndicator.svelte';
	import { browser } from '$app/env';
	import { clientLocale } from '#lib/i18n/client-locale.svelte.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// The browser renders messages in the page's locale (root layout data, overridden by the
	// marketing pages' URL and the cheer page's athlete locale). Set before the children render.
	if (browser) clientLocale.current = page.data.locale;
	$effect.pre(() => {
		clientLocale.current = page.data.locale;
		document.documentElement.lang = page.data.locale;
	});

	// The pages the service worker keeps for race day (see #lib/sw/policy.ts).
	const savedOffline = $derived(page.route.id?.startsWith('/races') ?? false);

	// Marks the page as interactive (all handlers attached). e2e tests wait for it after each full
	// page load; interacting earlier races hydration (inputs get re-set, clicks are dropped).
	onMount(() => {
		document.body.dataset.hydrated = 'true';
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<link rel="preload" as="font" type="font/woff2" href={interLatin} crossorigin="anonymous" />
	<link rel="preload" as="font" type="font/woff2" href={archivoLatin} crossorigin="anonymous" />
</svelte:head>

{#if savedOffline}<OfflineIndicator />{/if}
{@render children()}
