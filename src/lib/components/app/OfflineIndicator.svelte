<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import { onMount } from 'svelte';

	// Shown on the race pages the service worker keeps for offline use. Starts hidden on the
	// server render and follows navigator.onLine in the browser.
	let offline = $state(false);

	onMount(() => {
		const update = () => (offline = !navigator.onLine);
		update();
		addEventListener('online', update);
		addEventListener('offline', update);
		return () => {
			removeEventListener('online', update);
			removeEventListener('offline', update);
		};
	});
</script>

{#if offline}
	<div
		aria-live="polite"
		data-testid="offline-indicator"
		class="pointer-events-none fixed top-2 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-white shadow-md"
	>
		<span class="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-accent align-middle"
		></span>{m.offline_indicator()}
	</div>
{/if}
