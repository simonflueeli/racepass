<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import { invalidateAll } from '$app/navigation';
	import type { Prediction } from '#lib/engine-client.ts';
	import { formatLeg, legLabel } from '#lib/review/format.ts';
	import { parseDuration } from '#lib/format.ts';
	import {
		activitySport,
		activityStartMs,
		FitSummaryError,
		mergeActivities,
		summarizeActivity,
		type PlanShape
	} from '#lib/review/fit-summary.ts';
	import { MAX_FIT_DECODE_BYTES, MAX_FIT_FILES, MAX_FIT_UPLOAD_BYTES } from '#lib/review/limits.ts';

	let {
		raceId,
		shape,
		planned,
		onCancel,
		onDone
	}: {
		raceId: string;
		shape: PlanShape;
		planned: Prediction;
		onCancel?: () => void;
		/** Called after a review was saved and the page data reloaded. */
		onDone?: () => void;
	} = $props();

	let keepFile = $state(false);
	let busy = $state(false);
	let status = $state('');
	let error = $state('');
	let manual = $state(false);
	let fileInput = $state<HTMLInputElement>();

	const legs = ['swim', 't1', 'bike', 't2', 'run'] as const;
	const plannedOf = $derived({
		swim: planned.swimS,
		t1: planned.t1S,
		bike: planned.bikeS,
		t2: planned.t2S,
		run: planned.runS
	});
	let splits = $state({ swim: '', t1: '', bike: '', t2: '', run: '' });

	async function send(body: unknown) {
		const res = await fetch(`/api/races/${raceId}/review`, {
			method: 'PUT',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		});
		if (!res.ok) {
			const b = (await res.json().catch(() => ({}))) as { message?: string };
			throw new Error(b.message || m.save_error());
		}
	}

	async function onFiles() {
		const files = [...(fileInput?.files ?? [])];
		if (!files.length) return;
		error = '';
		if (files.some((f) => f.size > MAX_FIT_DECODE_BYTES)) {
			error = m.imp_too_large();
			return;
		}
		busy = true;
		status = m.imp_reading();
		try {
			const { decodeFit } = await import('#lib/review/fit-decode.ts');
			const buffers = await Promise.all(
				files.map(async (f) => new Uint8Array(await f.arrayBuffer()))
			);
			const decoded = buffers.map((b) => decodeFit(b));
			const activity = mergeActivities(decoded);
			const { actual } = summarizeActivity(activity, shape);
			const fileName = files
				.map((f) => f.name)
				.join(', ')
				.slice(0, 255);
			status = m.imp_saving();
			await send({ ...actual, fileName });
			let note = '';
			if (keepFile) {
				// Up to 3 originals (swim, bike, run), in race order; each at most 10 MB.
				const order = files
					.map((f, i) => ({ f, bytes: buffers[i], a: decoded[i] }))
					.sort((x, y) => activityStartMs(x.a) - activityStartMs(y.a));
				const kept = order.slice(0, MAX_FIT_FILES);
				const problems: string[] = [];
				if (order.length > MAX_FIT_FILES) problems.push(m.imp_only_first({ n: MAX_FIT_FILES }));
				status = kept.length > 1 ? m.imp_keeping_files() : m.imp_keeping_file();
				let slot = 0;
				for (const k of kept) {
					if (k.bytes.byteLength > MAX_FIT_UPLOAD_BYTES) {
						problems.push(m.imp_file_too_large({ file: k.f.name }));
						continue;
					}
					slot++;
					const sport = activitySport(k.a);
					const res = await fetch(`/api/races/${raceId}/review/file?slot=${slot}`, {
						method: 'PUT',
						headers: {
							'content-type': 'application/octet-stream',
							'x-file-name': encodeURIComponent(k.f.name),
							...(sport ? { 'x-file-sport': sport } : {})
						},
						body: k.bytes
					});
					if (!res.ok) problems.push(m.imp_file_not_kept({ file: k.f.name }));
				}
				note = problems.length ? `${m.imp_saved()} ${problems.join(' ')}` : '';
			}
			await invalidateAll();
			status = note;
			onDone?.();
		} catch (e) {
			status = '';
			error =
				e instanceof FitSummaryError
					? e.message
					: e instanceof Error && e.message
						? e.message
						: m.new_err_read();
		} finally {
			busy = false;
			if (fileInput) fileInput.value = '';
		}
	}

	const parsed = $derived(
		Object.fromEntries(
			legs.map((k) => [k, splits[k].trim() ? parseDuration(splits[k]) : null])
		) as Record<(typeof legs)[number], number | null>
	);
	const invalid = $derived(legs.filter((k) => splits[k].trim() && parsed[k] === null));

	async function saveManual(e: SubmitEvent) {
		e.preventDefault();
		error = '';
		if (invalid.length) {
			error = m.imp_err_format({ legs: invalid.map((k) => legLabel(k)).join(', ') });
			return;
		}
		if (!legs.some((k) => parsed[k])) {
			error = m.imp_err_one();
			return;
		}
		busy = true;
		try {
			await send({
				source: 'manual',
				fileName: null,
				legs: {
					swimS: parsed.swim,
					t1S: parsed.t1,
					bikeS: parsed.bike,
					t2S: parsed.t2,
					runS: parsed.run
				},
				bike: { avgW: null, npW: null, sections: [] },
				run: { blocks: [], kmPaces: [] },
				hr: { swim: null, bike: null, run: null }
			});
			await invalidateAll();
			onDone?.();
		} catch (err) {
			error = err instanceof Error && err.message ? err.message : m.imp_err_save_splits();
		} finally {
			busy = false;
		}
	}

	const input =
		'mt-1 h-12 w-full rounded-xl border border-line bg-card px-3 text-base text-ink num';
</script>

<section
	class="rounded-[20px] border border-line bg-card p-4"
	aria-labelledby="import-title"
	data-testid="review-import"
>
	<h2 id="import-title" class="text-[11px] font-bold tracking-[0.06em] uppercase">
		{m.imp_title()}
	</h2>
	<p class="mt-2 text-sm leading-[1.45]">
		{m.imp_intro()}
	</p>
	<label
		class="mt-3 flex h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-ink text-[15px] font-bold text-white {busy
			? 'opacity-50'
			: ''}"
	>
		<svg
			width="18"
			height="18"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2.2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<path d="M12 16V4M6 10l6-6 6 6M4 20h16" />
		</svg>
		{m.imp_choose()}
		<input
			bind:this={fileInput}
			type="file"
			accept=".fit,.FIT,application/vnd.ant.fit,application/octet-stream"
			multiple
			disabled={busy}
			onchange={onFiles}
			class="sr-only"
			aria-label={m.imp_file_aria()}
		/>
	</label>
	<label class="mt-3 flex min-h-11 items-start gap-3 text-sm">
		<input
			type="checkbox"
			bind:checked={keepFile}
			class="mt-0.5 h-5 w-5 shrink-0 accent-[#0E1116]"
		/>
		<span>
			<span class="font-semibold">{m.imp_keep()}</span>
			<span class="block text-xs text-muted">
				{m.imp_keep_note()}
			</span>
		</span>
	</label>

	{#if status}
		<p role="status" class="mt-2 text-xs font-medium text-muted" data-testid="import-status">
			{status}
		</p>
	{/if}
	{#if error}
		<p role="alert" class="mt-2 text-xs font-medium text-[#B42318]">{error}</p>
	{/if}

	<div class="mt-3 border-t border-line-soft pt-3">
		{#if !manual}
			<button
				type="button"
				onclick={() => (manual = true)}
				class="min-h-11 text-sm font-semibold underline"
			>
				{m.imp_no_file()}
			</button>
		{:else}
			<form onsubmit={saveManual} aria-label={m.imp_enter_splits()} novalidate>
				<p class="text-xs text-muted">{m.imp_format_hint()}</p>
				<div class="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-5">
					{#each legs as k (k)}
						<div>
							<label for="split-{k}" class="text-xs font-semibold">{legLabel(k)}</label>
							<input
								id="split-{k}"
								bind:value={splits[k]}
								inputmode="numeric"
								placeholder={formatLeg(plannedOf[k])}
								aria-invalid={invalid.includes(k)}
								class={input}
							/>
						</div>
					{/each}
				</div>
				<button
					type="submit"
					disabled={busy}
					class="mt-3 h-12 w-full rounded-2xl border border-ink bg-card text-sm font-bold disabled:opacity-40"
				>
					{m.imp_save_splits()}
				</button>
			</form>
		{/if}
	</div>
	{#if onCancel}
		<button type="button" onclick={onCancel} class="mt-2 min-h-11 text-sm font-semibold text-muted">
			{m.imp_cancel()}
		</button>
	{/if}
</section>
