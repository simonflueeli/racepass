<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		href,
		disabled = false,
		arrow = false,
		onclick,
		children
	}: {
		href?: string;
		disabled?: boolean;
		arrow?: boolean;
		onclick?: () => void;
		children: Snippet;
	} = $props();

	const cls =
		'flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-accent text-base font-bold text-ink no-underline disabled:cursor-not-allowed disabled:opacity-40';
</script>

{#snippet content()}
	{@render children()}
	{#if arrow}
		<svg
			width="18"
			height="18"
			viewBox="0 0 24 24"
			aria-hidden="true"
			fill="none"
			stroke="#0E1116"
			stroke-width="2.4"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			<path d="M5 12h14M13 6l6 6-6 6" />
		</svg>
	{/if}
{/snippet}

{#if href}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve (callers pass a resolved path) -->
	<a {href} class={cls}>{@render content()}</a>
{:else}
	<button type="button" class={cls} {disabled} {onclick}>{@render content()}</button>
{/if}
