<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import type { Snippet } from 'svelte';

	let {
		label = '',
		backHref,
		backLabel = m.back(),
		right
	}: {
		label?: string;
		/** Shows a back arrow instead of the logo. */
		backHref?: string;
		backLabel?: string;
		right?: Snippet;
	} = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- callers pass an already resolved path -->
{#if backHref}
	<header class="flex items-center justify-between px-4 pt-3.5 pb-1">
		<a
			href={backHref}
			aria-label={backLabel}
			class="flex h-11 w-11 items-center justify-center rounded-xl"
		>
			<svg
				width="22"
				height="22"
				viewBox="0 0 24 24"
				aria-hidden="true"
				fill="none"
				stroke="#0E1116"
				stroke-width="2.2"
				stroke-linecap="round"
				stroke-linejoin="round"
			>
				<path d="M15 6l-6 6 6 6" />
			</svg>
		</a>
		{#if right}{@render right()}{:else}
			<span class="pr-2 text-xs font-semibold text-muted">{label}</span>
		{/if}
	</header>
{:else}
	<header class="flex items-center justify-between px-6 pt-5 pb-2">
		<div class="flex items-center gap-2">
			<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
				<rect x="2" y="5" width="20" height="14" rx="3" fill="#0E1116" /><path
					d="M6 15l3-6 3 4 2-2 4 4"
					stroke="#FF5A1F"
					stroke-width="2"
					fill="none"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			</svg>
			<span class="text-base font-bold tracking-tight">Pacecard</span>
		</div>
		<span class="text-xs font-semibold text-muted">{label}</span>
	</header>
{/if}
