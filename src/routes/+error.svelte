<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { langParam } from '#lib/i18n/href.ts';
</script>

<svelte:head>
	<title>{page.status === 404 ? m.error_not_found_title() : m.error_title()} · Pacecard</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main class="mx-auto flex min-h-dvh max-w-[480px] flex-col justify-center px-6 py-12">
	<h1 class="num text-[48px] leading-[0.92] font-extrabold uppercase" data-testid="error-title">
		{page.status === 404 ? m.error_404_heading() : m.error_title()}
	</h1>
	<p class="mt-4 text-[15px] leading-normal text-muted">
		{page.status === 404 ? m.error_404_text() : m.error_text()}
	</p>
	{#if page.error?.errorId}
		<p class="mt-4 text-sm text-muted">
			{m.error_id()}
			<code data-testid="error-id" class="font-mono font-semibold text-ink">
				{page.error.errorId}
			</code>
		</p>
	{/if}
	<a
		href={resolve('/[[lang=locale]]', { lang: langParam() })}
		class="mt-8 flex h-[52px] items-center justify-center rounded-[14px] bg-ink text-sm font-bold text-white no-underline"
	>
		{m.back_home()}
	</a>
</main>
