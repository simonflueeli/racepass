<script lang="ts">
	import type { Prediction } from '#lib/engine-client.ts';
	import SplitBar from '#lib/components/app/SplitBar.svelte';
	import { formatDuration, formatHM } from '#lib/format.ts';

	let { prediction: p, raceLine }: { prediction: Prediction; raceLine: string } = $props();
</script>

<section class="px-6 pt-1.5" aria-label="Predicted finish">
	<div class="text-[13px] font-semibold text-muted">{raceLine}</div>
	<div
		data-testid="finish-time"
		class="mt-2 num text-[92px] leading-[0.9] font-extrabold tracking-tight"
	>
		{formatDuration(p.totalS)}
	</div>
	<div class="mt-2.5 flex items-center gap-2 text-[13px]">
		<span class="font-semibold">Predicted finish</span>
		<span class="text-muted">· likely {formatHM(p.rangeS[0])} – {formatHM(p.rangeS[1])}</span>
	</div>

	<div class="mt-[18px]"><SplitBar prediction={p} /></div>
	<div class="mt-2.5 grid grid-cols-3">
		<div>
			<div class="text-[11px] font-bold tracking-[0.06em] text-[#2457E6] uppercase">Swim</div>
			<div class="num text-2xl font-extrabold">{formatDuration(p.swimS)}</div>
		</div>
		<div>
			<div class="text-[11px] font-bold tracking-[0.06em] text-accent-dark uppercase">Bike</div>
			<div class="num text-2xl font-extrabold">{formatDuration(p.bikeS)}</div>
		</div>
		<div>
			<div class="text-[11px] font-bold tracking-[0.06em] uppercase">Run</div>
			<div class="num text-2xl font-extrabold">{formatDuration(p.runS)}</div>
		</div>
	</div>
	<p class="mt-2 text-xs text-muted">
		T1 {formatDuration(p.t1S, 'ms')} · T2 {formatDuration(p.t2S, 'ms')}
	</p>
</section>
