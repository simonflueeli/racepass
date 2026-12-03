<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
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
	<AppHeader backHref={resolve('/races/[id]', { id: data.race.id })} backLabel={m.back_to_race()} />
	<section class="px-6 pt-2" data-testid="plan-locked">
		<h1 class="num text-[44px] leading-[0.95] font-extrabold uppercase">
			{what === 'race review'
				? m.locked_your_review()
				: what === 'fuel plan'
					? m.locked_your_fuel()
					: m.locked_your_plan()}
		</h1>
		<p class="mt-2 text-sm text-muted">
			{data.race.name} · {m.locked_predicted({ time: formatDuration(data.prediction.totalS) })}
			{#if what === 'race review'}
				{m.locked_review_text()}
			{:else}
				{m.locked_plan_text()}
			{/if}
		</p>
	</section>
	<LockedTeaser />
	<div class="px-4 pt-5 pb-8">
		<Cta href={`${resolve('/pass')}?race=${data.race.id}`}>
			{m.race_get_pass()} · <RacePassPrice />
		</Cta>
		<p class="mt-3 px-1 text-xs text-muted">{m.race_one_time()}</p>
	</div>
	{@render children?.()}
</AppShell>
