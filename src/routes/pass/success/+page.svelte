<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import Cta from '#lib/components/app/Cta.svelte';
	import type { PageProps } from './$types';

	type Status =
		| {
				status: 'fulfilled';
				kind: 'race_pass' | 'season_pass';
				raceId: string | null;
				active: boolean;
		  }
		| { status: 'processing' }
		| { status: 'unpaid' }
		| { status: 'unknown' };

	let { data }: PageProps = $props();

	const POLL_MS = 3000;
	const POLL_LIMIT_MS = 30_000;

	// Seeded from the load; the poll below replaces it.
	// svelte-ignore state_referenced_locally
	let status = $state<Status>(data.status);
	let gaveUp = $state(false);

	const target = $derived(
		status.status === 'fulfilled' && status.kind === 'race_pass' && status.raceId
			? resolve('/races/[id]', { id: status.raceId })
			: resolve('/races')
	);

	function continueOn(s: Status) {
		if (s.status === 'fulfilled' && s.active) {
			setTimeout(() => void goto(target, { replaceState: true }), 1200);
		}
	}

	onMount(() => {
		continueOn(status);
		if (status.status !== 'processing') return;
		const started = Date.now();
		const poll = async () => {
			if (Date.now() - started > POLL_LIMIT_MS) {
				gaveUp = true;
				return clearInterval(timer);
			}
			try {
				const res = await fetch(
					`/api/pass/status?session_id=${encodeURIComponent(data.sessionId)}`
				);
				if (!res.ok) return;
				const next = await res.json<Status>();
				if (next.status !== 'processing') {
					clearInterval(timer);
					status = next;
					continueOn(next);
				}
			} catch {
				// Keep polling.
			}
		};
		const timer = setInterval(() => void poll(), POLL_MS);
		return () => clearInterval(timer);
	});
</script>

<svelte:head><title>Race Pass · Pacecard</title></svelte:head>

<AppShell>
	<div class="px-6 pt-12" role="status">
		{#if status.status === 'fulfilled' && status.active}
			<div class="text-[13px] font-semibold text-accent-dark">Payment received</div>
			<h1 class="mt-2 num text-[52px] leading-[0.9] font-extrabold uppercase">
				{status.kind === 'race_pass' ? 'Race Pass' : 'Season Pass'}<br />unlocked
			</h1>
			<p class="mt-3 text-sm text-muted">
				{status.kind === 'race_pass'
					? 'Taking you to your race plan…'
					: 'Unlimited races for 12 months. Taking you to your races…'}
			</p>
		{:else if status.status === 'fulfilled'}
			<h1 class="mt-2 num text-[40px] leading-[0.9] font-extrabold uppercase">Refunded</h1>
			<p class="mt-3 text-sm text-muted">
				This purchase was refunded, so it no longer unlocks plans.
			</p>
		{:else if status.status === 'processing'}
			<h1 class="mt-2 num text-[40px] leading-[0.9] font-extrabold uppercase">
				Payment processing
			</h1>
			<p class="mt-3 text-sm text-muted">
				Payment processing — we'll unlock your plan as soon as it clears.
			</p>
			{#if gaveUp}
				<p class="mt-3 text-sm text-muted">
					This can take a while for some payment methods. You can close this page; your plan unlocks
					automatically.
				</p>
			{/if}
		{:else}
			<h1 class="mt-2 num text-[40px] leading-[0.9] font-extrabold uppercase">
				Payment not completed
			</h1>
			<p class="mt-3 text-sm text-muted">Nothing was charged. You can try again any time.</p>
		{/if}
	</div>
	<div class="mt-auto px-4 pt-6 pb-6">
		<Cta href={target}>
			{status.status === 'fulfilled' && status.kind === 'race_pass' && status.raceId
				? 'Open my race plan'
				: 'Go to my races'}
		</Cta>
	</div>
</AppShell>
