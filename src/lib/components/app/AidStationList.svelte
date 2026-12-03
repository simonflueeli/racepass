<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import type { AidStation } from '#lib/engine-client.ts';
	import { formatKm, parseNumber } from '#lib/format.ts';

	let {
		aidStations,
		distanceM,
		onAdd,
		onRemove
	}: {
		aidStations: AidStation[];
		distanceM: number;
		onAdd: (atM: number) => void;
		onRemove: (index: number) => void;
	} = $props();

	let kmText = $state('');
	let error = $state('');

	function add() {
		const km = parseNumber(kmText);
		if (km === null || km * 1000 > distanceM) {
			error = m.aidlist_err({ km: formatKm(distanceM) });
			return;
		}
		error = '';
		onAdd(Math.round(km * 1000));
		kmText = '';
	}
</script>

<section aria-labelledby="aid-h" class="rounded-[14px] border border-line bg-white p-3.5">
	<h2 id="aid-h" class="text-sm font-semibold">{m.race_aid_stations()}</h2>
	{#if aidStations.length === 0}
		<p class="mt-1 text-xs text-muted">{m.aidlist_none()}</p>
	{:else}
		<ul class="mt-1">
			{#each aidStations as a, i (i)}
				<li
					class="flex min-h-11 items-center justify-between border-t border-line-soft first:border-t-0"
				>
					<span class="text-sm">
						<span class="num text-base font-extrabold">km {formatKm(a.atM)}</span>
						<span class="text-muted">· {a.label}</span>
					</span>
					<button
						type="button"
						onclick={() => onRemove(i)}
						aria-label={m.aidlist_remove({ km: formatKm(a.atM) })}
						class="flex h-11 w-11 items-center justify-center rounded-lg"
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
	{/if}
	<form
		class="mt-2 flex items-center gap-2"
		onsubmit={(e) => {
			e.preventDefault();
			add();
		}}
	>
		<label for="aid-km" class="sr-only">{m.aidlist_add_label()}</label>
		<input
			id="aid-km"
			bind:value={kmText}
			inputmode="decimal"
			placeholder={m.aidlist_placeholder()}
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={error ? 'aid-err' : undefined}
			class="h-11 min-w-0 flex-1 rounded-xl border border-[#DCDCD5] bg-white px-3 text-sm"
		/>
		<button type="submit" class="h-11 rounded-xl bg-ink px-4 text-sm font-semibold text-white">
			{m.aidlist_add()}
		</button>
	</form>
	{#if error}<p id="aid-err" class="mt-1.5 text-xs font-medium text-[#B42318]">{error}</p>{/if}
</section>
