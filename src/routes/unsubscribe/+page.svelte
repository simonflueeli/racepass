<script lang="ts">
	import { resolve } from '$app/paths';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const copy = $derived(
		data.kind === 'review'
			? {
					title: 'Race review emails',
					short: 'race review emails',
					ask: 'Stop the "How did it go?" email after race day? Your review page stays open as before.',
					button: 'Stop race review emails',
					done: "Done. You won't get an email after race day any more."
				}
			: {
					title: 'Weather emails',
					short: 'weather emails',
					ask: 'Stop the race-week forecast emails? Your plans still update for the forecast.',
					button: 'Stop weather emails',
					done: "Done. You won't get race-week weather emails any more."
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
				{copy.done} Turn them back on in
				<a class="underline" href={resolve('/account')}>your account</a>.
			</p>
		{:else if !data.valid || form?.error}
			<p role="alert" class="mt-3 text-[15px]">
				This link is not valid. You can turn {copy.short} off in
				<a class="underline" href={resolve('/account')}>your account</a>.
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
