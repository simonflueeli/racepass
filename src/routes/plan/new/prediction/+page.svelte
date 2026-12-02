<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import Cta from '#lib/components/app/Cta.svelte';
	import SplitBar from '#lib/components/app/SplitBar.svelte';
	import LockedTeaser from '#lib/components/app/LockedTeaser.svelte';
	import { loadDraft } from '#lib/draft/store.ts';
	import { predictFromDraft, type PredictionResult } from '#lib/plan-flow.ts';
	import { formatDate, formatDuration, formatHM } from '#lib/format.ts';

	let result = $state.raw<PredictionResult | null>(null);
	let raceLine = $state('');
	let error = $state('');

	onMount(async () => {
		const d = await loadDraft();
		if (!d?.bikeGpx) return void (await goto(resolve('/plan/new'), { replaceState: true }));
		if (!d.athlete) return void (await goto(resolve('/plan/new/athlete'), { replaceState: true }));
		try {
			result = predictFromDraft(d);
			if (!result) return void (await goto(resolve('/plan/new'), { replaceState: true }));
			raceLine = [d.race.name || 'Your race', formatDate(d.race.date, false)]
				.filter(Boolean)
				.join(' · ');
		} catch (e) {
			error = e instanceof Error ? e.message : 'Could not compute the prediction.';
		}
	});
</script>

<svelte:head><title>Your prediction · Pacecard</title></svelte:head>

<AppShell>
	<AppHeader backHref={resolve('/plan/new/athlete')} backLabel="Back to inputs">
		{#snippet right()}
			<span
				class="rounded-md border border-ink px-2 py-[5px] text-[11px] font-bold tracking-[0.08em]"
			>
				FREE PREDICTION
			</span>
			<a
				href={resolve('/plan/new/athlete')}
				class="flex min-h-11 items-center px-2 text-[13px] font-semibold underline"
			>
				Edit inputs
			</a>
		{/snippet}
	</AppHeader>

	{#if error}
		<p
			role="alert"
			class="mx-6 mt-4 rounded-xl bg-[#FDE8E6] px-3 py-2 text-sm font-medium text-[#B42318]"
		>
			{error}
		</p>
	{:else if result}
		{@const p = result.prediction}
		<section class="px-6 pt-1.5" aria-label="Predicted finish">
			<div class="text-[13px] font-semibold text-muted">{raceLine}</div>
			<div
				data-testid="finish-time"
				class="mt-2 num text-[92px] leading-[0.9] font-extrabold tracking-tight"
			>
				{formatDuration(p.totalS)}
			</div>
			<div class="mt-2.5 flex items-center gap-2 text-[13px]">
				<span class="font-semibold">Predicted finish</span>
				<span class="text-muted">· likely {formatHM(p.rangeS[0])} – {formatHM(p.rangeS[1])}</span>
			</div>

			<div class="mt-[18px]"><SplitBar prediction={p} /></div>
			<div class="mt-2.5 grid grid-cols-3">
				<div>
					<div class="text-[11px] font-bold tracking-[0.06em] text-[#2457E6] uppercase">Swim</div>
					<div class="num text-2xl font-extrabold">{formatDuration(p.swimS)}</div>
				</div>
				<div>
					<div class="text-[11px] font-bold tracking-[0.06em] text-accent-dark uppercase">Bike</div>
					<div class="num text-2xl font-extrabold">{formatDuration(p.bikeS)}</div>
				</div>
				<div>
					<div class="text-[11px] font-bold tracking-[0.06em] uppercase">Run</div>
					<div class="num text-2xl font-extrabold">{formatDuration(p.runS)}</div>
				</div>
			</div>
			<p class="mt-2 text-xs text-muted">
				T1 {formatDuration(p.t1S, 'ms')} · T2 {formatDuration(p.t2S, 'ms')}
			</p>
		</section>

		{#each result.course.warnings as w (w)}
			<p
				role="status"
				class="mx-6 mt-4 rounded-xl bg-[#FFF4D6] px-3 py-2 text-xs font-medium text-[#7A4B00]"
			>
				{w}
			</p>
		{/each}

		<LockedTeaser />

		<div class="mt-auto px-4 pt-5 pb-7">
			<Cta href={resolve('/pass')}>Get Race Pass · €19</Cta>
			<p class="mt-3 px-1 text-xs text-muted">One-time payment. No subscription.</p>
		</div>
	{/if}
</AppShell>
