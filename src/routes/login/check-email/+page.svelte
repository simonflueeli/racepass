<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import AppHeader from '#lib/components/app/AppHeader.svelte';

	const email = $derived(page.url.searchParams.get('email') ?? '');
</script>

<svelte:head><title>Check your email · Pacecard</title></svelte:head>

<AppShell>
	<AppHeader backHref={resolve('/login')} backLabel="Back to sign in" />
	<main class="px-6 pt-6 pb-8">
		<h1 class="num text-[44px] leading-[0.95] font-extrabold uppercase">Check your email</h1>
		<p class="mt-3 text-[15px]">
			We sent a sign-in link{email ? ' to ' : ''}<strong>{email}</strong>. It works once and expires
			in 15 minutes.
		</p>
		<p class="mt-3 text-sm text-muted">
			Nothing there? Look in spam, or
			<a class="inline-flex min-h-11 items-center underline" href={resolve('/login')}>
				try again with another address
			</a>.
		</p>
	</main>
</AppShell>
