<script lang="ts">
	import type { Snippet } from 'svelte';

	/** `wide` lifts the 480 px phone column from 1024 px up (desktop layouts). */
	let { children, wide = false }: { children: Snippet; wide?: boolean } = $props();
</script>

<div
	class="app-shell mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-ground text-ink {wide
		? 'lg:max-w-[1200px]'
		: ''}"
>
	{@render children()}
</div>

<style>
	.app-shell :global(:focus-visible) {
		outline: 2px solid #0e1116;
		outline-offset: 2px;
	}
</style>
