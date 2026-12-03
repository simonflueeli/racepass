<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import type { RacePlan } from '#lib/engine-client.ts';

	let { fuel }: { fuel: RacePlan['fuel'] } = $props();

	const tiles = $derived([
		{ id: 'carbs', value: fuel.carbsGPerH, unit: 'g', label: m.fuel_tile_carbs(), dark: true },
		{ id: 'fluid', value: fuel.fluidMlPerH, unit: 'ml', label: m.fuel_tile_fluid(), dark: false },
		{ id: 'sodium', value: fuel.sodiumMgPerH, unit: 'mg', label: m.fuel_tile_sodium(), dark: false }
	]);
</script>

<div class="grid grid-cols-3 gap-2" data-testid="fuel-tiles">
	{#each tiles as t (t.id)}
		<div
			class="rounded-2xl p-3 {t.dark ? 'bg-ink text-white' : 'border border-line bg-card'}"
			data-testid="fuel-tile-{t.id}"
		>
			<div class="num text-[30px] leading-none font-extrabold">
				{Math.round(t.value)}<span class="text-sm"> {t.unit}</span>
			</div>
			<div class="mt-1 text-[11px] {t.dark ? 'text-[#C9CCD3]' : 'text-muted'}">{t.label}</div>
		</div>
	{/each}
</div>
