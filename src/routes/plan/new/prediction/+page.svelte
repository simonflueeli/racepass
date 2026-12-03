<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import Cta from '#lib/components/app/Cta.svelte';
	import PredictionSummary from '#lib/components/app/PredictionSummary.svelte';
	import RacePassPrice from '#lib/components/app/RacePassPrice.svelte';
	import LockedTeaser from '#lib/components/app/LockedTeaser.svelte';
	import { clearDraft, loadDraft } from '#lib/draft/store.ts';
	import { SAVE_NEXT, saveDraft } from '#lib/save-race.ts';
	import { predictFromDraft, type PredictionResult } from '#lib/plan-flow.ts';
	import { formatDate } from '#lib/format.ts';
	import { courseWarnings, engineErrorText } from '#lib/i18n/engine-text.ts';

	let result = $state.raw<PredictionResult | null>(null);
	let raceLine = $state('');
	let error = $state('');
	let saving = $state(false);
	let saveError = $state('');

	/** Uploads the draft; signed-out users go through /login and come back with ?save=1. */
	async function save(auto = false) {
		saving = true;
		saveError = '';
		const d = await loadDraft();
		const r = d ? await saveDraft(d) : null;
		if (r?.ok) {
			await clearDraft();
			return void (await goto(resolve('/races/[id]', { id: r.id })));
		}
		saving = false;
		if (r?.unauthenticated && !auto) {
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- login lives outside the route types
			return void (await goto(`/login?next=${encodeURIComponent(SAVE_NEXT)}`));
		}
		saveError = r?.unauthenticated ? m.pred_not_signed_in() : (r?.message ?? m.save_error());
	}

	onMount(async () => {
		const d = await loadDraft();
		if (!d?.bikeGpx) return void (await goto(resolve('/plan/new'), { replaceState: true }));
		if (!d.athlete) return void (await goto(resolve('/plan/new/athlete'), { replaceState: true }));
		try {
			result = predictFromDraft(d);
			if (!result) return void (await goto(resolve('/plan/new'), { replaceState: true }));
			raceLine = [d.race.name || m.pred_your_race(), formatDate(d.race.date, false)]
				.filter(Boolean)
				.join(' · ');
			if (new URLSearchParams(location.search).get('save') === '1') void save(true);
		} catch (e) {
			error = engineErrorText(e, m.pred_error());
		}
	});
</script>

<svelte:head><title>{m.pred_title()} · Pacecard</title></svelte:head>

<AppShell>
	<AppHeader backHref={resolve('/plan/new/athlete')} backLabel={m.pred_back()}>
		{#snippet right()}
			<span
				class="rounded-md border border-ink px-2 py-[5px] text-[11px] font-bold tracking-[0.08em]"
			>
				{m.races_free_prediction()}
			</span>
			<a
				href={resolve('/plan/new/athlete')}
				class="flex min-h-11 items-center px-2 text-[13px] font-semibold underline"
			>
				{m.pred_edit()}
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
		<PredictionSummary prediction={result.prediction} {raceLine} />

		{#each courseWarnings(result.course) as w (w)}
			<p
				role="status"
				class="mx-6 mt-4 rounded-xl bg-[#FFF4D6] px-3 py-2 text-xs font-medium text-[#7A4B00]"
			>
				{w}
			</p>
		{/each}

		<LockedTeaser />

		<div class="mt-auto px-4 pt-5 pb-7">
			<Cta href={resolve('/pass')}>{m.race_get_pass()} · <RacePassPrice /></Cta>
			<button
				type="button"
				onclick={() => save()}
				disabled={saving}
				class="mt-3 flex h-12 w-full items-center justify-center rounded-2xl border border-ink bg-transparent text-sm font-bold text-ink disabled:opacity-40"
			>
				{saving ? m.pred_saving() : m.pred_save()}
			</button>
			{#if saveError}
				<p role="alert" class="mt-2 text-xs font-medium text-[#B42318]">{saveError}</p>
			{/if}
			<p class="mt-3 px-1 text-xs text-muted">{m.race_one_time()}</p>
		</div>
	{/if}
</AppShell>
