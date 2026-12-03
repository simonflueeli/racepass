<script lang="ts">
	import { resolve } from '$app/paths';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Weather emails · Pacecard</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<AppShell>
	<AppHeader />
	<main class="px-6 pt-6 pb-8">
		<h1 class="num text-[44px] leading-[0.95] font-extrabold uppercase">Weather emails</h1>
		{#if form?.done}
			<p role="status" class="mt-3 text-[15px]">
				Done. You won't get race-week weather emails any more. Turn them back on in
				<a class="underline" href={resolve('/account')}>your account</a>.
			</p>
		{:else if !data.valid || form?.error}
			<p role="alert" class="mt-3 text-[15px]">
				This link is not valid. You can turn weather emails off in
				<a class="underline" href={resolve('/account')}>your account</a>.
			</p>
		{:else}
			<p class="mt-3 text-[15px]">
				Stop the race-week forecast emails? Your plans still update for the forecast.
			</p>
			<form method="POST" class="mt-5">
				<button type="submit" class="h-12 w-full rounded-2xl bg-ink text-sm font-bold text-white">
					Stop weather emails
				</button>
			</form>
		{/if}
	</main>
</AppShell>
