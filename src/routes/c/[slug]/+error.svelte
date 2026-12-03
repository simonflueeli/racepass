<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { langParam } from '#lib/i18n/href.ts';
</script>

<svelte:head>
	<title>{m.cheer_404_title()} · Pacecard</title>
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
				{page.status === 404 ? m.cheer_404_h() : m.error_title()}
			</h1>
			<p class="mt-4 text-[15px] leading-normal text-[#C9CCD3]">
				{page.status === 404 ? m.cheer_404_text() : m.cheer_error_text()}
			</p>
			{#if page.status !== 404 && page.error?.errorId}
				<p class="mt-3 text-xs text-[#C9CCD3]">{m.error_id()} {page.error.errorId}</p>
			{/if}
			<a
				href={resolve('/[[lang=locale]]', { lang: langParam() })}
				class="mt-8 flex h-[52px] items-center justify-center rounded-[14px] bg-white text-sm font-bold text-ink no-underline"
			>
				{m.cheer_racing_yourself()}
				{m.cheer_make_own()}
			</a>
		</main>
	</div>
</div>
