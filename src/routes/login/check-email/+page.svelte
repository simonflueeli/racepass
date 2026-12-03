<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import { resolve } from '$app/paths';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
</script>

<svelte:head><title>{m.check_email_title()} · Pacecard</title></svelte:head>

<AppShell>
	<AppHeader backHref={resolve('/login')} backLabel={m.check_email_back()} />
	<main class="px-6 pt-6 pb-8">
		<h1 class="num text-[44px] leading-[0.95] font-extrabold uppercase">{m.check_email_title()}</h1>
		<p class="mt-3 text-[15px]">
			{m.check_email_sent()}
		</p>
		<p class="mt-3 text-sm text-muted">
			{m.check_email_nothing()}
			<a class="inline-flex min-h-11 items-center underline" href={resolve('/login')}>
				{m.check_email_retry()}
			</a>.
		</p>
	</main>
</AppShell>
