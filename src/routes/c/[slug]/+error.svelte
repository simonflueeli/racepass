<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
</script>

<svelte:head>
	<title>Cheer link not active · Pacecard</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="min-h-dvh bg-[#0E1116] text-white">
	<div class="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col px-6 pt-5">
		<div class="flex items-center gap-2">
			<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
				<rect x="2" y="5" width="20" height="14" rx="3" fill="#FFFFFF" /><path
					d="M6 15l3-6 3 4 2-2 4 4"
					stroke="#FF5A1F"
					stroke-width="2"
					fill="none"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			</svg>
			<span class="text-sm font-bold">Pacecard</span>
		</div>
		<main class="pt-20">
			<h1 class="num text-[48px] leading-[0.92] font-extrabold uppercase" data-testid="cheer-404">
				{page.status === 404 ? 'This cheer link is not active' : 'Something went wrong'}
			</h1>
			<p class="mt-4 text-[15px] leading-normal text-[#C9CCD3]">
				{page.status === 404
					? 'The athlete may have switched it off, or the link may be mistyped. Ask them for a fresh one.'
					: 'Please try again in a moment.'}
			</p>
			{#if page.status !== 404 && page.error?.errorId}
				<p class="mt-3 text-xs text-[#C9CCD3]">Error id: {page.error.errorId}</p>
			{/if}
			<a
				href={resolve('/')}
				class="mt-8 flex h-[52px] items-center justify-center rounded-[14px] bg-white text-sm font-bold text-ink no-underline"
			>
				Racing yourself? Make your own plan
			</a>
		</main>
	</div>
</div>
