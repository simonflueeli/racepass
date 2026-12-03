<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import BikeProfile from '#lib/components/plan/BikeProfile.svelte';
	import { sectionKm, sectionTarget, sectionTerrain } from '#lib/plan-format.ts';
	import { formatDecimal, formatKm } from '#lib/format.ts';
	import { bikeCue } from '#lib/i18n/engine-text.ts';
	import type { FullPlanData } from '#lib/server/plans.ts';

	let { data }: { data: FullPlanData } = $props();

	const bike = $derived(data.plan.bike);
	const loop1 = $derived(bike.sections.filter((s) => s.loop === 1));
	const toM = $derived(loop1.length ? loop1[loop1.length - 1].endM : data.course.distanceM);
	const stats = $derived(
		[
			bike.npW !== null ? `NP ${Math.round(bike.npW)} W` : '',
			bike.intensityFactor !== null ? `IF ${formatDecimal(bike.intensityFactor, 2)}` : '',
			`${formatDecimal(bike.avgKmh, 1)} km/h`
		]
			.filter(Boolean)
			.join(' · ')
	);
</script>

<div class="rounded-[20px] border border-line bg-card p-4" data-testid="bike-card">
	<div class="flex items-baseline justify-between gap-2">
		<span class="text-[11px] font-bold tracking-[0.06em] text-accent-dark uppercase">
			{m.leg_bike()} · {formatKm(data.distances.bikeM, 0)} km
		</span>
		<span class="text-xs text-muted">{stats}</span>
	</div>
	<div class="mt-1 num text-[40px] font-extrabold" data-testid="bike-avg">
		{#if bike.avgW !== null}
			<span data-testid="bike-avg-w">{Math.round(bike.avgW)}</span> W
			<span class="text-base font-normal text-muted">{m.plan_average()}</span>
		{:else}
			{formatDecimal(bike.avgKmh, 1)} km/h
			<span class="text-base font-normal text-muted">{m.plan_average()}</span>
		{/if}
	</div>
	<div class="mt-2">
		<BikeProfile
			profile={data.course.profile}
			fromM={0}
			{toM}
			sections={loop1}
			height={70}
			label={m.plan_profile_loop1()}
		/>
	</div>
	<div class="mt-2">
		{#each loop1 as s (s.sectionIndex)}
			{@const target = sectionTarget(s)}
			<div
				class="flex items-center justify-between gap-3 border-t border-line-soft py-2.5 text-[13px]"
				data-testid="section-row"
			>
				<span class="min-w-0">
					<b>{sectionKm(s)}</b> · {sectionTerrain(s)}
					<span class="block text-xs text-muted">{bikeCue(s)}</span>
				</span>
				<span
					class="shrink-0 num text-lg font-extrabold {target.kind === 'cap'
						? 'text-accent-dark'
						: ''}"
				>
					{target.text}
				</span>
			</div>
		{/each}
		{#if data.course.loops > 1}
			<div
				class="flex items-center justify-between border-t border-line-soft py-2.5 text-[13px]"
				data-testid="loop-note"
			>
				<span><b>{m.plan_loop({ n: 2 })}</b> · {m.plan_same_targets()}</span>
				{#if data.athlete.hasPower}<span class="text-xs text-muted">{m.plan_hr_drift()}</span>{/if}
			</div>
		{/if}
	</div>
</div>
