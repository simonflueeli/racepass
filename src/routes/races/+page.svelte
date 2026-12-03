<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import { resolve } from '$app/paths';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import { distanceTypeLabel, formatDate, formatDuration } from '#lib/format.ts';
	import { initials, sparkPath } from '#lib/spark.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const avatar = $derived(initials(data.user.name, data.user.email));
</script>

<svelte:head><title>{m.races_title()} · Pacecard</title></svelte:head>

<AppShell>
	<header class="flex items-center justify-between px-6 pt-5">
		<div class="flex items-center gap-2">
			<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
				<rect x="2" y="5" width="20" height="14" rx="3" fill="#0E1116" /><path
					d="M6 15l3-6 3 4 2-2 4 4"
					stroke="#FF5A1F"
					stroke-width="2"
					fill="none"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			</svg>
			<span class="text-base font-bold">Pacecard</span>
		</div>
		<a
			href={resolve('/account')}
			aria-label={m.account_title()}
			class="flex h-11 w-11 items-center justify-center rounded-full bg-ink text-sm font-bold text-white"
		>
			{avatar}
		</a>
	</header>

	<div class="px-6 pt-[18px]">
		<h1 class="num text-[44px] leading-[0.95] font-extrabold uppercase">{m.races_title()}</h1>
	</div>

	{#if data.next}
		{@const n = data.next}
		<a
			href={resolve('/races/[id]', { id: n.id })}
			data-testid="next-race"
			class="relative mx-4 mt-[18px] block overflow-hidden rounded-3xl bg-ink p-5 text-white no-underline"
		>
			<div class="flex items-center justify-between">
				<span class="text-[11px] font-bold tracking-[0.08em] text-accent-soft">
					{m.races_next()}
				</span>
				<span
					class="rounded-md border border-[#3A404A] px-[7px] py-[3px] text-[11px] font-bold tracking-[0.08em]"
				>
					{m.races_free_prediction()}
				</span>
			</div>
			<div class="mt-3 text-lg leading-tight font-bold">{n.name}</div>
			<div class="mt-[18px] flex items-end justify-between">
				<div>
					{#if n.days !== null}
						<div class="num text-[72px] leading-[0.85] font-extrabold">{n.days}</div>
						<div class="mt-1.5 text-xs text-[#C9CCD3]">
							{n.days === 1 ? m.races_day_to_go() : m.races_days_to_go()} · {formatDate(
								n.date ?? '',
								false
							)}
						</div>
					{:else}
						<div class="num text-[32px] leading-none font-extrabold">{m.races_no_date_yet()}</div>
						<div class="mt-1.5 text-xs text-[#C9CCD3]">{m.races_add_date()}</div>
					{/if}
				</div>
				{#if n.totalS}
					<div class="text-right">
						<div class="text-[11px] text-[#A3A8B3]">{m.races_predicted()}</div>
						<div class="num text-[32px] leading-none font-extrabold">
							{formatDuration(n.totalS)}
						</div>
					</div>
				{/if}
			</div>
			{#if data.elevation.length > 1}
				<svg
					viewBox="0 0 342 96"
					preserveAspectRatio="none"
					aria-hidden="true"
					class="mt-4 block h-11 w-full"
				>
					<path
						d={sparkPath(data.elevation, 342, 96, 6)}
						fill="none"
						stroke="#FF5A1F"
						stroke-width="2.5"
						vector-effect="non-scaling-stroke"
					/>
				</svg>
			{/if}
			<div class="mt-3.5 flex flex-wrap gap-1.5">
				<span class="rounded-full bg-[#1F242C] px-2.5 py-1.5 text-xs">
					{m.races_chip_weather()}
				</span>
				<span class="rounded-full bg-[#1F242C] px-2.5 py-1.5 text-xs">
					{m.races_chip_cheer()}
				</span>
			</div>
		</a>
	{:else}
		<p class="mx-6 mt-5 text-[15px] text-muted">
			{m.races_empty()}
		</p>
	{/if}

	{#if data.later.length}
		<div class="px-6 pt-[22px] pb-2 text-xs font-semibold text-muted">{m.races_coming_up()}</div>
		<div class="mx-4 overflow-hidden rounded-[20px] border border-line bg-card">
			{#each data.later as r, i (r.id)}
				{@render row(r, i === 0)}
			{/each}
		</div>
	{/if}

	{#if data.past.length}
		<div class="px-6 pt-[22px] pb-2 text-xs font-semibold text-muted">{m.races_past()}</div>
		<div class="mx-4 overflow-hidden rounded-[20px] border border-line bg-card">
			{#each data.past as r, i (r.id)}
				{@render row(r, i === 0)}
			{/each}
		</div>
	{/if}

	<div class="mt-auto px-6 pt-4 pb-7">
		<a
			href={resolve('/plan/new')}
			class="flex h-14 items-center justify-center gap-2 rounded-2xl bg-accent text-base font-bold text-ink no-underline"
		>
			<svg
				width="18"
				height="18"
				viewBox="0 0 24 24"
				aria-hidden="true"
				fill="none"
				stroke="#0E1116"
				stroke-width="2.4"
				stroke-linecap="round"
			>
				<path d="M12 5v14M5 12h14" />
			</svg>
			{m.races_new()}
		</a>
	</div>
</AppShell>

{#snippet row(r: (typeof data.past)[number], first: boolean)}
	<a
		href={resolve('/races/[id]', { id: r.id })}
		class="flex min-h-11 items-center gap-3.5 px-4 py-3.5 text-ink no-underline {first
			? ''
			: 'border-t border-line-soft'}"
	>
		<div class="grow">
			<div class="text-sm font-semibold">{r.name}</div>
			<div class="text-xs text-muted">
				{r.date ? formatDate(r.date) : m.races_no_date()} · {distanceTypeLabel(r.distanceType)}
			</div>
		</div>
		{#if r.totalS}
			<div class="text-right">
				<div class="num text-xl font-extrabold">{formatDuration(r.totalS)}</div>
				<div class="text-[11px] text-muted">{m.races_predicted()}</div>
			</div>
		{/if}
		<svg
			width="16"
			height="16"
			viewBox="0 0 24 24"
			aria-hidden="true"
			fill="none"
			stroke="#5C6170"
			stroke-width="2.2"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			<path d="M9 6l6 6-6 6" />
		</svg>
	</a>
{/snippet}
