<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
</script>

<!-- Decorative, blurred placeholder of the paid plan. Contains no real numbers. -->
<section class="flex flex-col gap-2.5 px-4 pt-5" aria-label={m.teaser_aria()}>
	{#each [{ tag: m.teaser_bike(), rows: [m.teaser_flat(), m.teaser_climb( { n: 1 } ), m.teaser_descent(), m.teaser_climb( { n: 2 } )] }, { tag: m.race_fuel_plan(), rows: [m.teaser_before(), m.teaser_bike_every(), m.teaser_run_every()] }] as card (card.tag)}
		<div class="relative overflow-hidden rounded-[20px] border border-line bg-card p-4">
			<div class="pointer-events-none blur-[5px] select-none" aria-hidden="true">
				<div class="text-[11px] font-bold tracking-[0.06em] text-accent-dark uppercase">
					{card.tag}
				</div>
				{#each card.rows as row (row)}
					<div
						class="flex items-center justify-between border-t border-line-soft py-2.5 text-[13px]"
					>
						<span><b>{row}</b></span>
						<span class="num text-lg font-extrabold">000 W</span>
					</div>
				{/each}
			</div>
			<div class="absolute inset-0 flex items-center justify-center gap-2 bg-white/40">
				<svg
					width="18"
					height="18"
					viewBox="0 0 24 24"
					aria-hidden="true"
					fill="none"
					stroke="#0E1116"
					stroke-width="2.2"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
				</svg>
				<span class="rounded-md bg-ink px-2 py-1 text-xs font-bold text-white">
					{card.tag} · Race Pass
				</span>
			</div>
		</div>
	{/each}
</section>
