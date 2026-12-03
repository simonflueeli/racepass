<script lang="ts">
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
				? `carbs ${learned.carbsFactor < 1 ? '−' : '+'}${Math.round(Math.abs(learned.carbsFactor - 1) * 100)}%`
				: '',
			learned.fluidFactor !== undefined && Math.abs(learned.fluidFactor - 1) >= 0.005
				? `fluid ${learned.fluidFactor < 1 ? '−' : '+'}${Math.round(Math.abs(learned.fluidFactor - 1) * 100)}%`
				: '',
			learned.runHoldBack ? 'more hold back early in the run' : ''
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
		target:
			goalType === 'target' && !range(targetS, 1800, 17 * 3600)
				? 'Enter a finish time as h:mm, e.g. 5:00.'
				: '',
		swim: !range(swimS, 60, 240) ? 'Enter a pace between 1:00 and 4:00 per 100 m, e.g. 1:50.' : '',
		ftp:
			ftpMode === 'ftp' && !(ftpRaw !== null && range(Math.round(ftpRaw), 80, 500))
				? 'Enter FTP between 80 and 500 W.'
				: '',
		p20:
			ftpMode === '20min' && !(ftpFrom20 !== null && range(ftpFrom20, 80, 500))
				? 'Enter 20-minute power between 85 and 525 W.'
				: '',
		run: !range(runS, 150, 540) ? 'Enter a pace between 2:30 and 9:00 per km, e.g. 4:25.' : '',
		weight: !range(weight, 35, 150) ? 'Enter a weight between 35 and 150 kg.' : '',
		sweat: !range(sweat, 0.2, 2.5) ? 'Enter a sweat rate between 0.2 and 2.5 L/h.' : ''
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

<svelte:head><title>Your engine · Pacecard</title></svelte:head>

<AppShell>
	<AppHeader backHref={resolve('/plan/new')} backLabel="Back to course" label="Step 2 of 2" />

	<div class="px-6 pt-1" data-ready={ready}>
		<h1 class="m-0 num text-[44px] leading-[0.95] font-extrabold uppercase">Your engine</h1>
		<p class="mt-2 text-sm leading-[1.45] text-muted">
			Numbers from recent training, not your best day.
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
				<div class="mb-2 text-xs font-semibold text-muted">Goal</div>
				<Segmented
					variant="big"
					label="Goal"
					bind:value={goalType}
					options={[
						{ value: 'finish_strong', label: 'Finish strong' },
						{ value: 'target', label: 'Target time' }
					]}
				/>
			</div>

			<div class="mx-6 mt-4 overflow-hidden rounded-[20px] border border-line bg-white">
				{#if goalType === 'target'}
					<FieldRow
						first
						id="target"
						label="Target finish"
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
					label="Swim pace"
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
						label="Bike FTP"
						unit="watts"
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
						label="20-minute power"
						unit="watts"
						dot="#FF5A1F"
						inputmode="numeric"
						placeholder="295"
						bind:value={p20Text}
						error={show('p20')}
						onblur={touch('p20')}
					/>
					<p class="border-t border-line-soft py-2 pr-4 pl-9 text-xs text-muted">
						{ftpFrom20 !== null && errors.p20 === ''
							? `FTP ≈ ${ftpFrom20} W (95% of your 20-minute power)`
							: 'FTP is 95% of your best recent 20-minute power.'}
					</p>
				{:else}
					<div class="flex min-h-[54px] items-center gap-3 border-t border-line-soft px-4">
						<span class="h-2 w-2 shrink-0 rounded-[2px] bg-accent"></span>
						<span class="grow text-sm font-semibold">Bike power</span>
						<span class="text-xs text-muted">No power data · speed targets</span>
					</div>
				{/if}

				<div class="flex min-h-[54px] items-center gap-3 border-t border-line-soft pr-4 pl-9">
					<span class="grow text-sm font-semibold">Position</span>
					<Segmented
						label="Bike position"
						bind:value={position}
						options={[
							{ value: 'tt', label: 'TT / aero' },
							{ value: 'road', label: 'Road' }
						]}
					/>
				</div>
				{#if cdaFactor !== undefined && Math.abs(cdaFactor - 1) >= 0.005}
					<p
						class="border-t border-line-soft py-2 pr-4 pl-9 text-xs text-muted"
						data-testid="cda-note"
					>
						Aero drag calibrated from your race reviews: {cdaFactor > 1 ? '+' : '−'}{Math.round(
							Math.abs(cdaFactor - 1) * 100
						)}% vs. a typical {position === 'tt' ? 'TT' : 'road'} position.
					</p>
				{/if}

				<FieldRow
					id="thr"
					label="Run threshold"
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
					label="Body weight"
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
					label="Sweat rate"
					unit="L / h"
					indent
					inputmode="decimal"
					placeholder="0.9"
					bind:value={sweatText}
					error={show('sweat')}
					onblur={touch('sweat')}
				/>

				<div class="flex min-h-[54px] items-center gap-3 border-t border-line-soft pr-4 pl-9">
					<span class="grow text-sm font-semibold">Salty sweater?</span>
					<Segmented
						label="Salt loss"
						bind:value={salt}
						options={[
							{ value: 'normal', label: 'Normal' },
							{ value: 'salty', label: 'Salty' }
						]}
					/>
				</div>
				{#if learnedLines.length}
					<p
						class="border-t border-line-soft py-2 pr-4 pl-9 text-xs text-muted"
						data-testid="learned-note"
					>
						Learned from your race reviews: {learnedLines.join(', ')}.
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
						No power meter or FTP? Use a recent 20-minute effort
					</button>
					<button type="button" class={linkCls} onclick={() => (ftpMode = 'none')}>
						I have no power data
					</button>
				{:else}
					<button type="button" class={linkCls} onclick={() => (ftpMode = 'ftp')}>
						I know my FTP
					</button>
					{#if ftpMode === '20min'}
						<button type="button" class={linkCls} onclick={() => (ftpMode = 'none')}>
							I have no power data
						</button>
					{:else}
						<button type="button" class={linkCls} onclick={() => (ftpMode = '20min')}>
							Use a recent 20-minute effort
						</button>
					{/if}
				{/if}
			</div>

			<div class="mt-auto px-6 pt-3 pb-7">
				<button
					type="submit"
					class="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-accent text-base font-bold text-ink"
				>
					Build my race plan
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
						Fix the highlighted fields to continue.
					</p>
				{/if}
			</div>
		</form>
	{/if}
</AppShell>
