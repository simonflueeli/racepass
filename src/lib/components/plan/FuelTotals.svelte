<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import type { FuelItem } from '#lib/engine-client.ts';
	import { fuelTotals } from '#lib/plan-format.ts';

	let { items }: { items: FuelItem[] } = $props();

	const totals = $derived(fuelTotals(items));
	const rows = $derived([
		{ id: 'pre', title: m.fuel_race_morning(), color: 'text-muted' },
		{ id: 'bike', title: m.leg_bike(), color: 'text-accent-dark' },
		{ id: 'run', title: m.leg_run(), color: '' },
		{ id: 'all', title: m.fuel_race_total(), color: '' }
	] as const);
	const th = 'pb-2 text-right text-[11px] font-semibold text-muted';
	const num = 'py-2.5 text-right num text-[17px] font-extrabold';
	const val = (n: number, unit: string) => (n > 0 ? `${Math.round(n)}${unit}` : '—');
</script>

<div
	class="rounded-[20px] border border-line bg-card px-[18px] pt-4 pb-3"
	data-testid="fuel-totals"
>
	<h2 class="text-[11px] font-bold tracking-[0.08em] uppercase">{m.fuel_totals()}</h2>
	<table class="mt-2 w-full border-collapse text-sm">
		<thead>
			<tr>
				<th scope="col" class="{th} !text-left">{m.fuel_th_leg()}</th>
				<th scope="col" class={th}>{m.fuel_th_carbs()}</th>
				<th scope="col" class={th}>{m.fuel_th_fluid()}</th>
				<th scope="col" class={th}>{m.fuel_th_caffeine()}</th>
			</tr>
		</thead>
		<tbody>
			{#each rows as r (r.id)}
				<tr class={r.id === 'all' ? 'border-t border-ink' : 'border-t border-line-soft'}>
					<th
						scope="row"
						class="py-2.5 text-left text-[11px] font-bold tracking-[0.07em] uppercase {r.color}"
					>
						{r.title}
					</th>
					<td class={num} data-total="{r.id}-carbs">{val(totals[r.id].carbsG, ' g')}</td>
					<td class={num}>{val(totals[r.id].fluidMl, ' ml')}</td>
					<td class={num}>{val(totals[r.id].caffeineMg, ' mg')}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
