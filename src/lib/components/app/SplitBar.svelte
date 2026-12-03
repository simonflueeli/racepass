<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import type { Prediction } from '#lib/engine-client.ts';
	import { formatDuration } from '#lib/format.ts';

	let { prediction }: { prediction: Prediction } = $props();

	const parts = $derived([
		{ s: prediction.swimS, color: '#2F6BFF' },
		{ s: prediction.t1S, color: '#B9B9B0' },
		{ s: prediction.bikeS, color: '#FF5A1F' },
		{ s: prediction.t2S, color: '#B9B9B0' },
		{ s: prediction.runS, color: '#0E1116' }
	]);
</script>

<div
	class="flex h-3.5 gap-0.5 overflow-hidden rounded"
	role="img"
	aria-label={m.split_aria({
		swim: formatDuration(prediction.swimS),
		bike: formatDuration(prediction.bikeS),
		run: formatDuration(prediction.runS)
	})}
>
	{#each parts as p, i (i)}
		<span style:flex="{p.s} 1 0" style:background={p.color} style:min-width="3px"></span>
	{/each}
</div>
