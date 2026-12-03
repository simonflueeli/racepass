<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
</script>

<svelte:head>
	<title>{page.status === 404 ? 'Not found' : 'Something went wrong'} · Pacecard</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main class="mx-auto flex min-h-dvh max-w-[480px] flex-col justify-center px-6 py-12">
	<h1 class="num text-[48px] leading-[0.92] font-extrabold uppercase" data-testid="error-title">
		{page.status === 404 ? 'Page not found' : 'Something went wrong'}
	</h1>
	<p class="mt-4 text-[15px] leading-normal text-muted">
		{page.status === 404
			? 'This page does not exist or has moved.'
			: 'Please try again in a moment. If it keeps happening, contact us and quote the error id.'}
	</p>
	{#if page.error?.errorId}
		<p class="mt-4 text-sm text-muted">
			Error id: <code data-testid="error-id" class="font-mono font-semibold text-ink">
				{page.error.errorId}
			</code>
		</p>
	{/if}
	<a
		href={resolve('/')}
		class="mt-8 flex h-[52px] items-center justify-center rounded-[14px] bg-ink text-sm font-bold text-white no-underline"
	>
		Back to home
	</a>
</main>
