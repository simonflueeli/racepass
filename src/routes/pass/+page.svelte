<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import Cta from '#lib/components/app/Cta.svelte';
	import { clearDraft, loadDraft } from '#lib/draft/store.ts';
	import { saveDraft } from '#lib/save-race.ts';
	import { predictFromDraft } from '#lib/plan-flow.ts';
	import { formatDate, formatDuration } from '#lib/format.ts';
	import CurrencySwitch from '#lib/components/app/CurrencySwitch.svelte';
	import { currencyCookie, formatPrice, type Currency } from '#lib/currency.ts';
	import type { PageProps } from './$types';

	type Kind = 'race_pass' | 'season_pass';

	let { data }: PageProps = $props();

	let choice = $state<'race' | 'season'>('race');
	let draftTime = $state('');
	let note = $state('');
	let error = $state('');
	let needsDraft = $state(false);
	let busy = $state(false);
	let alreadyHave = $state(false);
	let consent = $state(false);

	const freeTime = $derived(
		data.race?.totalS != null ? formatDuration(data.race.totalS) : draftTime
	);
	const hasAccess = $derived(data.hasAccess || alreadyHave);
	const kind = $derived<Kind>(choice === 'race' ? 'race_pass' : 'season_pass');
	// Server default (cookie, else country); the switch overrides it and remembers the choice.
	let picked = $state<Currency | null>(null);
	const currency = $derived<Currency>(picked ?? data.currency);
	function pickCurrency(c: Currency) {
		picked = c;
		document.cookie = currencyCookie(c);
	}

	function toLogin(k: Kind) {
		// Consent was ticked on this page before signing in; it travels with the return URL.
		const next = `/pass?checkout=${k}&consent=1`;
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- login lives outside the route types
		return goto(`/login?next=${encodeURIComponent(next)}`);
	}

	/** Asks the server for a checkout URL (Stripe, or the dev test checkout) and goes there. */
	async function startCheckout(k: Kind, raceId?: string) {
		const res = await fetch('/api/checkout', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ kind: k, raceId, currency, withdrawalWaiver: true })
		}).catch(() => null);
		if (!res) {
			busy = false;
			error = 'Could not reach the server. Try again.';
			return;
		}
		if (res.status === 401) return void (await toLogin(k));
		if (res.status === 409) {
			busy = false;
			alreadyHave = true;
			note = 'You already have access';
			return;
		}
		if (!res.ok) {
			busy = false;
			const body = (await res.json().catch(() => ({}))) as { message?: string };
			error = body.message || 'Could not start checkout. Try again.';
			return;
		}
		const { url, fellBack } = await res.json<{ url: string; fellBack?: boolean }>();
		if (fellBack) {
			// CHF was asked for but only the EUR price is configured: say so before leaving.
			note = 'CHF pricing is not available yet. Your payment will be in EUR.';
			await new Promise((r) => setTimeout(r, 2500));
		}
		location.href = url;
	}

	/** Saved race → checkout. Draft only → save it (signing in first if needed), then checkout. */
	async function buy(k: Kind = kind, auto = false) {
		error = note = '';
		needsDraft = false;
		if (!consent) {
			error = 'Please tick the box: we need your consent to give you immediate access.';
			return;
		}
		busy = true;
		if (data.race) return startCheckout(k, data.race.id);

		const d = await loadDraft();
		if (!d?.bikeGpx || !d.athlete) {
			if (k === 'season_pass') return startCheckout(k);
			busy = false;
			needsDraft = true;
			return;
		}
		if (!data.signedIn) return void (await toLogin(k));
		const r = await saveDraft(d);
		if (!r.ok) {
			busy = false;
			if (r.unauthenticated && !auto) return void (await toLogin(k));
			error = r.message;
			return;
		}
		await clearDraft();
		// Keep the saved race in the URL, so returning from checkout shows it.
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved path plus a query
		await goto(`${resolve('/pass')}?race=${encodeURIComponent(r.id)}`, {
			replaceState: true,
			invalidateAll: true
		});
		return startCheckout(k, r.id);
	}

	onMount(async () => {
		if (!data.race) {
			try {
				const r = predictFromDraft(await loadDraft());
				if (r) draftTime = formatDuration(r.prediction.totalS);
			} catch {
				// The paywall still works without a prediction.
			}
		}
		// `?checkout=` (after sign-in, or from a link) starts the purchase right away, once.
		const url = new URL(location.href);
		const auto = url.searchParams.get('checkout');
		if (auto === 'race_pass' || auto === 'season_pass') {
			const consented = url.searchParams.get('consent') === '1';
			url.searchParams.delete('checkout');
			url.searchParams.delete('consent');
			history.replaceState(history.state, '', url.pathname + url.search);
			choice = auto === 'race_pass' ? 'race' : 'season';
			// Only start by itself when the buyer already ticked the consent box before signing in.
			if (consented) consent = true;
			if (!data.hasAccess && consented) void buy(auto, true);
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
		{#if data.race}
			<div class="text-[13px] font-semibold text-muted" data-testid="pass-race">
				{data.race.name}
			</div>
		{/if}
		<div class="text-[13px] font-semibold text-accent-dark" data-testid="pass-prediction">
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

	<div class="mx-4 mt-[22px] flex justify-end">
		<CurrencySwitch value={currency} onchange={pickCurrency} />
	</div>
	<div role="radiogroup" aria-label="Choose a pass" class="mx-4 mt-2 flex flex-col gap-2">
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
			<span class="num text-[30px] font-extrabold">{formatPrice(currency, 'race_pass')}</span>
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
			<span class="num text-[30px] font-extrabold">{formatPrice(currency, 'season_pass')}</span>
		</button>
	</div>

	<div class="mt-auto px-4 pt-4 pb-6">
		{#if hasAccess && data.race}
			<div
				role="status"
				data-testid="already-have-access"
				class="mb-3 rounded-2xl bg-white px-4 py-3 text-center text-sm font-semibold"
			>
				You already have access
			</div>
			<Cta href={resolve('/races/[id]', { id: data.race.id })}>Open my race plan</Cta>
		{:else}
			{#if data.seasonUntil && !data.race}
				<p class="mb-3 text-center text-[13px] text-muted">
					Your Season Pass is active until {formatDate(
						new Date(data.seasonUntil).toISOString().slice(0, 10),
						true
					)}.
				</p>
			{/if}
			<label class="mb-3 flex items-start gap-3 text-[13px] leading-snug text-[#3F4450]">
				<input
					type="checkbox"
					bind:checked={consent}
					data-testid="withdrawal-consent"
					class="mt-0.5 h-5 w-5 shrink-0 accent-[#0E1116]"
				/>
				<span>
					I want immediate access to the digital content and I understand that I waive my 14-day
					right of withdrawal once it is delivered.
					<a href={resolve('/terms')} class="underline">Terms</a>
				</span>
			</label>
			<Cta onclick={() => void buy()} disabled={busy}>
				{busy
					? 'Opening checkout…'
					: choice === 'race'
						? `Get Race Pass · ${formatPrice(currency, 'race_pass')}`
						: `Get Season Pass · ${formatPrice(currency, 'season_pass')}`}
			</Cta>
			<p role="status" class="mt-2 min-h-5 text-center text-[13px] font-semibold text-accent-dark">
				{note}
			</p>
			{#if error}
				<p role="alert" class="text-center text-xs font-medium text-[#B42318]">{error}</p>
			{/if}
			{#if needsDraft}
				<p role="alert" class="text-center text-xs font-medium text-[#B42318]">
					Build your race plan first, then get the Race Pass for it.
					<a href={resolve('/plan/new')} class="underline">Start a plan</a>
				</p>
			{/if}
		{/if}
		<div class="mt-1 flex items-center justify-between px-1 text-xs text-muted">
			<span>One-time payment. No subscription.</span>
			<!-- eslint-disable svelte/no-navigation-without-resolve -- login lives outside the route types -->
			<a
				href="/login?next=/races"
				class="flex min-h-11 items-center px-1 text-xs font-semibold text-[#3F4450] underline"
			>
				Restore purchase
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</div>
	</div>
</AppShell>
