<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type {
		AthleteInputs,
		CalibrationKey,
		FuelReport,
		LegKey,
		RacePlan
	} from '#lib/engine-client.ts';
	import type { ReviewView } from '#lib/server/review.ts';
	import { formatDuration, formatKm, formatPace } from '#lib/format.ts';
	import {
		formatDelta,
		formatLeg,
		legLabel,
		nextPlanLine,
		suggestionText
	} from '#lib/review/format.ts';
	import { loadProfile, saveProfile } from '#lib/draft/store.ts';
	import {
		calibrationNotes,
		calibrationReason,
		reviewDetails,
		reviewHeadline,
		runBlockLabel,
		sectionLabel
	} from '#lib/i18n/engine-text.ts';

	let {
		raceId,
		raceName,
		plan,
		result,
		racesCount
	}: {
		raceId: string;
		raceName: string;
		plan: RacePlan;
		result: ReviewView;
		racesCount: number;
	} = $props();

	const review = $derived(result.review);
	const legColor: Record<LegKey, string> = {
		swim: 'text-[#2457E6]',
		t1: 'text-muted',
		bike: 'text-accent-dark',
		t2: 'text-muted',
		run: ''
	};
	const deltaColor = (d: number | null) =>
		d === null || Math.abs(d) < 5 ? '' : d < 0 ? 'text-[#2457E6]' : 'text-accent-dark';

	// ---- Bike ----
	const climbs = $derived(review.bikeSections.filter((s) => s.capW !== null && s.actualW !== null));
	const climbMax = $derived(Math.max(1, ...climbs.flatMap((c) => [c.capW ?? 0, c.actualW ?? 0])));
	const hasSections = $derived(review.bikeSections.some((s) => s.actualS !== null));

	// ---- Run chart ----
	const W = 326;
	const H = 60;
	const kmPaces = $derived(result.actual.run.kmPaces);
	const plannedPaces = $derived(
		kmPaces.map((_, i) => {
			const atM = (i + 0.5) * 1000;
			const b =
				plan.run.blocks.find((x) => atM >= x.startM && atM < x.endM) ?? plan.run.blocks.at(-1);
			return b?.paceSPerKm ?? plan.run.avgPaceSPerKm;
		})
	);
	const chart = $derived.by(() => {
		const all = [...kmPaces, ...plannedPaces];
		if (kmPaces.length < 2) return null;
		const lo = Math.min(...all) - 5;
		const hi = Math.max(...all) + 5;
		const x = (i: number) => 8 + (i * (W - 16)) / (kmPaces.length - 1);
		// Faster (smaller) paces at the top.
		const y = (p: number) => 6 + ((p - lo) / (hi - lo)) * (H - 12);
		const pts = (arr: number[]) =>
			arr.map((p, i) => `${x(i).toFixed(1)},${y(p).toFixed(1)}`).join(' ');
		const fade = review.runFadeFromKm;
		return {
			planned: pts(plannedPaces),
			actual: pts(kmPaces),
			fade: fade ? { cx: x(fade - 1), cy: y(kmPaces[fade - 1]) } : null
		};
	});

	// ---- Calibration ----
	const suggestions = $derived(result.calibration.suggestions);
	// The FTP estimate is opt-in: it switches the next plan from speed to power targets.
	let chosen = $state<Record<CalibrationKey, boolean>>({
		swim: true,
		bike: true,
		run: true,
		carbs: true,
		fluid: true,
		runSplit: true,
		ftp: false
	});
	let calBusy = $state(false);
	let calMessage = $state('');
	let calError = $state('');
	let learned = $state<number | null>(null);

	async function applyCalibration() {
		const keys = suggestions.map((s) => s.key).filter((k) => chosen[k]);
		if (!keys.length) return;
		calBusy = true;
		calError = calMessage = '';
		try {
			const res = await fetch(`/api/races/${raceId}/review/calibration`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ keys })
			});
			if (!res.ok) throw new Error();
			const body = await res.json<{ athlete: AthleteInputs; racesCount: number }>();
			// Keep the on-device profile (prefill of the next race) in step with the account.
			const local = await loadProfile();
			await saveProfile({
				inputs: body.athlete,
				ftpMode:
					body.athlete.ftpW === null
						? 'none'
						: local?.ftpMode && local.ftpMode !== 'none'
							? local.ftpMode
							: 'ftp',
				twentyMinW: local?.ftpMode === '20min' ? local.twentyMinW : null,
				updatedAt: Date.now()
			});
			learned = body.racesCount;
			calMessage = m.rr_cal_saved();
			await invalidateAll();
		} catch {
			calError = m.rr_cal_error();
		} finally {
			calBusy = false;
		}
	}

	// ---- Fuel self-report ----
	// Writable derived: re-synced from the server after each save.
	let fuel = $derived<FuelReport>({
		carbs: result.actual.fuel?.carbs ?? null,
		fluid: result.actual.fuel?.fluid ?? null,
		stomach: result.actual.fuel?.stomach ?? null
	});
	let fuelMessage = $state('');
	const fuelQuestions = $derived([
		{
			key: 'carbs',
			q: m.rr_q_carbs(),
			options: [
				['all', m.rr_a_all()],
				['most', m.rr_a_most()],
				['half', m.rr_a_half()],
				['little', m.rr_a_little()]
			]
		},
		{
			key: 'fluid',
			q: m.rr_q_fluid(),
			options: [
				['more', m.rr_a_more()],
				['planned', m.rr_a_planned()],
				['less', m.rr_a_less()]
			]
		},
		{
			key: 'stomach',
			q: m.rr_q_stomach(),
			options: [
				['none', m.rr_a_none()],
				['mild', m.rr_a_mild()],
				['bad', m.rr_a_bad()]
			]
		}
	] as const);

	async function saveFuel() {
		fuelMessage = '';
		const res = await fetch(`/api/races/${raceId}/review`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ fuel })
		});
		fuelMessage = res.ok ? m.rr_fuel_saved() : m.rr_fuel_error();
		if (res.ok) await invalidateAll();
	}

	// ---- Kept files ----
	const sportLabel = (s: 'swim' | 'bike' | 'run' | 'multi') =>
		s === 'swim'
			? m.leg_swim()
			: s === 'bike'
				? m.leg_bike()
				: s === 'run'
					? m.leg_run()
					: 'Triathlon';
	async function removeFile(slot: number) {
		await fetch(`/api/races/${raceId}/review/file?slot=${slot}`, { method: 'DELETE' });
		await invalidateAll();
	}

	const card = 'rounded-[20px] border border-line bg-card';
	const tag = 'text-[11px] font-bold tracking-[0.06em] uppercase';
	const row =
		'grid min-h-10 grid-cols-[1fr_70px_70px_58px] items-center border-t border-line-soft text-[13px]';
	const v = 'num text-right text-[17px] font-extrabold';
</script>

<!-- Summary -->
<section class="px-6 pt-1.5 lg:px-8" aria-label={m.rr_result()}>
	<div class="text-[13px] font-semibold text-muted">{raceName}</div>
	{#if review.actualS !== null}
		<div
			class="mt-1.5 num text-[72px] leading-[0.9] font-extrabold tracking-[-0.02em] lg:text-[84px]"
			data-testid="actual-time"
		>
			{formatDuration(review.actualS)}
		</div>
		<p class="mt-2 text-[13px]" data-testid="actual-delta">
			{#if review.deltaS !== null && Math.abs(review.deltaS) >= 1}
				<b>
					{review.deltaS > 0
						? m.rr_slower({ d: formatLeg(Math.abs(review.deltaS)) })
						: m.rr_faster({ d: formatLeg(Math.abs(review.deltaS)) })}
				</b>
				<span class="text-muted">{m.rr_than_plan({ plan: formatDuration(review.plannedS) })}</span>
			{:else}
				<b>{m.rr_on_plan()}</b>
				<span class="text-muted">{m.rr_vs_plan({ plan: formatDuration(review.plannedS) })}</span>
			{/if}
		</p>
	{:else}
		<p class="mt-2 text-sm text-muted">
			{m.rr_add_every({ plan: formatDuration(review.plannedS) })}
		</p>
	{/if}
</section>

<div class="flex flex-col gap-2.5 px-4 pt-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:px-8">
	<div class="flex flex-col gap-2.5 lg:gap-4">
		<!-- Legs -->
		<section
			class="{card} px-4 pt-1.5 pb-2"
			aria-label={m.rr_legs_aria()}
			data-testid="review-legs"
		>
			<div class="{row} min-h-[30px] border-t-0 text-[11px] font-semibold text-muted">
				<span></span><span class="text-right">{m.rr_plan()}</span><span class="text-right">
					{m.rr_actual()}
				</span><span class="text-right"> Δ </span>
			</div>
			{#each review.legs as l (l.leg)}
				<div class={row} data-testid="leg-{l.leg}">
					<span class="font-semibold {legColor[l.leg]}">{legLabel(l.leg)}</span>
					<span class={v}>{formatLeg(l.plannedS)}</span>
					<span class={v}>{formatLeg(l.actualS)}</span>
					<span class="text-right num text-[15px] font-extrabold {deltaColor(l.deltaS)}">
						{formatDelta(l.deltaS)}
					</span>
				</div>
			{/each}
			{#if result.actual.hr.bike || result.actual.hr.run || result.actual.hr.swim}
				<p class="border-t border-line-soft pt-2 text-xs text-muted">
					{m.rr_avg_hr()}
					{[
						result.actual.hr.swim && `${m.leg_swim()} ${result.actual.hr.swim}`,
						result.actual.hr.bike && `${m.leg_bike()} ${result.actual.hr.bike}`,
						result.actual.hr.run && `${m.leg_run()} ${result.actual.hr.run}`
					]
						.filter(Boolean)
						.join(' · ')} bpm
				</p>
			{/if}
		</section>

		{#if climbs.length}
			<section class="{card} p-4" aria-label={m.rr_climbs()} data-testid="review-climbs">
				<span class="{tag} text-accent-dark">{m.rr_climbs()}</span>
				<div class="mt-3 grid grid-cols-2 gap-3">
					{#each climbs as c (c.sectionIndex)}
						<div>
							<div class="mb-1.5 text-xs text-muted">
								{sectionLabel(c)} · {m.rr_loop_lower({ n: c.loop })}
							</div>
							<div class="flex h-[70px] items-end gap-1.5" aria-hidden="true">
								<div
									class="w-[34px] rounded-t-md bg-[#E6E6E0]"
									style:height="{Math.round(((c.capW ?? 0) / climbMax) * 70)}px"
								></div>
								<div
									class="w-[34px] rounded-t-md bg-accent"
									style:height="{Math.round(((c.actualW ?? 0) / climbMax) * 70)}px"
								></div>
							</div>
							<div class="mt-1.5 text-xs">
								<span class="num text-[17px] font-extrabold">{c.actualW} W</span>
								<span class="text-muted">{m.rr_vs_cap({ w: c.capW ?? 0 })}</span>
							</div>
						</div>
					{/each}
				</div>
				<div class="mt-2.5 flex gap-3.5 text-[11px] text-muted">
					<span class="flex items-center gap-1.5">
						<span class="h-2.5 w-2.5 rounded-sm bg-[#E6E6E0]"></span>{m.rr_plan()}
					</span>
					<span class="flex items-center gap-1.5">
						<span class="h-2.5 w-2.5 rounded-sm bg-accent"></span>{m.rr_actual()}
					</span>
				</div>
			</section>
		{/if}

		{#if hasSections}
			<section class="{card} p-4" aria-label={m.rr_sections()} data-testid="review-sections">
				<span class="{tag} text-accent-dark">{m.rr_sections()}</span>
				<div class="mt-2 overflow-x-auto">
					<table class="w-full min-w-[300px] text-[13px]">
						<thead>
							<tr class="text-[11px] text-muted">
								<th class="py-1 text-left font-semibold">{m.desktop_th_section()}</th>
								<th class="py-1 text-right font-semibold">{m.rr_plan_w()}</th>
								<th class="py-1 text-right font-semibold">{m.rr_actual_w()}</th>
								<th class="py-1 text-right font-semibold">{m.pdf_th_time()}</th>
								<th class="py-1 text-right font-semibold">Δ</th>
							</tr>
						</thead>
						<tbody>
							{#each review.bikeSections as s (s.sectionIndex)}
								<tr class="border-t border-line-soft" data-testid="section-row">
									<td class="py-2 pr-2">
										<span class="font-semibold">{sectionLabel(s)}</span>
										<span class="block text-[11px] text-muted">
											{m.plan_loop({ n: s.loop })} · {formatKm(
												plan.bike.sections.find((x) => x.sectionIndex === s.sectionIndex)?.startM ??
													0,
												0
											)}–{formatKm(
												plan.bike.sections.find((x) => x.sectionIndex === s.sectionIndex)?.endM ??
													0,
												0
											)} km
										</span>
									</td>
									<td class="py-2 text-right num text-[15px] font-extrabold">
										{s.plannedW ?? (s.kind === 'descent' ? m.plan_spin() : '–')}
									</td>
									<td
										class="py-2 text-right num text-[15px] font-extrabold {s.overCap !== null &&
										s.overCap > 0.03
											? 'text-accent-dark'
											: ''}"
									>
										{s.actualW ?? '–'}
									</td>
									<td class="py-2 text-right num text-[15px] font-extrabold">
										{formatLeg(s.actualS)}
									</td>
									<td class="py-2 text-right num text-[13px] font-bold {deltaColor(s.deltaS)}">
										{formatDelta(s.deltaS)}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				{#if result.actual.bike.avgW}
					<p class="mt-2 text-xs text-muted">
						{m.rr_ridden({
							avg: result.actual.bike.avgW,
							np: result.actual.bike.npW ?? '–',
							pavg: plan.bike.avgW ?? '–',
							pnp: plan.bike.npW ?? '–'
						})}
					</p>
				{/if}
			</section>
		{/if}
	</div>

	<div class="flex flex-col gap-2.5 lg:gap-4">
		<!-- Verdict + calibration -->
		<section
			class="rounded-[20px] bg-ink p-4 text-white"
			aria-label={m.rr_next_plan()}
			data-testid="review-verdict"
		>
			<div class="{tag} text-accent-soft">{m.rr_next_plan()}</div>
			<p class="mt-2 text-[15px] leading-[1.45] font-semibold" data-testid="verdict-headline">
				{reviewHeadline(review)}
			</p>
			{#if review.details.length}
				<ul class="mt-1.5 flex flex-col gap-1 text-sm leading-[1.45] text-[#D5D8DE]">
					{#each reviewDetails(review) as d (d)}<li>{d}</li>{/each}
				</ul>
			{/if}
			<p class="mt-2 text-sm leading-[1.45]">{nextPlanLine(suggestions)}</p>

			{#if suggestions.length}
				<fieldset class="mt-3 flex flex-col gap-1.5" data-testid="calibration">
					<legend class="sr-only">{m.rr_numbers_next()}</legend>
					{#each suggestions as s (s.key)}
						{@const t = suggestionText(s)}
						<label class="flex min-h-11 items-start gap-3 rounded-xl bg-white/5 px-3 py-2 text-sm">
							<input
								type="checkbox"
								bind:checked={chosen[s.key]}
								class="mt-0.5 h-5 w-5 shrink-0 accent-[#FF5A1F]"
							/>
							<span>
								<span class="font-semibold">{t.label}</span>
								<span class="ml-1 num text-[15px]">{t.from} → {t.to}</span>
								<span class="block text-xs text-[#A3A8B3]">{calibrationReason(s)}</span>
							</span>
						</label>
					{/each}
				</fieldset>
				<button
					type="button"
					onclick={applyCalibration}
					disabled={calBusy || !suggestions.some((s) => chosen[s.key])}
					class="mt-3 flex h-12 w-full items-center justify-center rounded-2xl bg-accent text-sm font-bold text-ink disabled:opacity-40"
				>
					{m.rr_use_numbers()}
				</button>
			{/if}
			{#if result.calibration.notes.length}
				<ul class="mt-2 flex flex-col gap-1 text-xs text-[#A3A8B3]">
					{#each calibrationNotes(result.calibration) as n (n)}<li>{n}</li>{/each}
				</ul>
			{/if}
			{#if calMessage}
				<p
					role="status"
					class="mt-2 text-sm font-semibold text-accent-soft"
					data-testid="calibration-saved"
				>
					{calMessage}
				</p>
			{/if}
			{#if calError}<p role="alert" class="mt-2 text-sm text-[#FCA5A5]">{calError}</p>{/if}
			<div class="mt-2.5 text-xs text-[#A3A8B3]" data-testid="learns-from">
				{#if (learned ?? racesCount) > 0}
					{(learned ?? racesCount) === 1
						? m.rr_learns_one()
						: m.rr_learns_n({ n: learned ?? racesCount })}
				{:else}
					{m.rr_nothing_changes()}
				{/if}
			</div>
		</section>

		{#if chart}
			<section class="{card} p-4" aria-label={m.rr_run_pace()} data-testid="review-run">
				<div class="flex items-baseline justify-between">
					<span class={tag}>{m.rr_run_pace()}</span>
					<span class="text-[11px] text-muted">{m.rr_faster_up()}</span>
				</div>
				<svg
					viewBox="0 0 {W} {H}"
					class="mt-2.5 block h-[70px] w-full"
					preserveAspectRatio="none"
					role="img"
					aria-label={review.runFadeFromKm
						? m.rr_run_aria_fade({ km: review.runFadeFromKm })
						: m.rr_run_aria()}
				>
					<g stroke="#EEEEE8" stroke-width="1"><path d="M0 12H{W}M0 28H{W}M0 44H{W}" /></g>
					<polyline
						points={chart.planned}
						fill="none"
						stroke="#B9B9B0"
						stroke-width="2"
						stroke-dasharray="4 4"
						vector-effect="non-scaling-stroke"
					/>
					<polyline
						points={chart.actual}
						fill="none"
						stroke="#0E1116"
						stroke-width="2.4"
						stroke-linejoin="round"
						vector-effect="non-scaling-stroke"
					/>
					{#if chart.fade}<circle cx={chart.fade.cx} cy={chart.fade.cy} r="4" fill="#FF5A1F" />{/if}
				</svg>
				<div class="mt-1 flex justify-between text-[11px] text-muted">
					<span>km 1</span>
					{#if review.runFadeFromKm}<span>{m.rr_fade_from({ km: review.runFadeFromKm })}</span>{/if}
					<span>km {kmPaces.length}</span>
				</div>
				{#if review.runBlocks.some((b) => b.actualPaceSPerKm !== null)}
					<div class="mt-3 grid grid-cols-3 gap-2" data-testid="run-blocks">
						{#each review.runBlocks as b (b.index)}
							<div class="rounded-xl bg-ground px-2.5 py-2">
								<div class="text-[11px] font-semibold text-muted">{runBlockLabel(b.label)}</div>
								<div class="num text-[17px] font-extrabold">
									{b.actualPaceSPerKm !== null ? formatPace(b.actualPaceSPerKm) : '–'}
								</div>
								<div class="text-[11px] text-muted">
									{m.rr_plan_pace({ pace: formatPace(b.plannedPaceSPerKm) })}
								</div>
							</div>
						{/each}
					</div>
				{/if}
			</section>
		{/if}

		<!-- Fuel self-report -->
		<section class="{card} p-4" aria-labelledby="fuel-q" data-testid="review-fuel">
			<h2 id="fuel-q" class={tag}>
				{m.rr_fuel_check()}
				<span class="font-medium tracking-normal text-muted normal-case">
					· {m.new_optional()}
				</span>
			</h2>
			{#each fuelQuestions as fq (fq.key)}
				<div class="mt-3">
					<p class="text-[13px] font-semibold">{fq.q}</p>
					<div role="group" aria-label={fq.q} class="mt-1.5 flex flex-wrap gap-1.5">
						{#each fq.options as [val, label] (val)}
							<button
								type="button"
								aria-pressed={fuel[fq.key] === val}
								onclick={() => (fuel = { ...fuel, [fq.key]: fuel[fq.key] === val ? null : val })}
								class="min-h-11 rounded-xl border px-3 text-sm font-semibold {fuel[fq.key] === val
									? 'border-ink bg-ink text-white'
									: 'border-line bg-card'}"
							>
								{label}
							</button>
						{/each}
					</div>
				</div>
			{/each}
			<button
				type="button"
				onclick={saveFuel}
				class="mt-3 h-11 w-full rounded-2xl border border-ink text-sm font-bold"
			>
				{m.rr_save_answers()}
			</button>
			{#if fuelMessage}<p role="status" class="mt-2 text-xs text-muted">{fuelMessage}</p>{/if}
		</section>

		{#if result.files.length}
			<div class="px-1 text-xs text-muted" data-testid="kept-files">
				<p>
					{result.files.length === 1 ? m.rr_kept_one() : m.rr_kept_n({ n: result.files.length })}
				</p>
				<ul class="mt-1 flex flex-col gap-1">
					{#each result.files as f (f.slot)}
						<li data-testid="kept-file">
							{f.sport ? `${sportLabel(f.sport)} · ` : ''}{f.fileName ?? m.rr_file_n({ n: f.slot })}
							({(f.bytes / 1024).toFixed(0)} KB) ·
							<a
								href="{resolve('/api/races/[id]/review/file', { id: raceId })}?slot={f.slot}"
								class="font-semibold text-ink"
								data-sveltekit-reload
							>
								{m.export_download()}
							</a>
							·
							<button
								type="button"
								onclick={() => removeFile(f.slot)}
								class="font-semibold text-ink underline"
							>
								{m.new_remove()}
							</button>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
	</div>
</div>
