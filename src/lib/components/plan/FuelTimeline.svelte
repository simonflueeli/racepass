<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import type { FuelItem } from '#lib/engine-client.ts';
	import { fuelTimeLabel } from '#lib/plan-format.ts';
	import { fuelNote, fuelWhat } from '#lib/i18n/engine-text.ts';

	let { items, bikeStartS }: { items: FuelItem[]; bikeStartS: number } = $props();

	const phases = $derived([
		{ leg: 'pre', title: m.fuel_race_morning(), color: 'text-muted' },
		{ leg: 'bike', title: m.leg_bike(), color: 'text-accent-dark' },
		{ leg: 'run', title: m.leg_run(), color: '' }
	] as const);

	const grams = (i: FuelItem) => (i.carbsG > 0 ? `${i.carbsG} g` : '—');
	// "km 6 · note" -> keep the full note; the engine already puts the km first on the bike.
</script>

<div class="rounded-[20px] border border-line bg-card px-4 pt-1 pb-3" data-testid="fuel-timeline">
	{#each phases as phase (phase.leg)}
		{@const rows = items.filter((i) => i.leg === phase.leg)}
		{#if rows.length}
			<div
				class="pt-3.5 pb-1 pl-20 text-[11px] font-bold tracking-[0.08em] uppercase {phase.color}"
			>
				{phase.title}
			</div>
			{#each rows as item, idx (idx)}
				<div
					class="grid min-h-11 grid-cols-[52px_18px_1fr_auto] items-center gap-x-2.5 {item.aidStation
						? '-mx-2 my-0.5 rounded-[10px] bg-[#FFF1EA] px-2'
						: ''}"
					data-testid="fuel-row"
					data-leg={item.leg}
					data-aid={item.aidStation}
					data-carbs={item.carbsG}
					data-at-m={item.atM ?? ''}
				>
					<span class="text-right num text-[17px] font-extrabold">
						{fuelTimeLabel(item, bikeStartS)}
					</span>
					{#if item.aidStation}
						<span class="h-3.5 w-3.5 justify-self-center rounded bg-ink" data-marker="aid"></span>
					{:else if item.carbsG > 0 && phase.leg !== 'pre'}
						<span
							class="h-3 w-3 justify-self-center rounded-full {phase.leg === 'bike'
								? 'bg-accent'
								: 'bg-ink'}"
							data-marker="eat"
						></span>
					{:else}
						<span
							class="h-3 w-3 justify-self-center rounded-full border-2 bg-white {phase.leg ===
							'bike'
								? 'border-accent'
								: phase.leg === 'run'
									? 'border-ink'
									: 'border-[#B9B9B0]'}"
							data-marker="drink"
						></span>
					{/if}
					<span class="text-sm leading-tight">
						{#if item.aidStation}<b>{fuelWhat(item)}</b>{:else}{fuelWhat(item)}{/if}
						{#if item.note}<small class="block text-[11px] text-muted">{fuelNote(item)}</small>{/if}
					</span>
					<span class="num text-[15px] font-extrabold">{grams(item)}</span>
				</div>
			{/each}
		{/if}
	{/each}
</div>
