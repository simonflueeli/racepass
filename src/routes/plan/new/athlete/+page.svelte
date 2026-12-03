<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import FieldRow from '#lib/components/app/FieldRow.svelte';
	import Segmented from '#lib/components/app/Segmented.svelte';
	import { loadDraft, loadProfile, patchDraft, saveProfile } from '#lib/draft/store.ts';
	import type { AthleteDraft, AthleteProfile, FtpMode } from '#lib/draft/types.ts';
	import type { AthleteInputs } from '#lib/engine-client.ts';
	import { formatHM, formatPace, parseDuration, parseNumber } from '#lib/format.ts';

	type GoalType = 'finish_strong' | 'target';

	let ready = $state(false);
	let goalType = $state<GoalType>('finish_strong');
	let targetText = $state('');
	let swimText = $state('');
	let ftpMode = $state<FtpMode>('ftp');
	let ftpText = $state('');
	let p20Text = $state('');
	let position = $state<'tt' | 'road'>('tt');
	let runText = $state('');
	let weightText = $state('');
	let sweatText = $state('');
	let salt = $state<'normal' | 'salty'>('normal');
	/** Calibrated drag factor from a race review (M7); not edited here, carried along. */
	let cdaFactor = $state<number | undefined>(undefined);
	/** Fuel and run-pacing adjustments learned from race reviews; carried along like cdaFactor. */
	let learned = $state<Pick<AthleteInputs, 'carbsFactor' | 'fluidFactor' | 'runHoldBack'>>({});
	const learnedLines = $derived(
		[
			learned.carbsFactor !== undefined && Math.abs(learned.carbsFactor - 1) >= 0.005
				? m.athlete_learned_carbs({
						d: `${learned.carbsFactor < 1 ? '−' : '+'}${Math.round(Math.abs(learned.carbsFactor - 1) * 100)}`
					})
				: '',
			learned.fluidFactor !== undefined && Math.abs(learned.fluidFactor - 1) >= 0.005
				? m.athlete_learned_fluid({
						d: `${learned.fluidFactor < 1 ? '−' : '+'}${Math.round(Math.abs(learned.fluidFactor - 1) * 100)}`
					})
				: '',
			learned.runHoldBack ? m.athlete_learned_hold_back() : ''
		].filter(Boolean)
	);

	let submitted = $state(false);
	let touched = $state<Record<string, boolean>>({});
	const touch = (k: string) => () => (touched[k] = true);

	function fill(a: Omit<AthleteDraft, 'goal'> & { goal?: AthleteDraft['goal'] }) {
		if (a.goal) {
			goalType = a.goal.type;
			if (a.goal.type === 'target') targetText = formatHM(a.goal.timeS);
		}
		swimText = formatPace(a.inputs.swimPaceSPer100m);
		ftpMode = a.ftpMode;
		if (a.ftpMode === 'ftp' && a.inputs.ftpW) ftpText = String(a.inputs.ftpW);
		if (a.ftpMode === '20min' && a.twentyMinW) p20Text = String(a.twentyMinW);
		position = a.inputs.position;
		runText = formatPace(a.inputs.runThresholdSPerKm);
		weightText = String(a.inputs.weightKg);
		sweatText = String(a.inputs.sweatLPerH);
		salt = a.inputs.salty ? 'salty' : 'normal';
		cdaFactor = a.inputs.cdaFactor;
		learned = Object.fromEntries(
			(['carbsFactor', 'fluidFactor', 'runHoldBack'] as const)
				.filter((k) => a.inputs[k] !== undefined)
				.map((k) => [k, a.inputs[k]])
		);
	}

	/** Signed in: the account copy of the profile (updated by a review), or null. */
	async function accountProfile(): Promise<{ inputs: AthleteInputs; updatedAt: number } | null> {
		try {
			const res = await fetch('/api/me/profile');
			if (!res.ok) return null;
			type Body = { profile: { inputs: AthleteInputs; updatedAt: number } | null };
			return (await res.json<Body>()).profile;
		} catch {
			return null;
		}
	}

	onMount(async () => {
		const d = await loadDraft();
		if (!d?.bikeGpx) {
			await goto(resolve('/plan/new'), { replaceState: true });
			return;
		}
		if (d.athlete) fill(d.athlete);
		else {
			const [local, account] = await Promise.all([loadProfile(), accountProfile()]);
			// The newer of the device and account copies (a review may have updated the account).
			let profile: AthleteProfile | null = local;
			if (account && account.updatedAt > (local?.updatedAt ?? 0)) {
				profile = {
					inputs: account.inputs,
					// The account stores the derived FTP, so a 20-minute entry comes back as FTP.
					ftpMode: account.inputs.ftpW === null ? 'none' : 'ftp',
					twentyMinW: null,
					updatedAt: account.updatedAt
				};
			}
			if (profile) fill(profile);
		}
		ready = true;
	});

	function range(v: number | null, lo: number, hi: number): v is number {
		return v !== null && v >= lo && v <= hi;
	}

	const swimS = $derived(parseDuration(swimText));
	const runS = $derived(parseDuration(runText));
	const targetS = $derived(parseDuration(targetText, { twoPart: 'hm' }));
	const ftpRaw = $derived(parseNumber(ftpText));
	const p20Raw = $derived(parseNumber(p20Text));
	const weight = $derived(parseNumber(weightText));
	const sweat = $derived(parseNumber(sweatText));
	const ftpFrom20 = $derived(p20Raw !== null ? Math.round(p20Raw * 0.95) : null);

	const errors = $derived({
		target: goalType === 'target' && !range(targetS, 1800, 17 * 3600) ? m.athlete_err_target() : '',
		swim: !range(swimS, 60, 240) ? m.athlete_err_swim() : '',
		ftp:
			ftpMode === 'ftp' && !(ftpRaw !== null && range(Math.round(ftpRaw), 80, 500))
				? m.athlete_err_ftp()
				: '',
		p20:
			ftpMode === '20min' && !(ftpFrom20 !== null && range(ftpFrom20, 80, 500))
				? m.athlete_err_p20()
				: '',
		run: !range(runS, 150, 540) ? m.athlete_err_run() : '',
		weight: !range(weight, 35, 150) ? m.athlete_err_weight() : '',
		sweat: !range(sweat, 0.2, 2.5) ? m.athlete_err_sweat() : ''
	});
	const show = (k: keyof typeof errors) => (submitted || touched[k] ? errors[k] : '');
	const hasErrors = $derived(Object.values(errors).some(Boolean));

	async function submit() {
		submitted = true;
		if (hasErrors) {
			await tick();
			document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
			return;
		}
		const ftpW =
			ftpMode === 'none' ? null : ftpMode === '20min' ? ftpFrom20 : Math.round(ftpRaw as number);
		const athlete: AthleteDraft = {
			goal:
				goalType === 'target'
					? { type: 'target', timeS: targetS as number }
					: { type: 'finish_strong' },
			ftpMode,
			twentyMinW: ftpMode === '20min' ? p20Raw : null,
			inputs: {
				swimPaceSPer100m: swimS as number,
				ftpW,
				position,
				runThresholdSPerKm: runS as number,
				weightKg: weight as number,
				sweatLPerH: sweat as number,
				salty: salt === 'salty',
				...(cdaFactor !== undefined ? { cdaFactor } : {}),
				...learned
			}
		};
		await patchDraft({ athlete });
		await saveProfile({
			inputs: athlete.inputs,
			ftpMode,
			twentyMinW: athlete.twentyMinW,
			updatedAt: Date.now()
		});
		await goto(resolve('/plan/new/prediction'));
	}

	const linkCls =
		'flex min-h-11 items-center gap-1.5 text-[13px] font-semibold text-[#3F4450] underline';
</script>

<svelte:head><title>{m.athlete_title()} · Pacecard</title></svelte:head>

<AppShell>
	<AppHeader
		backHref={resolve('/plan/new')}
		backLabel={m.athlete_back()}
		label={m.new_step({ n: 2 })}
	/>

	<div class="px-6 pt-1" data-ready={ready}>
		<h1 class="m-0 num text-[44px] leading-[0.95] font-extrabold uppercase">{m.athlete_title()}</h1>
		<p class="mt-2 text-sm leading-[1.45] text-muted">
			{m.athlete_intro()}
		</p>
	</div>

	{#if ready}
		<form
			class="flex grow flex-col"
			novalidate
			onsubmit={(e) => {
				e.preventDefault();
				void submit();
			}}
		>
			<div class="px-6 pt-[18px]">
				<div class="mb-2 text-xs font-semibold text-muted">{m.athlete_goal()}</div>
				<Segmented
					variant="big"
					label={m.athlete_goal()}
					bind:value={goalType}
					options={[
						{ value: 'finish_strong', label: m.athlete_finish_strong() },
						{ value: 'target', label: m.athlete_target_time() }
					]}
				/>
			</div>

			<div class="mx-6 mt-4 overflow-hidden rounded-[20px] border border-line bg-white">
				{#if goalType === 'target'}
					<FieldRow
						first
						id="target"
						label={m.athlete_target_finish()}
						unit="h:mm"
						dot="#FF8A5C"
						inputmode="text"
						placeholder="5:00"
						bind:value={targetText}
						error={show('target')}
						onblur={touch('target')}
					/>
				{/if}
				<FieldRow
					first={goalType !== 'target'}
					id="css"
					label={m.athlete_swim_pace()}
					unit="/100 m"
					dot="#2F6BFF"
					inputmode="text"
					placeholder="1:50"
					bind:value={swimText}
					error={show('swim')}
					onblur={touch('swim')}
				/>

				{#if ftpMode === 'ftp'}
					<FieldRow
						id="ftp"
						label={m.athlete_ftp()}
						unit={m.athlete_watts()}
						dot="#FF5A1F"
						inputmode="numeric"
						placeholder="280"
						bind:value={ftpText}
						error={show('ftp')}
						onblur={touch('ftp')}
					/>
				{:else if ftpMode === '20min'}
					<FieldRow
						id="p20"
						label={m.athlete_p20()}
						unit={m.athlete_watts()}
						dot="#FF5A1F"
						inputmode="numeric"
						placeholder="295"
						bind:value={p20Text}
						error={show('p20')}
						onblur={touch('p20')}
					/>
					<p class="border-t border-line-soft py-2 pr-4 pl-9 text-xs text-muted">
						{ftpFrom20 !== null && errors.p20 === ''
							? m.athlete_ftp_from_20({ w: ftpFrom20 })
							: m.athlete_ftp_is_95()}
					</p>
				{:else}
					<div class="flex min-h-[54px] items-center gap-3 border-t border-line-soft px-4">
						<span class="h-2 w-2 shrink-0 rounded-[2px] bg-accent"></span>
						<span class="grow text-sm font-semibold">{m.athlete_bike_power()}</span>
						<span class="text-xs text-muted">{m.athlete_no_power()}</span>
					</div>
				{/if}

				<div class="flex min-h-[54px] items-center gap-3 border-t border-line-soft pr-4 pl-9">
					<span class="grow text-sm font-semibold">{m.athlete_position()}</span>
					<Segmented
						label={m.athlete_bike_position()}
						bind:value={position}
						options={[
							{ value: 'tt', label: m.athlete_tt() },
							{ value: 'road', label: m.athlete_road() }
						]}
					/>
				</div>
				{#if cdaFactor !== undefined && Math.abs(cdaFactor - 1) >= 0.005}
					<p
						class="border-t border-line-soft py-2 pr-4 pl-9 text-xs text-muted"
						data-testid="cda-note"
					>
						{m.athlete_cda_note({
							d: `${cdaFactor > 1 ? '+' : '−'}${Math.round(Math.abs(cdaFactor - 1) * 100)}`,
							position: position === 'tt' ? m.athlete_pos_tt() : m.athlete_pos_road()
						})}
					</p>
				{/if}

				<FieldRow
					id="thr"
					label={m.athlete_run_threshold()}
					unit="/km"
					dot="#0E1116"
					inputmode="text"
					placeholder="4:25"
					bind:value={runText}
					error={show('run')}
					onblur={touch('run')}
				/>
				<FieldRow
					id="kg"
					label={m.athlete_weight()}
					unit="kg"
					dot="#B9B9B0"
					inputmode="decimal"
					placeholder="74"
					bind:value={weightText}
					error={show('weight')}
					onblur={touch('weight')}
				/>
				<FieldRow
					id="sweat"
					label={m.athlete_sweat()}
					unit="L / h"
					indent
					inputmode="decimal"
					placeholder="0.9"
					bind:value={sweatText}
					error={show('sweat')}
					onblur={touch('sweat')}
				/>

				<div class="flex min-h-[54px] items-center gap-3 border-t border-line-soft pr-4 pl-9">
					<span class="grow text-sm font-semibold">{m.athlete_salty_q()}</span>
					<Segmented
						label={m.athlete_salt_loss()}
						bind:value={salt}
						options={[
							{ value: 'normal', label: m.athlete_normal() },
							{ value: 'salty', label: m.athlete_salty() }
						]}
					/>
				</div>
				{#if learnedLines.length}
					<p
						class="border-t border-line-soft py-2 pr-4 pl-9 text-xs text-muted"
						data-testid="learned-note"
					>
						{m.athlete_learned({ list: learnedLines.join(', ') })}
					</p>
				{/if}
			</div>

			<div class="px-6 pt-2.5">
				{#if ftpMode === 'ftp'}
					<button type="button" class={linkCls} onclick={() => (ftpMode = '20min')}>
						<svg
							width="16"
							height="16"
							viewBox="0 0 24 24"
							aria-hidden="true"
							fill="none"
							stroke="#3F4450"
							stroke-width="2"
							stroke-linecap="round"
						>
							<circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" />
						</svg>
						{m.athlete_link_20min_long()}
					</button>
					<button type="button" class={linkCls} onclick={() => (ftpMode = 'none')}>
						{m.athlete_link_no_power()}
					</button>
				{:else}
					<button type="button" class={linkCls} onclick={() => (ftpMode = 'ftp')}>
						{m.athlete_link_ftp()}
					</button>
					{#if ftpMode === '20min'}
						<button type="button" class={linkCls} onclick={() => (ftpMode = 'none')}>
							{m.athlete_link_no_power()}
						</button>
					{:else}
						<button type="button" class={linkCls} onclick={() => (ftpMode = '20min')}>
							{m.athlete_link_20min()}
						</button>
					{/if}
				{/if}
			</div>

			<div class="mt-auto px-6 pt-3 pb-7">
				<button
					type="submit"
					class="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-accent text-base font-bold text-ink"
				>
					{m.athlete_submit()}
					<svg
						width="18"
						height="18"
						viewBox="0 0 24 24"
						aria-hidden="true"
						fill="none"
						stroke="#0E1116"
						stroke-width="2.4"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d="M5 12h14M13 6l6 6-6 6" />
					</svg>
				</button>
				{#if submitted && hasErrors}
					<p role="alert" class="mt-2 text-center text-xs font-medium text-[#B42318]">
						{m.athlete_fix()}
					</p>
				{/if}
			</div>
		</form>
	{/if}
</AppShell>
