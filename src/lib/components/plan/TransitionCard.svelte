<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import { formatDuration, formatPace } from '#lib/format.ts';
	import type { FullPlanData } from '#lib/server/plans.ts';

	let { data }: { data: FullPlanData } = $props();
</script>

<div
	class="grid grid-cols-3 rounded-[20px] border border-line bg-card px-4 py-3.5"
	data-testid="swim-card"
>
	<div>
		<div class="text-[11px] font-bold tracking-[0.06em] text-[#2457E6] uppercase">
			{m.leg_swim()}
		</div>
		<div class="num text-xl font-extrabold">{formatPace(data.plan.swim.paceSPer100m)} /100 m</div>
	</div>
	<div>
		<div class="text-[11px] font-bold tracking-[0.06em] text-muted uppercase">T1</div>
		<div class="num text-xl font-extrabold">{formatDuration(data.plan.t1S, 'ms')}</div>
	</div>
	<div>
		<div class="text-[11px] font-bold tracking-[0.06em] text-muted uppercase">T2</div>
		<div class="num text-xl font-extrabold">{formatDuration(data.plan.t2S, 'ms')}</div>
	</div>
</div>
