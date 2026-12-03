<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import { resolve } from '$app/paths';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import PredictionSummary from '#lib/components/app/PredictionSummary.svelte';
	import BikeCard from '#lib/components/plan/BikeCard.svelte';
	import CheerControl from '#lib/components/plan/CheerControl.svelte';
	import DesktopPlan from '#lib/components/plan/DesktopPlan.svelte';
	import LockedPlan from '#lib/components/plan/LockedPlan.svelte';
	import PlanTabs from '#lib/components/plan/PlanTabs.svelte';
	import RunCard from '#lib/components/plan/RunCard.svelte';
	import TransitionCard from '#lib/components/plan/TransitionCard.svelte';
	import WeatherCard from '#lib/components/plan/WeatherCard.svelte';
	import { formatDate } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{m.race_plan()} · {data.race.name} · Pacecard</title></svelte:head>

{#if data.locked}
	<LockedPlan {data} what="race plan" />
{:else}
	<!-- Phone layout -->
	<div class="lg:hidden" data-testid="plan-mobile">
		<AppShell>
			<AppHeader
				backHref={resolve('/races/[id]', { id: data.race.id })}
				backLabel={m.back_to_race()}
			>
				{#snippet right()}
					<span
						class="rounded-md bg-ink px-2 py-[5px] text-[11px] font-bold tracking-[0.08em] text-white"
					>
						RACE PASS
					</span>
				{/snippet}
			</AppHeader>

			<PredictionSummary
				prediction={data.plan}
				raceLine={[data.race.name, formatDate(data.race.date, false)].filter(Boolean).join(' · ')}
			/>
			{#if data.weather}
				<WeatherCard view={data.weather} class="mx-4 mt-4" />
			{/if}

			<section class="flex flex-col gap-2.5 px-4 pt-4" aria-label={m.plan_by_leg()}>
				<BikeCard {data} />
				<RunCard {data} />
				<TransitionCard {data} />
			</section>

			<div class="px-4 pt-3.5">
				<a
					href={resolve('/races/[id]/export', { id: data.race.id })}
					class="flex h-12 items-center justify-center rounded-2xl border border-line bg-card text-sm font-semibold no-underline"
				>
					{m.plan_export_all()}
				</a>
			</div>

			<div class="mt-auto grid grid-cols-2 gap-2 px-4 pt-2 pb-7">
				<a
					href={resolve('/races/[id]/fuel', { id: data.race.id })}
					class="flex h-[54px] items-center justify-center rounded-2xl bg-accent text-[15px] font-bold text-ink no-underline"
				>
					{m.race_fuel_plan()}
				</a>
				<CheerControl
					raceId={data.race.id}
					cheer={data.cheer}
					mode="dialog"
					class="flex h-[54px] items-center justify-center rounded-2xl bg-ink px-2 text-[15px] leading-tight font-bold text-white"
				/>
			</div>
		</AppShell>
	</div>

	<!-- Desktop layout -->
	<div class="hidden min-h-dvh bg-ground text-ink lg:block">
		<PlanTabs raceId={data.race.id} active="plan" />
		{#if data.weather}
			<div class="mx-auto max-w-[1376px] px-8 pt-6">
				<WeatherCard view={data.weather} />
			</div>
		{/if}
		<DesktopPlan {data} cheer={data.cheer} />
	</div>
{/if}
