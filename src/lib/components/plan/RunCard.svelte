<script lang="ts">
	import { formatKm, formatPace } from '#lib/format.ts';
	import type { FullPlanData } from '#lib/server/plans.ts';

	let { data }: { data: FullPlanData } = $props();

	const run = $derived(data.plan.run);
	const km = (m: number) => Math.round(m / 1000);
</script>

<div class="rounded-[20px] border border-line bg-card p-4" data-testid="run-card">
	<div class="flex items-baseline justify-between">
		<span class="text-[11px] font-bold tracking-[0.06em] uppercase">
			Run · {formatKm(data.distances.runM)} km
		</span>
		<span class="text-xs text-muted">avg {formatPace(run.avgPaceSPerKm)} /km</span>
	</div>
	<div class="mt-2.5 grid grid-cols-3 gap-1.5">
		{#each run.blocks as b, i (i)}
			{@const last = i === run.blocks.length - 1}
			<div
				data-testid="run-block"
				class="rounded-xl p-2.5 {last ? 'bg-ink text-white' : 'bg-ground'}"
			>
				<div class="text-[11px] {last ? 'text-[#C9CCD3]' : 'text-muted'}">
					km {km(b.startM)}–{km(b.endM)}
				</div>
				<div class="num text-2xl font-extrabold">{formatPace(b.paceSPerKm)}</div>
				<div class="text-[11px] {last ? 'text-[#C9CCD3]' : 'text-muted'}">{b.label}</div>
			</div>
		{/each}
	</div>
</div>
