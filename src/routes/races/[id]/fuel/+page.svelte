<script lang="ts">
	import { resolve } from '$app/paths';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import FuelTiles from '#lib/components/plan/FuelTiles.svelte';
	import FuelTimeline from '#lib/components/plan/FuelTimeline.svelte';
	import LockedPlan from '#lib/components/plan/LockedPlan.svelte';
	import PlanTabs from '#lib/components/plan/PlanTabs.svelte';
	import { bikeStartS } from '#lib/plan-format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const sweat = $derived(!data.locked ? data.athlete.sweatLPerH.toFixed(1) : '');
</script>

<svelte:head><title>Fuel plan · {data.race.name} · Pacecard</title></svelte:head>

{#if data.locked}
	<LockedPlan {data} what="fuel plan" />
{:else}
	<div class="min-h-dvh bg-ground">
		<PlanTabs raceId={data.race.id} active="fuel" />
		<AppShell>
			<div class="lg:hidden">
				<AppHeader
					backHref={resolve('/races/[id]/plan', { id: data.race.id })}
					backLabel="Back to race plan"
				/>
			</div>

			<div class="px-6 pt-3 lg:pt-8">
				<h1 class="num text-[44px] leading-[0.95] font-extrabold uppercase">Fuel plan</h1>
				<p class="mt-2 text-sm text-muted">Timed to your splits and the aid stations on course.</p>
			</div>

			<div class="px-4 pt-4"><FuelTiles fuel={data.plan.fuel} /></div>

			<div class="mx-4 mt-3.5">
				<FuelTimeline items={data.plan.fuel.items} bikeStartS={bikeStartS(data.plan)} />
			</div>

			<p class="mx-6 mt-3 text-xs leading-[1.45] text-muted" data-testid="fuel-safety">
				Test this in a long brick session first. Don't drink more than you sweat: your sweat rate is
				about {sweat} L per hour, and this plan stays at or below it.
			</p>

			<div class="mt-auto px-4 pt-3 pb-7">
				<button
					type="button"
					disabled
					class="flex h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-accent text-[15px] font-bold text-ink disabled:opacity-50"
				>
					Print top-tube sticker <span class="text-[11px] font-medium">· Coming soon</span>
				</button>
			</div>
		</AppShell>
	</div>
{/if}
