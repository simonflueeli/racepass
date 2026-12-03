<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatPrice } from '#lib/currency.ts';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let busy = $state(false);

	const label = $derived(data.kind === 'race_pass' ? 'Race Pass' : 'Season Pass');
	const price = $derived(formatPrice(data.currency, data.kind));
	// Keep kind/race in the query: the action re-validates them server-side.
	const payAction = $derived(
		`?${new URLSearchParams(
			data.race
				? { kind: data.kind, currency: data.currency, race: data.race.id }
				: { kind: data.kind, currency: data.currency }
		).toString()}&/pay`
	);
	const cancelHref = $derived(
		data.race ? `${resolve('/pass')}?race=${encodeURIComponent(data.race.id)}` : resolve('/pass')
	);
</script>

<svelte:head><title>Test checkout · Pacecard</title></svelte:head>

<AppShell>
	<div class="px-6 pt-8">
		<div
			class="inline-block rounded-md border-2 border-[#B42318] px-2 py-1 text-[11px] font-bold tracking-[0.08em] text-[#B42318]"
		>
			DEVELOPMENT ONLY
		</div>
		<h1 class="mt-3 num text-[40px] leading-[0.95] font-extrabold uppercase">
			Test checkout (no real payment)
		</h1>
		<p class="mt-3 text-sm text-muted">
			Stripe is not configured, so this page stands in for Stripe Checkout. Nothing is charged.
		</p>

		<div class="mt-6 rounded-[18px] border border-line bg-card px-4 py-4">
			<div class="flex items-center justify-between">
				<b class="text-[15px]">{label}</b>
				<span class="num text-[30px] font-extrabold">{price}</span>
			</div>
			{#if data.race}
				<div class="mt-1 text-xs text-muted">For: {data.race.name}</div>
			{/if}
			<div class="mt-1 text-xs text-muted">Signed in as {data.email}</div>
		</div>
	</div>

	<form
		method="POST"
		action={payAction}
		class="mt-auto px-4 pt-6 pb-6"
		onsubmit={() => {
			busy = true;
		}}
	>
		<button
			type="submit"
			disabled={busy}
			class="flex h-14 w-full items-center justify-center rounded-2xl bg-accent text-base font-bold text-ink disabled:opacity-40"
		>
			Simulate successful payment
		</button>
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved above, plus a query -->
		<a href={cancelHref} class="mt-3 flex min-h-11 items-center justify-center text-sm underline">
			Cancel
		</a>
	</form>
</AppShell>
