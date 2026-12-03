<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import AidStationEditor from '#lib/components/app/AidStationEditor.svelte';
	import type { AidStation } from '#lib/engine-client.ts';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import CheerControl from '#lib/components/plan/CheerControl.svelte';
	import Cta from '#lib/components/app/Cta.svelte';
	import RacePassPrice from '#lib/components/app/RacePassPrice.svelte';
	import LockedTeaser from '#lib/components/app/LockedTeaser.svelte';
	import PredictionSummary from '#lib/components/app/PredictionSummary.svelte';
	import WeatherCard from '#lib/components/plan/WeatherCard.svelte';
	import { formatDate, formatKm, formatMeters } from '#lib/format.ts';
	import { sparkPath } from '#lib/spark.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Writable deriveds: rendered with the server value (so the SSR/hydrated input is never empty)
	// and re-synced when the load data changes after a save.
	let name = $derived(data.race.name);
	let date = $derived(data.race.date);
	let startTime = $derived(data.race.startTime);
	let message = $state('');
	let error = $state('');
	let busy = $state(false);
	let confirmDelete = $state(false);

	const passHref = $derived(`${resolve('/pass')}?race=${data.race.id}`);
	const raceLine = $derived(
		[data.race.name, formatDate(data.race.date, false)].filter(Boolean).join(' · ')
	);

	async function save(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = message = '';
		try {
			const res = await fetch(`/api/races/${data.race.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ name: name.trim(), date, startTime })
			});
			if (!res.ok) throw new Error((await res.json<{ message?: string }>()).message);
			await invalidateAll();
			message = m.race_saved();
		} catch (err) {
			error = err instanceof Error && err.message ? err.message : m.race_save_error();
		} finally {
			busy = false;
		}
	}

	async function saveAid(field: 'aidStations' | 'runAidStations', list: AidStation[]) {
		const res = await fetch(`/api/races/${data.race.id}`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ [field]: list })
		});
		if (!res.ok) {
			const body = (await res.json().catch(() => ({}))) as { message?: string };
			throw new Error(body.message || m.aid_save_error());
		}
		await invalidateAll();
	}

	async function remove() {
		busy = true;
		error = '';
		try {
			const res = await fetch(`/api/races/${data.race.id}`, { method: 'DELETE' });
			if (!res.ok) throw new Error();
			await goto(resolve('/races'));
		} catch {
			error = m.race_delete_error();
			busy = false;
		}
	}

	const input = 'mt-1.5 h-12 w-full rounded-xl border border-line bg-card px-4 text-base text-ink';
</script>

<svelte:head><title>{data.race.name} · Pacecard</title></svelte:head>

<AppShell>
	<AppHeader backHref={resolve('/races')} backLabel={m.back_to_races()}>
		{#snippet right()}
			<span
				class="rounded-md border border-ink px-2 py-[5px] text-[11px] font-bold tracking-[0.08em] {data.hasAccess
					? 'bg-ink text-white'
					: ''}"
			>
				{data.hasAccess ? 'RACE PASS' : m.races_free_prediction()}
			</span>
		{/snippet}
	</AppHeader>

	<PredictionSummary prediction={data.prediction} {raceLine} />

	{#if data.weather}
		<WeatherCard view={data.weather} class="mx-4 mt-4" />
	{/if}

	{#if data.course}
		<section class="mx-6 mt-5" aria-label={m.race_course()}>
			<svg
				viewBox="0 0 342 60"
				preserveAspectRatio="none"
				aria-hidden="true"
				class="h-[60px] w-full"
			>
				<path
					d={sparkPath(data.course.elevation, 342, 60, 4)}
					fill="none"
					stroke="#FF5A1F"
					stroke-width="2.5"
					vector-effect="non-scaling-stroke"
				/>
			</svg>
			<p class="mt-1 text-xs text-muted">
				{m.race_course_line({
					km: formatKm(data.course.distanceM),
					gain: formatMeters(data.course.gainM),
					count: data.aidStations.length
				})}
			</p>
		</section>
	{/if}

	{#if data.hasAccess}
		<nav class="flex flex-col gap-2.5 px-4 pt-5" aria-label={m.race_your_pass()}>
			<Cta href={resolve('/races/[id]/plan', { id: data.race.id })} arrow>{m.race_plan()}</Cta>
			<a
				href={resolve('/races/[id]/fuel', { id: data.race.id })}
				class="flex h-14 w-full items-center justify-center rounded-2xl bg-ink text-base font-bold text-white no-underline"
			>
				{m.race_fuel_plan()}
			</a>
			<div class="grid grid-cols-2 gap-2.5">
				<a
					href={resolve('/races/[id]/export', { id: data.race.id })}
					class="flex h-12 items-center justify-center rounded-2xl border border-line bg-card text-sm font-semibold no-underline"
				>
					{m.race_export()}
				</a>
				<CheerControl
					raceId={data.race.id}
					cheer={data.cheer}
					mode="dialog"
					label={m.race_cheer_link()}
					class="h-12 rounded-2xl border border-line bg-card text-sm font-semibold"
				/>
			</div>
			<a
				href={resolve('/races/[id]/review', { id: data.race.id })}
				class="flex h-12 items-center justify-center rounded-2xl border border-line bg-card text-sm font-semibold no-underline"
				data-testid="review-link"
			>
				{m.race_review()}
			</a>
		</nav>
	{:else}
		<LockedTeaser />

		<div class="px-4 pt-5">
			<Cta href={passHref}>{m.race_get_pass()} · <RacePassPrice /></Cta>
			<p class="mt-3 px-1 text-xs text-muted">{m.race_one_time()}</p>
		</div>
	{/if}

	<form onsubmit={save} class="mx-4 mt-8 rounded-[20px] border border-line bg-card p-4">
		<h2 class="text-sm font-bold">{m.race_details()}</h2>
		<label for="race-name" class="mt-3 block text-sm font-semibold">{m.race_name()}</label>
		<input id="race-name" bind:value={name} maxlength="120" required class={input} />
		<div class="mt-3 grid grid-cols-2 gap-3">
			<div>
				<label for="race-date" class="text-sm font-semibold">{m.race_date()}</label>
				<input id="race-date" type="date" bind:value={date} class={input} />
			</div>
			<div>
				<label for="race-start" class="text-sm font-semibold">{m.race_start_time()}</label>
				<input id="race-start" type="time" bind:value={startTime} required class={input} />
			</div>
		</div>
		{#if error}
			<p role="alert" class="mt-3 text-xs font-medium text-[#B42318]">{error}</p>
		{/if}
		{#if message}
			<p role="status" class="mt-3 text-xs font-medium text-muted">{message}</p>
		{/if}
		<button
			type="submit"
			disabled={busy}
			class="mt-4 h-12 w-full rounded-2xl border border-ink bg-card text-sm font-bold disabled:opacity-40"
		>
			{m.race_save()}
		</button>
	</form>

	{#if data.course}
		<section class="mx-4 mt-4 flex flex-col gap-3" aria-label={m.race_aid_stations()}>
			<h2 class="px-1 text-sm font-bold">{m.race_aid_stations()}</h2>
			<AidStationEditor
				sport="Bike"
				stations={data.aidStations}
				distanceM={data.course.distanceM}
				onSave={(list: AidStation[]) => saveAid('aidStations', list)}
			/>
			{#if data.runAidStations && data.runDistanceM}
				<AidStationEditor
					sport="Run"
					stations={data.runAidStations}
					distanceM={data.runDistanceM}
					onSave={(list: AidStation[]) => saveAid('runAidStations', list)}
				/>
			{/if}
		</section>
	{/if}

	<div class="mx-4 mt-4 mb-8">
		{#if confirmDelete}
			<p class="px-1 text-sm">{m.race_delete_ask()}</p>
			{#if data.racePass}
				<p
					role="alert"
					data-testid="race-pass-loss-warning"
					class="mt-2 rounded-xl bg-[#FDE8E6] px-3 py-2 text-sm font-medium text-[#B42318]"
				>
					{m.race_delete_pass_lost()}
				</p>
			{/if}
			<div class="mt-2 grid grid-cols-2 gap-3">
				<button
					type="button"
					onclick={() => (confirmDelete = false)}
					class="h-12 rounded-2xl border border-line bg-card text-sm font-bold"
				>
					{m.race_delete_keep()}
				</button>
				<button
					type="button"
					onclick={remove}
					disabled={busy}
					class="h-12 rounded-2xl bg-[#B42318] text-sm font-bold text-white disabled:opacity-40"
				>
					{m.race_delete_yes()}
				</button>
			</div>
		{:else}
			<button
				type="button"
				onclick={() => (confirmDelete = true)}
				class="h-12 w-full rounded-2xl text-sm font-semibold text-[#B42318] underline"
			>
				{m.race_delete()}
			</button>
		{/if}
	</div>
</AppShell>
