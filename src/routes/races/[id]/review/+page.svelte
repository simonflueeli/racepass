<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import LockedPlan from '#lib/components/plan/LockedPlan.svelte';
	import PlanTabs from '#lib/components/plan/PlanTabs.svelte';
	import ReviewImport from '#lib/components/review/ReviewImport.svelte';
	import ReviewResult from '#lib/components/review/ReviewResult.svelte';
	import { formatDate } from '#lib/format.ts';
	import { planShapeOf } from '#lib/review/shape.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let replacing = $state(false);
	let confirmDelete = $state(false);

	const shape = $derived(!data.locked ? planShapeOf(data.plan, data.runM) : null);

	async function removeReview() {
		await fetch(`/api/races/${data.race.id}/review`, { method: 'DELETE' });
		confirmDelete = false;
		await invalidateAll();
	}
</script>

<svelte:head><title>Review · {data.race.name} · Pacecard</title></svelte:head>

{#if data.locked}
	<LockedPlan {data} what="race review">
		{#if data.saved}
			<section
				class="mx-4 mb-8 rounded-[20px] border border-line bg-card p-4"
				data-testid="saved-review"
			>
				<h2 class="text-[11px] font-bold tracking-[0.06em] uppercase">Your saved race data</h2>
				<p class="mt-2 text-sm leading-[1.45]">
					{data.saved.source === 'fit'
						? `${data.saved.fileName ?? 'Your activity'} is still stored in your account.`
						: 'Your splits are still stored in your account.'}
					You can download or delete it at any time.
				</p>
				{#each data.saved.files as f (f.slot)}
					<a
						href="{resolve('/api/races/[id]/review/file', { id: data.race.id })}?slot={f.slot}"
						download
						class="mt-3 flex h-11 items-center justify-center rounded-2xl border border-line bg-card text-sm font-semibold text-ink no-underline"
					>
						Download {data.saved.files.length > 1 ? (f.fileName ?? `file ${f.slot}`) : '.FIT file'}
					</a>
				{/each}
				{#if confirmDelete}
					<p class="mt-3 px-1 text-sm">
						Delete this review and any kept files? This cannot be undone.
					</p>
					<div class="mt-2 grid grid-cols-2 gap-2.5">
						<button
							type="button"
							onclick={() => (confirmDelete = false)}
							class="h-11 rounded-2xl border border-line bg-card text-sm font-bold"
						>
							Keep it
						</button>
						<button
							type="button"
							onclick={removeReview}
							class="h-11 rounded-2xl bg-[#B42318] text-sm font-bold text-white"
						>
							Yes, delete
						</button>
					</div>
				{:else}
					<button
						type="button"
						onclick={() => (confirmDelete = true)}
						class="mt-2 h-11 w-full rounded-2xl text-sm font-semibold text-[#B42318] underline"
					>
						Delete review
					</button>
				{/if}
			</section>
		{/if}
	</LockedPlan>
{:else}
	<div class="min-h-dvh bg-ground">
		<PlanTabs raceId={data.race.id} active="review" />
		<AppShell wide>
			<div class="lg:hidden">
				<AppHeader backHref={resolve('/races/[id]', { id: data.race.id })} backLabel="Back to race">
					{#snippet right()}
						{#if data.result}
							<span
								class="flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1.5 text-xs font-semibold text-[#3F4450]"
								data-testid="import-chip"
							>
								<svg
									width="14"
									height="14"
									viewBox="0 0 24 24"
									aria-hidden="true"
									fill="none"
									stroke="#0E1116"
									stroke-width="2.4"
									stroke-linecap="round"
									stroke-linejoin="round"
								>
									<path d="M5 12l5 5 9-10" />
								</svg>
								{data.result.source === 'fit'
									? `${data.result.fileName ?? 'File'} imported`.slice(0, 40)
									: 'Splits entered'}
							</span>
						{/if}
					{/snippet}
				</AppHeader>
			</div>

			{#if !data.result || replacing || !data.open}
				<div class="px-6 pt-1 lg:px-8 lg:pt-8">
					<h1 class="num text-[44px] leading-[0.95] font-extrabold uppercase">Race review</h1>
					<p class="mt-2 text-sm text-muted">{data.race.name}</p>
				</div>
			{:else}
				<div class="hidden lg:block lg:h-6"></div>
			{/if}

			{#if !data.open}
				<section
					class="mx-4 mt-4 rounded-[20px] border border-line bg-card p-4 lg:mx-8 lg:max-w-[560px]"
					data-testid="review-not-yet"
				>
					<h2 class="text-[11px] font-bold tracking-[0.06em] uppercase">After the race</h2>
					{#if data.race.date}
						<p class="mt-2 text-sm leading-[1.45]">
							Your review unlocks after the race. From race day ({formatDate(data.race.date)}) you
							can add the .FIT file from your watch, or type your splits, and see plan vs actual for
							every leg and bike section.
						</p>
					{:else}
						<p class="mt-2 text-sm leading-[1.45]">
							Your review unlocks after the race. Add the race date on the race page first.
						</p>
					{/if}
					<a
						href={resolve('/races/[id]', { id: data.race.id })}
						class="mt-3 flex h-12 items-center justify-center rounded-2xl border border-ink text-sm font-bold no-underline"
					>
						Back to race
					</a>
				</section>
			{:else if !data.result || replacing}
				<div class="px-4 pt-4 lg:max-w-[640px] lg:px-8">
					{#if shape}
						<ReviewImport
							raceId={data.race.id}
							{shape}
							planned={data.plan}
							onCancel={data.result ? () => (replacing = false) : undefined}
							onDone={() => (replacing = false)}
						/>
					{/if}
				</div>
			{:else}
				<ReviewResult
					raceId={data.race.id}
					raceName={data.race.name}
					plan={data.plan}
					result={data.result}
					racesCount={data.racesCount}
				/>
				<div class="mt-2 flex flex-col gap-2.5 px-4 pt-3 pb-7 lg:mx-8 lg:max-w-[420px] lg:px-0">
					<button
						type="button"
						onclick={() => goto(resolve('/plan/new'))}
						class="flex h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-accent text-[15px] font-bold text-ink"
					>
						Plan your next race
					</button>
					<div class="grid grid-cols-2 gap-2.5">
						<button
							type="button"
							onclick={() => (replacing = true)}
							class="h-11 rounded-2xl border border-line bg-card text-sm font-semibold"
						>
							Replace
						</button>
						<button
							type="button"
							onclick={() => (confirmDelete = true)}
							class="h-11 rounded-2xl text-sm font-semibold text-[#B42318] underline"
						>
							Delete review
						</button>
					</div>
					{#if confirmDelete}
						<p class="px-1 text-sm">
							Delete this review and any kept files? This cannot be undone.
						</p>
						<div class="grid grid-cols-2 gap-2.5">
							<button
								type="button"
								onclick={() => (confirmDelete = false)}
								class="h-11 rounded-2xl border border-line bg-card text-sm font-bold"
							>
								Keep it
							</button>
							<button
								type="button"
								onclick={removeReview}
								class="h-11 rounded-2xl bg-[#B42318] text-sm font-bold text-white"
							>
								Yes, delete
							</button>
						</div>
					{/if}
				</div>
			{/if}
		</AppShell>
	</div>
{/if}
