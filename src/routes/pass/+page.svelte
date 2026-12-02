<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import Cta from '#lib/components/app/Cta.svelte';
	import { loadDraft } from '#lib/draft/store.ts';
	import { predictFromDraft } from '#lib/plan-flow.ts';
	import { formatDuration } from '#lib/format.ts';

	let choice = $state<'race' | 'season'>('race');
	let freeTime = $state('');
	let note = $state('');

	onMount(async () => {
		try {
			const r = predictFromDraft(await loadDraft());
			if (r) freeTime = formatDuration(r.prediction.totalS);
		} catch {
			// The paywall still works without a prediction.
		}
	});

	function close() {
		if (history.length > 1) history.back();
		else void goto(resolve('/plan/new'));
	}

	const features = [
		{
			bg: '#FF5A1F',
			stroke: '#0E1116',
			title: 'Watts for every climb and descent',
			sub: 'Targets per section of your course',
			icon: 'M3 17l6-6 4 4 8-8'
		},
		{
			bg: '#0E1116',
			stroke: '#FFFFFF',
			title: 'Fuel timeline',
			sub: 'Matched to your splits and the aid stations',
			icon: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2'
		},
		{
			bg: '#2F6BFF',
			stroke: '#FFFFFF',
			title: 'Race-week weather update',
			sub: 'Wind and heat adjust your targets',
			icon: 'M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3'
		},
		{
			bg: '#FFFFFF',
			stroke: '#0E1116',
			title: 'Stickers, lock screen & cheer link',
			sub: 'Plus a review after the race',
			icon: 'M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 8h8M8 12h8'
		}
	];
</script>

<svelte:head><title>Race Pass · Pacecard</title></svelte:head>

<AppShell>
	<header class="flex justify-end px-4 pt-3.5">
		<button
			type="button"
			aria-label="Close"
			onclick={close}
			class="flex h-11 w-11 items-center justify-center rounded-full border-0 bg-[#E6E6E0]"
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
				<path d="M6 6l12 12M18 6L6 18" />
			</svg>
		</button>
	</header>

	<div class="px-6">
		<div class="text-[13px] font-semibold text-accent-dark">
			{freeTime ? `Your free prediction: ${freeTime}` : 'Your free prediction is ready'}
		</div>
		<h1 class="mt-2 num text-[52px] leading-[0.9] font-extrabold uppercase">
			Now race<br />the plan
		</h1>
	</div>

	<ul class="m-0 mx-6 mt-5 flex list-none flex-col gap-3.5 p-0">
		{#each features as f (f.title)}
			<li class="grid grid-cols-[28px_1fr] items-start gap-3 text-sm leading-[1.4]">
				<span
					class="box-border flex h-7 w-7 items-center justify-center rounded-lg {f.bg === '#FFFFFF'
						? 'border border-[#DCDCD5]'
						: ''}"
					style:background={f.bg}
				>
					<svg
						width="16"
						height="16"
						viewBox="0 0 24 24"
						aria-hidden="true"
						fill="none"
						stroke={f.stroke}
						stroke-width="2.2"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d={f.icon} />
					</svg>
				</span>
				<span><b>{f.title}</b><small class="block text-xs text-muted">{f.sub}</small></span>
			</li>
		{/each}
	</ul>

	<div role="radiogroup" aria-label="Choose a pass" class="mx-4 mt-[22px] flex flex-col gap-2">
		<button
			type="button"
			role="radio"
			aria-checked={choice === 'race'}
			onclick={() => (choice = 'race')}
			class="flex items-center gap-3.5 rounded-[18px] bg-white px-4 py-3.5 text-left text-ink {choice ===
			'race'
				? 'border-2 border-ink'
				: 'border border-[#DCDCD5] px-[17px] py-[15px]'}"
		>
			<span
				class="box-border h-[22px] w-[22px] shrink-0 rounded-full {choice === 'race'
					? 'border-[7px] border-ink'
					: 'border-2 border-[#B9B9B0]'}"
			></span>
			<span class="grow">
				<b class="text-[15px]">Race Pass</b><span class="block text-xs text-muted">
					This race only
				</span>
			</span>
			<span class="num text-[30px] font-extrabold">€19</span>
		</button>
		<button
			type="button"
			role="radio"
			aria-checked={choice === 'season'}
			onclick={() => (choice = 'season')}
			class="flex items-center gap-3.5 rounded-[18px] bg-white px-4 py-3.5 text-left text-ink {choice ===
			'season'
				? 'border-2 border-ink'
				: 'border border-[#DCDCD5] px-[17px] py-[15px]'}"
		>
			<span
				class="box-border h-[22px] w-[22px] shrink-0 rounded-full {choice === 'season'
					? 'border-[7px] border-ink'
					: 'border-2 border-[#B9B9B0]'}"
			></span>
			<span class="grow">
				<b class="text-[15px]">Season Pass</b>
				<span
					class="ml-1 rounded-[5px] bg-[#FFE3D6] px-1.5 py-0.5 text-[11px] font-bold text-[#8A2C07]"
				>
					3+ RACES
				</span>
				<span class="block text-xs text-muted">Unlimited races for 12 months</span>
			</span>
			<span class="num text-[30px] font-extrabold">€49</span>
		</button>
	</div>

	<div class="mt-auto px-4 pt-4 pb-6">
		<Cta onclick={() => (note = 'Checkout opens soon')}>
			{choice === 'race' ? 'Get Race Pass · €19' : 'Get Season Pass · €49'}
		</Cta>
		<p role="status" class="mt-2 min-h-5 text-center text-[13px] font-semibold text-accent-dark">
			{note}
		</p>
		<div class="mt-1 flex items-center justify-between px-1 text-xs text-muted">
			<span>One-time payment. No subscription.</span>
			<button
				type="button"
				onclick={() => (note = 'Restore opens with sign-in, coming soon')}
				class="min-h-11 px-1 text-xs font-semibold text-[#3F4450] underline"
			>
				Restore purchase
			</button>
		</div>
	</div>
</AppShell>
