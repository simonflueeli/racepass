<script lang="ts">
	import type { Snippet } from 'svelte';

	let { children }: { children: Snippet } = $props();
</script>

<div class="app-shell mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-ground text-ink">
	{@render children()}
</div>

<style>
	.app-shell :global(:focus-visible) {
		outline: 2px solid #0e1116;
		outline-offset: 2px;
	}
</style>
