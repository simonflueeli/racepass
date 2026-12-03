<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import Cta from '#lib/components/app/Cta.svelte';
	import CourseCard from '#lib/components/app/CourseCard.svelte';
	import AidStationList from '#lib/components/app/AidStationList.svelte';
	import GpxDrop from '#lib/components/app/GpxDrop.svelte';
	import type { AidStation, Course, DistanceType } from '#lib/engine-client.ts';
	import { clearDraft, loadDraft, patchDraft } from '#lib/draft/store.ts';
	import type { GpxFile } from '#lib/draft/types.ts';
	import { courseFromText, MAX_GPX_BYTES, MAX_LOOPS, raceDistances } from '#lib/plan-flow.ts';
	import { formatKm, formatMeters, parseNumber } from '#lib/format.ts';
	import { courseWarnings, engineErrorText } from '#lib/i18n/engine-text.ts';

	const TYPES = $derived<{ value: DistanceType; label: string }[]>([
		{ value: 'sprint', label: m.new_type_sprint() },
		{ value: 'olympic', label: m.new_type_olympic() },
		{ value: '70.3', label: '70.3' },
		{ value: 'full', label: m.new_type_full() },
		{ value: 'custom', label: m.new_type_custom() }
	]);

	let loaded = $state(false);
	let name = $state('');
	let distanceType = $state<DistanceType>('70.3');
	let customSwim = $state('');
	let customBike = $state('');
	let customRun = $state('');
	let date = $state('');
	let startTime = $state('08:00');

	let bikeFile = $state.raw<GpxFile | null>(null);
	let runFile = $state.raw<GpxFile | null>(null);
	let bikeCourse = $state.raw<Course | null>(null);
	let runCourse = $state.raw<Course | null>(null);
	let aid = $state.raw<AidStation[]>([]);
	let bikeError = $state('');
	let runError = $state('');
	let hasSaved = $state(false);
	/** Manual loop count; null = auto-detected. */
	let bikeLoops = $state<number | null>(null);
	let autoLoops = $state(0);
	let loopsOpen = $state(false);

	const customDistances = $derived({
		swimM: parseNumber(customSwim),
		bikeKm: parseNumber(customBike),
		runKm: parseNumber(customRun)
	});
	const distancesOk = $derived(
		distanceType !== 'custom' ||
			(customDistances.swimM !== null &&
				customDistances.swimM >= 100 &&
				customDistances.swimM <= 10000 &&
				customDistances.bikeKm !== null &&
				customDistances.bikeKm >= 5 &&
				customDistances.bikeKm <= 400 &&
				customDistances.runKm !== null &&
				customDistances.runKm >= 1 &&
				customDistances.runKm <= 100)
	);
	const canContinue = $derived(bikeCourse !== null && date !== '' && distancesOk);

	function raceDetails() {
		return {
			name: name.trim(),
			distanceType,
			customSwimM: parseNumber(customSwim),
			customBikeKm: parseNumber(customBike),
			customRunKm: parseNumber(customRun),
			date,
			startTime
		};
	}

	function fromText(text: string, loops?: number | null): { course?: Course; error?: string } {
		try {
			return { course: courseFromText(text, { loops }) };
		} catch (e) {
			return { error: engineErrorText(e, m.new_err_read()) };
		}
	}

	async function readGpx(file: File): Promise<{ gpx?: GpxFile; error?: string }> {
		if (file.size > MAX_GPX_BYTES) return { error: m.new_err_size() };
		return { gpx: { fileName: file.name, text: await file.text() } };
	}

	async function onBike(file: File) {
		bikeError = '';
		const { gpx, error } = await readGpx(file);
		if (!gpx) return (bikeError = error ?? '');
		const r = fromText(gpx.text);
		if (!r.course) return (bikeError = m.new_err_file({ file: file.name, error: r.error ?? '' }));
		bikeFile = gpx;
		bikeCourse = r.course;
		bikeLoops = null;
		autoLoops = r.course.loops;
		loopsOpen = false;
		aid = r.course.aidStations;
	}

	/** Re-analyse the bike course with a manual loop count (null = auto). Your own aid stations stay. */
	function setLoops(n: number | null) {
		if (!bikeFile) return;
		const r = fromText(bikeFile.text, n);
		if (!r.course) return (bikeError = r.error ?? '');
		bikeError = '';
		bikeLoops = n;
		bikeCourse = r.course;
		aid = [...r.course.aidStations, ...aid.filter((a) => a.source === 'user')].sort(
			(a, b) => a.atM - b.atM
		);
		loopsOpen = false;
	}

	async function onRun(file: File) {
		runError = '';
		const { gpx, error } = await readGpx(file);
		if (!gpx) return (runError = error ?? '');
		const r = fromText(gpx.text);
		if (!r.course) return (runError = m.new_err_file({ file: file.name, error: r.error ?? '' }));
		runFile = gpx;
		runCourse = r.course;
	}

	function addAid(atM: number) {
		const next: AidStation[] = [...aid, { atM, label: m.aid_default_label(), source: 'user' }];
		aid = next.sort((a, b) => a.atM - b.atM);
	}

	function removeAid(i: number) {
		aid = aid.filter((_, j) => j !== i);
	}

	onMount(async () => {
		const d = await loadDraft();
		if (d) {
			hasSaved = true;
			name = d.race.name;
			distanceType = d.race.distanceType;
			customSwim = d.race.customSwimM?.toString() ?? '';
			customBike = d.race.customBikeKm?.toString() ?? '';
			customRun = d.race.customRunKm?.toString() ?? '';
			date = d.race.date;
			startTime = d.race.startTime || '08:00';
			if (d.bikeGpx) {
				const loops = d.bikeLoops ?? null;
				const r = fromText(d.bikeGpx.text, loops);
				if (r.course) {
					bikeFile = d.bikeGpx;
					bikeCourse = r.course;
					bikeLoops = loops;
					autoLoops = loops
						? (fromText(d.bikeGpx.text).course?.loops ?? r.course.loops)
						: r.course.loops;
					aid = d.aidStations ?? r.course.aidStations;
				}
			}
			if (d.runGpx) {
				const r = fromText(d.runGpx.text);
				if (r.course) {
					runFile = d.runGpx;
					runCourse = r.course;
				}
			}
		}
		loaded = true;
	});

	// Autosave the draft (debounced) once the stored one has been restored.
	$effect(() => {
		if (!loaded) return;
		const patch = {
			race: raceDetails(),
			bikeGpx: bikeFile,
			runGpx: runFile,
			bikeLoops,
			aidStations: bikeCourse ? $state.snapshot(aid) : null
		};
		const t = setTimeout(() => {
			void patchDraft(patch);
			hasSaved = true;
		}, 250);
		return () => clearTimeout(t);
	});

	async function next() {
		if (!canContinue) return;
		await patchDraft({
			race: raceDetails(),
			bikeGpx: bikeFile,
			runGpx: runFile,
			bikeLoops,
			aidStations: $state.snapshot(aid)
		});
		await goto(resolve('/plan/new/athlete'));
	}

	async function startOver() {
		await clearDraft();
		name = '';
		distanceType = '70.3';
		customSwim = customBike = customRun = '';
		date = '';
		startTime = '08:00';
		bikeFile = runFile = null;
		bikeCourse = runCourse = null;
		bikeLoops = null;
		autoLoops = 0;
		loopsOpen = false;
		aid = [];
		bikeError = runError = '';
		hasSaved = false;
	}

	const foundCount = $derived(aid.filter((a) => a.source === 'gpx').length);
	const addedCount = $derived(aid.length - foundCount);
	const foundText = $derived(
		(foundCount === 0
			? m.new_aid_none_found()
			: foundCount === 1
				? m.new_aid_found_one()
				: m.new_aid_found({ n: foundCount })) +
			(addedCount > 0 ? ` ${m.new_aid_added({ n: addedCount })}` : '')
	);

	const std = $derived(distanceType === 'custom' ? null : raceDistances({ ...raceDetails() }));
</script>

<svelte:head><title>{m.new_course_title()} · Pacecard</title></svelte:head>

<AppShell>
	<AppHeader label={m.new_step({ n: 1 })} />

	<div class="px-6 pt-3" data-ready={loaded}>
		<h1 class="m-0 num text-[44px] leading-[0.95] font-extrabold tracking-tight uppercase">
			{m.new_course_title()}
		</h1>
		<p class="mt-2.5 text-sm leading-[1.45] text-muted">
			{m.new_course_intro()}
		</p>
	</div>

	<div class="flex flex-col gap-1.5 px-6 pt-4">
		<label for="race" class="text-xs font-semibold text-muted">{m.race_name()}</label>
		<input
			id="race"
			bind:value={name}
			placeholder={m.new_race_placeholder()}
			autocomplete="off"
			class="box-border h-12 rounded-xl border border-[#DCDCD5] bg-white px-3.5 text-[15px] font-semibold"
		/>

		<div role="group" aria-label={m.new_distance()} class="mt-1.5 flex flex-wrap gap-1.5">
			{#each TYPES as t (t.value)}
				<button
					type="button"
					aria-pressed={distanceType === t.value}
					onclick={() => (distanceType = t.value)}
					class="min-h-11 rounded-full px-3 text-xs font-semibold {distanceType === t.value
						? 'bg-ink text-white'
						: 'border border-[#DCDCD5] bg-white text-ink'}"
				>
					{t.label}
				</button>
			{/each}
		</div>
		{#if std}
			<p class="text-xs text-muted">
				{m.new_std_distances({
					swim: formatMeters(std.swimM),
					bike: formatKm(std.bikeM, 0),
					run: formatKm(std.runM, 1)
				})}
			</p>
		{/if}

		{#if distanceType === 'custom'}
			<div class="grid grid-cols-3 gap-2">
				<div class="flex flex-col gap-1">
					<label for="c-swim" class="text-xs font-semibold text-muted">{m.new_swim_m()}</label>
					<input
						id="c-swim"
						bind:value={customSwim}
						inputmode="decimal"
						placeholder="750"
						class="box-border h-11 w-full rounded-xl border border-[#DCDCD5] bg-white px-3 text-sm font-semibold"
					/>
				</div>
				<div class="flex flex-col gap-1">
					<label for="c-bike" class="text-xs font-semibold text-muted">{m.new_bike_km()}</label>
					<input
						id="c-bike"
						bind:value={customBike}
						inputmode="decimal"
						placeholder="20"
						class="box-border h-11 w-full rounded-xl border border-[#DCDCD5] bg-white px-3 text-sm font-semibold"
					/>
				</div>
				<div class="flex flex-col gap-1">
					<label for="c-run" class="text-xs font-semibold text-muted">{m.new_run_km()}</label>
					<input
						id="c-run"
						bind:value={customRun}
						inputmode="decimal"
						placeholder="5"
						class="box-border h-11 w-full rounded-xl border border-[#DCDCD5] bg-white px-3 text-sm font-semibold"
					/>
				</div>
			</div>
			{#if !distancesOk && (customSwim || customBike || customRun)}
				<p class="text-xs font-medium text-[#B42318]">
					{m.new_custom_range()}
				</p>
			{/if}
		{/if}

		<div class="mt-1.5 grid grid-cols-[1fr_auto] gap-2">
			<div class="flex flex-col gap-1">
				<label for="date" class="text-xs font-semibold text-muted">{m.race_date()}</label>
				<input
					id="date"
					type="date"
					bind:value={date}
					class="box-border h-11 w-full rounded-xl border border-[#DCDCD5] bg-white px-3 text-sm font-semibold"
				/>
			</div>
			<div class="flex flex-col gap-1">
				<label for="start" class="text-xs font-semibold text-muted">{m.race_start_time()}</label>
				<input
					id="start"
					type="time"
					bind:value={startTime}
					class="box-border h-11 rounded-xl border border-[#DCDCD5] bg-white px-3 text-sm font-semibold"
				/>
			</div>
		</div>
	</div>

	<div class="flex flex-col gap-2 px-6 pt-[18px]">
		{#if bikeCourse && bikeFile}
			<CourseCard course={bikeCourse} aidStations={aid} onAddAid={addAid} />
			<div class="px-1 text-xs text-muted" data-testid="loops-control">
				{#if loopsOpen}
					<div role="group" aria-label={m.new_loops()} class="flex flex-wrap items-center gap-1.5">
						<button
							type="button"
							aria-pressed={bikeLoops === null}
							onclick={() => setLoops(null)}
							class="min-h-11 rounded-full px-3 text-xs font-semibold {bikeLoops === null
								? 'bg-ink text-white'
								: 'border border-[#DCDCD5] bg-white text-ink'}"
						>
							{m.new_loops_auto({ n: autoLoops })}
						</button>
						{#each Array.from({ length: MAX_LOOPS }, (_, i) => i + 1) as n (n)}
							<button
								type="button"
								aria-pressed={bikeLoops === n}
								aria-label={n === 1 ? m.new_loop_one() : m.new_loops_n({ n })}
								onclick={() => setLoops(n)}
								class="min-h-11 min-w-11 rounded-full px-3 text-xs font-semibold {bikeLoops === n
									? 'bg-ink text-white'
									: 'border border-[#DCDCD5] bg-white text-ink'}"
							>
								{n}
							</button>
						{/each}
					</div>
				{:else}
					{m.new_loops_label()}:
					{bikeLoops === null ? m.new_loops_auto_lower({ n: autoLoops }) : bikeLoops} ·
					<button
						type="button"
						onclick={() => (loopsOpen = true)}
						class="min-h-11 px-1 text-xs font-semibold text-ink underline"
					>
						{m.new_change()}
					</button>
				{/if}
			</div>
			{#each courseWarnings(bikeCourse) as w (w)}
				<p
					role="status"
					class="rounded-xl bg-[#FFF4D6] px-3 py-2 text-xs font-medium text-[#7A4B00]"
				>
					{w}
				</p>
			{/each}
		{/if}
		{#if bikeError}
			<p role="alert" class="rounded-xl bg-[#FDE8E6] px-3 py-2 text-sm font-medium text-[#B42318]">
				{bikeError}
			</p>
		{/if}
	</div>

	<div class="flex flex-col gap-2 px-6 pt-4">
		{#if bikeCourse && bikeFile}
			<div class="flex items-center gap-3 rounded-[14px] border border-line bg-white px-3.5 py-3">
				<svg
					width="20"
					height="20"
					viewBox="0 0 24 24"
					aria-hidden="true"
					fill="none"
					stroke="#0E1116"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M20 6L9 17l-5-5" />
				</svg>
				<div class="min-w-0 grow">
					<div class="truncate text-sm font-semibold">{bikeFile.fileName}</div>
					<div class="text-xs text-muted">
						{foundText} · {m.new_tap_profile()}
					</div>
				</div>
			</div>
			<AidStationList
				aidStations={aid}
				distanceM={bikeCourse.distanceM}
				onAdd={addAid}
				onRemove={removeAid}
			/>
			<GpxDrop label={m.new_replace_bike_label()} onFile={onBike}>{m.new_replace_bike()}</GpxDrop>
		{:else}
			<GpxDrop label={m.new_bike_label()} onFile={onBike} big>
				{m.new_add_bike()} <span class="font-normal text-muted">· {m.new_or_drop()}</span>
			</GpxDrop>
		{/if}

		{#if runCourse && runFile}
			<div class="flex items-center gap-3 rounded-[14px] border border-line bg-white px-3.5 py-3">
				<svg
					width="20"
					height="20"
					viewBox="0 0 24 24"
					aria-hidden="true"
					fill="none"
					stroke="#0E1116"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M20 6L9 17l-5-5" />
				</svg>
				<div class="min-w-0 grow">
					<div class="truncate text-sm font-semibold">{runFile.fileName}</div>
					<div class="text-xs text-muted">
						{m.new_run_course_line({
							km: formatKm(runCourse.distanceM),
							gain: formatMeters(runCourse.gainM)
						})}
					</div>
				</div>
				<button
					type="button"
					onclick={() => {
						runFile = null;
						runCourse = null;
					}}
					class="min-h-11 rounded-lg px-2 text-xs font-semibold text-muted"
				>
					{m.new_remove()}
				</button>
			</div>
		{:else}
			<GpxDrop label={m.new_run_label()} onFile={onRun}>
				{m.new_add_run()} <span class="font-normal text-muted">({m.new_optional()})</span>
			</GpxDrop>
		{/if}
		{#if runCourse}
			{#each courseWarnings(runCourse) as w (w)}
				<p
					role="status"
					class="rounded-xl bg-[#FFF4D6] px-3 py-2 text-xs font-medium text-[#7A4B00]"
				>
					{m.new_run_course_warning({ w })}
				</p>
			{/each}
		{/if}
		{#if runError}
			<p role="alert" class="rounded-xl bg-[#FDE8E6] px-3 py-2 text-sm font-medium text-[#B42318]">
				{runError}
			</p>
		{/if}
	</div>

	<div class="mt-auto px-6 pt-4 pb-7">
		<Cta arrow disabled={!canContinue} onclick={next}>{m.new_continue()}</Cta>
		{#if !canContinue}
			<p class="mt-2 text-center text-xs text-muted">
				{bikeCourse ? m.new_need_date() : m.new_need_bike()}
			</p>
		{/if}
		{#if hasSaved || bikeFile}
			<button
				type="button"
				onclick={startOver}
				class="mx-auto mt-2 flex min-h-11 items-center px-3 text-xs font-semibold text-muted underline"
			>
				{m.new_start_over()}
			</button>
		{/if}
	</div>
</AppShell>
