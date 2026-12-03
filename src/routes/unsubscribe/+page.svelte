<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import { resolve } from '$app/paths';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const copy = $derived(
		data.kind === 'review'
			? {
					title: m.unsub_review_title(),
					ask: m.unsub_review_ask(),
					button: m.unsub_review_button(),
					done: m.unsub_review_done(),
					invalid: m.unsub_review_invalid()
				}
			: {
					title: m.unsub_weather_title(),
					ask: m.unsub_weather_ask(),
					button: m.unsub_weather_button(),
					done: m.unsub_weather_done(),
					invalid: m.unsub_weather_invalid()
				}
	);
</script>

<svelte:head>
	<title>{copy.title} · Pacecard</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<AppShell>
	<AppHeader />
	<main class="px-6 pt-6 pb-8">
		<h1 class="num text-[44px] leading-[0.95] font-extrabold uppercase">{copy.title}</h1>
		{#if form?.done}
			<p role="status" class="mt-3 text-[15px]">
				{copy.done}
				{m.unsub_turn_back_on()}
				<a class="underline" href={resolve('/account')}>{m.unsub_your_account()}</a>.
			</p>
		{:else if !data.valid || form?.error}
			<p role="alert" class="mt-3 text-[15px]">
				{copy.invalid}
				<a class="underline" href={resolve('/account')}>{m.unsub_your_account()}</a>.
			</p>
		{:else}
			<p class="mt-3 text-[15px]">{copy.ask}</p>
			<form method="POST" class="mt-5">
				<button type="submit" class="h-12 w-full rounded-2xl bg-ink text-sm font-bold text-white">
					{copy.button}
				</button>
			</form>
		{/if}
	</main>
</AppShell>
