<script lang="ts">
	import { resolve } from '$app/paths';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import Cta from '#lib/components/app/Cta.svelte';
	import RacePassPrice from '#lib/components/app/RacePassPrice.svelte';
	import LockedTeaser from '#lib/components/app/LockedTeaser.svelte';
	import type { Snippet } from 'svelte';
	import type { LockedPlanData } from '#lib/server/plans.ts';
	import { formatDuration } from '#lib/format.ts';

	let {
		data,
		what,
		children
	}: {
		data: LockedPlanData;
		what: 'race plan' | 'fuel plan' | 'race review';
		children?: Snippet;
	} = $props();
</script>

<AppShell>
	<AppHeader backHref={resolve('/races/[id]', { id: data.race.id })} backLabel="Back to race" />
	<section class="px-6 pt-2" data-testid="plan-locked">
		<h1 class="num text-[44px] leading-[0.95] font-extrabold uppercase">Your {what}</h1>
		<p class="mt-2 text-sm text-muted">
			{data.race.name} · predicted finish {formatDuration(data.prediction.totalS)}.
			{#if what === 'race review'}
				Race Pass unlocks the post-race review: plan vs actual from your .FIT file, climb power
				against your caps, and better numbers for your next race.
			{:else}
				Race Pass unlocks power targets per section, run pacing and a fuel timeline.
			{/if}
		</p>
	</section>
	<LockedTeaser />
	<div class="px-4 pt-5 pb-8">
		<Cta href={`${resolve('/pass')}?race=${data.race.id}`}>Get Race Pass · <RacePassPrice /></Cta>
		<p class="mt-3 px-1 text-xs text-muted">One-time payment. No subscription.</p>
	</div>
	{@render children?.()}
</AppShell>
