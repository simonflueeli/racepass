<script lang="ts">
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

	function add() {
		error = message = '';
		if (rows.length >= MAX_AID_STATIONS) {
			error = `Use at most ${MAX_AID_STATIONS} aid stations.`;
			return;
		}
		rows.push({ km: '', label: 'Aid station', source: 'user' });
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
			if (km === null) return { problem: `Enter a distance in km for aid station ${i + 1}.` };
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
			message = 'Saved. Your plan was recalculated.';
		} catch (err) {
			error = err instanceof Error && err.message ? err.message : 'Could not save.';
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
		{sport} aid stations
		<span class="font-normal text-muted">· course {formatKm(distanceM)} km</span>
	</h3>
	{#if rows.length === 0}
		<p class="mt-1 text-xs text-muted">None yet.</p>
	{/if}
	<ul class="mt-2 flex flex-col gap-2">
		{#each rows as row, i (i)}
			<li class="flex items-center gap-2">
				<input
					bind:value={row.km}
					inputmode="decimal"
					aria-label="{sport} aid station {i + 1} km"
					class="{field} w-20 shrink-0 num font-extrabold"
				/>
				<input
					bind:value={row.label}
					maxlength={MAX_AID_LABEL}
					aria-label="{sport} aid station {i + 1} name"
					class="{field} min-w-0 flex-1"
				/>
				<button
					type="button"
					onclick={() => remove(i)}
					aria-label="Delete {sport.toLowerCase()} aid station {i + 1}"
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
			Add {sport.toLowerCase()} aid station
		</button>
		<button
			type="submit"
			disabled={busy}
			class="h-11 rounded-xl bg-ink text-sm font-semibold text-white disabled:opacity-40"
		>
			Save {sport.toLowerCase()} aid stations
		</button>
	</div>
	{#if error}
		<p role="alert" class="mt-2 text-xs font-medium text-[#B42318]">{error}</p>
	{/if}
	{#if message}
		<p role="status" class="mt-2 text-xs font-medium text-muted">{message}</p>
	{/if}
</form>
