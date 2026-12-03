<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import type { AidStation } from '#lib/engine-client.ts';
	import { MAX_AID_LABEL, MAX_AID_STATIONS, validateAidStations } from '#lib/aid-stations.ts';
	import { formatKm, parseNumber } from '#lib/format.ts';

	let {
		sport,
		stations,
		distanceM,
		onSave
	}: {
		sport: 'Bike' | 'Run';
		stations: AidStation[];
		distanceM: number;
		/** Persist the validated, sorted list. Throws an Error with a user-readable message. */
		onSave: (list: AidStation[]) => Promise<void>;
	} = $props();

	interface Row {
		km: string;
		label: string;
		source: AidStation['source'];
	}

	const toRows = (list: AidStation[]): Row[] =>
		list.map((s) => ({ km: String(Math.round(s.atM) / 1000), label: s.label, source: s.source }));

	// svelte-ignore state_referenced_locally
	// eslint-disable-next-line svelte/prefer-writable-derived -- rows are mutated in place
	let rows = $state<Row[]>(toRows(stations));
	// Re-sync when the saved stations change (after a save the server may have rounded them).
	$effect(() => {
		rows = toRows(stations);
	});
	let error = $state('');
	let message = $state('');
	let busy = $state(false);
	const id = $derived(sport.toLowerCase());
	const t = $derived(
		sport === 'Bike'
			? {
					title: m.aid_bike_title(),
					km: (n: number) => m.aid_bike_km({ n }),
					name: (n: number) => m.aid_bike_name({ n }),
					del: (n: number) => m.aid_bike_delete({ n }),
					add: m.aid_bike_add(),
					save: m.aid_bike_save()
				}
			: {
					title: m.aid_run_title(),
					km: (n: number) => m.aid_run_km({ n }),
					name: (n: number) => m.aid_run_name({ n }),
					del: (n: number) => m.aid_run_delete({ n }),
					add: m.aid_run_add(),
					save: m.aid_run_save()
				}
	);

	function add() {
		error = message = '';
		if (rows.length >= MAX_AID_STATIONS) {
			error = m.aid_err_max({ max: MAX_AID_STATIONS });
			return;
		}
		rows.push({ km: '', label: m.aid_default_label(), source: 'user' });
	}

	function remove(i: number) {
		error = message = '';
		rows.splice(i, 1);
	}

	/** Parses the rows into a sorted list, or returns the first problem. */
	function build(): { list: AidStation[] } | { problem: string } {
		const list: AidStation[] = [];
		for (const [i, r] of rows.entries()) {
			const km = parseNumber(r.km);
			if (km === null) return { problem: m.aid_err_km({ n: i + 1 }) };
			list.push({ atM: Math.round(km * 1000), label: r.label.trim(), source: r.source });
		}
		list.sort((a, b) => a.atM - b.atM);
		const problem = validateAidStations(list, distanceM);
		return problem ? { problem } : { list };
	}

	async function save(e: SubmitEvent) {
		e.preventDefault();
		error = message = '';
		const built = build();
		if ('problem' in built) {
			error = built.problem;
			return;
		}
		busy = true;
		try {
			await onSave(built.list);
			message = m.aid_saved();
		} catch (err) {
			error = err instanceof Error && err.message ? err.message : m.aid_save_error();
		} finally {
			busy = false;
		}
	}

	const field = 'h-11 rounded-xl border border-[#DCDCD5] bg-white px-3 text-sm';
</script>

<form
	onsubmit={save}
	aria-labelledby="aid-{id}-h"
	data-testid="aid-editor-{id}"
	class="rounded-[14px] border border-line bg-white p-3.5"
>
	<h3 id="aid-{id}-h" class="text-sm font-semibold">
		{t.title}
		<span class="font-normal text-muted">· {m.aid_course_km({ km: formatKm(distanceM) })}</span>
	</h3>
	{#if rows.length === 0}
		<p class="mt-1 text-xs text-muted">{m.aid_none()}</p>
	{/if}
	<ul class="mt-2 flex flex-col gap-2">
		{#each rows as row, i (i)}
			<li class="flex items-center gap-2">
				<input
					bind:value={row.km}
					inputmode="decimal"
					aria-label={t.km(i + 1)}
					class="{field} w-20 shrink-0 num font-extrabold"
				/>
				<input
					bind:value={row.label}
					maxlength={MAX_AID_LABEL}
					aria-label={t.name(i + 1)}
					class="{field} min-w-0 flex-1"
				/>
				<button
					type="button"
					onclick={() => remove(i)}
					aria-label={t.del(i + 1)}
					class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg"
				>
					<svg
						width="16"
						height="16"
						viewBox="0 0 24 24"
						aria-hidden="true"
						fill="none"
						stroke="#0E1116"
						stroke-width="2.4"
						stroke-linecap="round"
					>
						<path d="M6 6l12 12M18 6L6 18" />
					</svg>
				</button>
			</li>
		{/each}
	</ul>
	<div class="mt-3 grid grid-cols-2 gap-2">
		<button
			type="button"
			onclick={add}
			class="h-11 rounded-xl border border-[#DCDCD5] bg-white text-sm font-semibold"
		>
			{t.add}
		</button>
		<button
			type="submit"
			disabled={busy}
			class="h-11 rounded-xl bg-ink text-sm font-semibold text-white disabled:opacity-40"
		>
			{t.save}
		</button>
	</div>
	{#if error}
		<p role="alert" class="mt-2 text-xs font-medium text-[#B42318]">{error}</p>
	{/if}
	{#if message}
		<p role="status" class="mt-2 text-xs font-medium text-muted">{message}</p>
	{/if}
</form>
