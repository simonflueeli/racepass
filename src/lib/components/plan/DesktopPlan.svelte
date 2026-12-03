<script lang="ts">
	import CheerControl from './CheerControl.svelte';
	import type { CheerView } from '#lib/cheer-format.ts';
	import { resolve } from '$app/paths';
	import BikeProfile from '#lib/components/plan/BikeProfile.svelte';
	import SplitBar from '#lib/components/app/SplitBar.svelte';
	import {
		bikeStartS,
		fuelTimeLabel,
		sectionKm,
		sectionLabelShort,
		sectionTargetCompact,
		sectionTargetShort,
		sectionTerrain
	} from '#lib/plan-format.ts';
	import {
		formatDate,
		formatDecimal,
		formatDuration,
		formatHM,
		formatKm,
		formatPace
	} from '#lib/format.ts';
	import { currentLocale, m } from '#lib/i18n/index.ts';
	import { bikeCue, cheerLabel, fuelWhat, sectionLabel } from '#lib/i18n/engine-text.ts';
	import type { FullPlanData } from '#lib/server/plans.ts';

	let { data, cheer }: { data: FullPlanData; cheer: CheerView } = $props();

	const cheerSpots = $derived(data.plan.cheer);
	const summary = $derived.by(() => {
		if (!cheerSpots.length) return m.desktop_cheer_summary_empty();
		const first = cheerLabel(cheerSpots[0]);
		return m.desktop_cheer_summary({
			first: currentLocale() === 'en' ? first.toLowerCase() : first,
			time: cheerSpots[0].clockTime,
			finish: cheerSpots[cheerSpots.length - 1].clockTime
		});
	});

	const p = $derived(data.plan);
	let loop = $state(1);
	const loops = $derived(Math.max(1, data.course.loops));
	const sections = $derived(p.bike.sections.filter((s) => s.loop === loop));
	const fromM = $derived(sections[0]?.startM ?? 0);
	const toM = $derived(sections[sections.length - 1]?.endM ?? data.course.distanceM);
	const axis = $derived(
		[0, 1, 2, 3, 4].map((i) => Math.round((fromM + ((toM - fromM) * i) / 4) / 1000))
	);
	// Strip labels adapt to the pixel width of their section; the full text is always in the title.
	let stripW = $state(0);
	const pxOf = (s: { startM: number; endM: number }) =>
		toM > fromM ? ((s.endM - s.startM) / (toM - fromM)) * stripW : 0;
	const bikeFuel = $derived(p.fuel.items.filter((i) => i.leg === 'bike'));
	const raceLine = $derived(
		[data.race.name, formatDate(data.race.date)].filter(Boolean).join(' · ')
	);
	const th = 'px-2.5 py-2 text-left text-[11px] font-semibold text-muted border-b border-line';
	const td = 'px-2.5 py-[11px] border-b border-line-soft';
	const tdn = `${td} num text-lg font-extrabold whitespace-nowrap`;
</script>

<main
	class="mx-auto flex max-w-[1376px] flex-wrap items-start gap-6 p-8"
	data-testid="plan-desktop"
>
	<!-- Left: finish time and legs -->
	<section class="flex max-w-[340px] min-w-[300px] flex-1 flex-col gap-4">
		<div>
			<div class="text-[13px] font-semibold text-muted">{raceLine}</div>
			<div
				class="mt-2.5 num text-[104px] leading-[0.9] font-extrabold tracking-tight"
				data-testid="finish-time-desktop"
			>
				{formatDuration(p.totalS)}
			</div>
			<div class="mt-2.5 text-sm">
				<b>{m.predicted_finish()}</b>
				<span class="text-muted">
					· {m.predicted_likely({ from: formatHM(p.rangeS[0]), to: formatHM(p.rangeS[1]) })}
				</span>
			</div>
		</div>
		<SplitBar prediction={p} />
		<div class="rounded-[20px] border border-line bg-card">
			<div class="flex items-center justify-between gap-3 px-[18px] py-3.5">
				<span class="text-[11px] font-bold tracking-[0.07em] text-[#2457E6] uppercase">
					{m.leg_swim()} · {formatKm(data.distances.swimM)} km
				</span>
				<span class="whitespace-nowrap">
					<span class="num text-[22px] font-extrabold">{formatDuration(p.swimS)}</span>
					<span class="text-xs text-muted">{formatPace(p.swim.paceSPer100m)} /100 m</span>
				</span>
			</div>
			<div class="flex items-center justify-between border-t border-line-soft px-[18px] py-2.5">
				<span class="text-[11px] font-bold tracking-[0.07em] text-muted uppercase">T1</span>
				<span class="num text-lg font-extrabold">{formatDuration(p.t1S, 'ms')}</span>
			</div>
			<div class="flex items-center justify-between border-t border-line-soft px-[18px] py-3.5">
				<span class="text-[11px] font-bold tracking-[0.07em] text-accent-dark uppercase">
					{m.leg_bike()} · {formatKm(data.distances.bikeM, 0)} km
				</span>
				<span>
					<span class="num text-[22px] font-extrabold">{formatDuration(p.bikeS)}</span>
					<span class="text-xs text-muted">
						{p.bike.avgW !== null
							? `${Math.round(p.bike.avgW)} W`
							: `${formatDecimal(p.bike.avgKmh, 1)} km/h`}
					</span>
				</span>
			</div>
			<div class="flex items-center justify-between border-t border-line-soft px-[18px] py-2.5">
				<span class="text-[11px] font-bold tracking-[0.07em] text-muted uppercase">T2</span>
				<span class="num text-lg font-extrabold">{formatDuration(p.t2S, 'ms')}</span>
			</div>
			<div class="flex items-center justify-between border-t border-line-soft px-[18px] py-3.5">
				<span class="text-[11px] font-bold tracking-[0.07em] uppercase">
					{m.leg_run()} · {formatKm(data.distances.runM)} km
				</span>
				<span>
					<span class="num text-[22px] font-extrabold">{formatDuration(p.runS)}</span>
					<span class="text-xs text-muted">{formatPace(p.run.avgPaceSPerKm)} /km</span>
				</span>
			</div>
		</div>
		<!-- WEATHER SLOT (v1.1, F12): race-week banner ("Race-week update: 22 °C, west wind ...") goes here. -->
	</section>

	<!-- Centre: bike pacing chart and section table -->
	<section class="flex min-w-[560px] flex-[999_1_560px] flex-col gap-4">
		<div class="rounded-[20px] border border-line bg-card p-5" data-testid="pacing-chart">
			<div class="flex flex-wrap items-baseline justify-between gap-2">
				<div>
					<span class="text-[11px] font-bold tracking-[0.07em] text-accent-dark uppercase">
						{m.desktop_bike_pacing()}
					</span>
					<div class="mt-1 num text-[40px] font-extrabold">
						{#if p.bike.avgW !== null}
							{Math.round(p.bike.avgW)} W
							<span class="text-base font-normal text-muted">
								{m.desktop_avg()} · NP {Math.round(p.bike.npW ?? 0)} W · IF {formatDecimal(
									p.bike.intensityFactor ?? 0,
									2
								)}
							</span>
						{:else}
							{formatDecimal(p.bike.avgKmh, 1)} km/h
							<span class="text-base font-normal text-muted">{m.desktop_avg()}</span>
						{/if}
					</div>
				</div>
				{#if loops > 1}
					<div
						role="group"
						aria-label={m.desktop_show_loop()}
						class="flex gap-1 rounded-xl bg-ground p-1"
					>
						{#each Array.from({ length: loops }, (_, i) => i + 1) as n (n)}
							<button
								type="button"
								aria-pressed={loop === n}
								onclick={() => (loop = n)}
								class="min-h-9 rounded-[9px] px-3.5 text-[13px] font-semibold {loop === n
									? 'bg-ink text-white'
									: 'text-ink'}"
							>
								{m.plan_loop({ n })}
							</button>
						{/each}
					</div>
				{/if}
			</div>
			<div class="mt-[18px] flex text-xs font-semibold" bind:clientWidth={stripW}>
				{#each sections as s (s.sectionIndex)}
					{@const t = sectionTargetShort(s)}
					{@const px = pxOf(s)}
					<div
						class="min-w-0 overflow-hidden pb-1.5 pl-0.5 whitespace-nowrap {t.kind === 'cap'
							? 'text-accent-dark'
							: ''}"
						style:flex="{s.endM - s.startM} 1 0"
						title="{sectionTerrain(s)}: {t.text}"
						data-testid="strip-label"
					>
						{#if px >= 24}
							<span class="block truncate">
								{px >= 96 ? sectionLabel(s) : sectionLabelShort(s)}
							</span>
							<span class="block num text-base font-extrabold">
								{#if px >= 64}{t.text}{:else if px >= 36}{sectionTargetCompact(s)}{:else}&nbsp;{/if}
							</span>
						{/if}
					</div>
				{/each}
			</div>
			<BikeProfile
				profile={data.course.profile}
				{fromM}
				{toM}
				{sections}
				power
				height={200}
				label={m.desktop_profile_label({ loop })}
			/>
			<div class="mt-1.5 flex justify-between text-[11px] text-muted">
				{#each axis as k, i (i)}<span>km {k}</span>{/each}
			</div>
		</div>

		<div class="overflow-x-auto rounded-[20px] border border-line bg-card px-3 pt-2 pb-1">
			<table class="w-full border-collapse text-sm" data-testid="section-table">
				<thead>
					<tr>
						<th scope="col" class={th}>{m.desktop_th_section()}</th>
						<th scope="col" class={th}>{m.desktop_th_terrain()}</th>
						<th scope="col" class={th}>{m.desktop_th_target()}</th>
						<th scope="col" class={th}>{m.desktop_th_speed()}</th>
						<th scope="col" class={th}>{m.desktop_th_split()}</th>
						<th scope="col" class={th}>{m.desktop_th_cue()}</th>
					</tr>
				</thead>
				<tbody>
					{#each sections as s (s.sectionIndex)}
						{@const t = sectionTargetShort(s)}
						<tr data-testid="table-row">
							<td class="{td} whitespace-nowrap">{sectionKm(s)}</td>
							<td class="{td} whitespace-nowrap">{sectionTerrain(s)}</td>
							<td class="{tdn} {t.kind === 'cap' ? 'text-accent-dark' : ''}">{t.text}</td>
							<td class={tdn}>{formatDecimal(s.speedKmh, 1)}</td>
							<td class={tdn}>{formatDuration(s.durationS)}</td>
							<td class="{td} text-muted">{bikeCue(s)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>

	<!-- Right: bike fuel -->
	<aside class="flex max-w-[320px] min-w-[280px] flex-1 flex-col gap-4">
		<div class="rounded-[20px] border border-line bg-card px-[18px] pt-4 pb-2">
			<div class="flex items-baseline justify-between">
				<span class="text-[11px] font-bold tracking-[0.07em] uppercase">
					{m.desktop_fuel_bike()}
				</span>
				<span class="text-xs text-muted">{m.desktop_carbs_per_h({ g: p.fuel.carbsGPerH })}</span>
			</div>
			{#each bikeFuel as item, i (i)}
				<div
					class="grid grid-cols-[48px_1fr_auto] items-center gap-2.5 py-[9px] text-[13px] {i
						? 'border-t border-line-soft'
						: 'mt-1.5'} {item.aidStation ? '-mx-2 rounded-[10px] bg-[#FFF1EA] px-2' : ''}"
				>
					<span class="num text-[17px] font-extrabold">{fuelTimeLabel(item, bikeStartS(p))}</span>
					<span>
						{#if item.aidStation}<b>{fuelWhat(item)}</b>{:else}{fuelWhat(item)}{/if}
					</span>
					<span class="num text-[15px] font-extrabold">
						{item.carbsG > 0 ? `${item.carbsG} g` : '—'}
					</span>
				</div>
			{/each}
			<a
				href={resolve('/races/[id]/fuel', { id: data.race.id })}
				class="block py-3 text-[13px] font-semibold"
			>
				{m.desktop_full_fuel()}
			</a>
		</div>
		<CheerControl raceId={data.race.id} {cheer} mode="card" {summary} />
	</aside>
</main>
