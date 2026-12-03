<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { langParam } from '#lib/i18n/href.ts';
	import LanguageSwitch from '#lib/components/LanguageSwitch.svelte';
	import Logo from '#lib/components/Logo.svelte';

	let { title, updated, children }: { title: string; updated: string; children: Snippet } =
		$props();
</script>

<svelte:head>
	<title>{title} · Pacecard</title>
	<meta name="theme-color" content="#0E1116" />
</svelte:head>

<header class="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-5 py-5 md:px-8">
	<a
		href={resolve('/[[lang=locale]]', { lang: langParam() })}
		class="inline-flex min-h-11 items-center"
		aria-label={m.home_aria()}
	>
		<Logo />
	</a>
	<LanguageSwitch />
</header>
<main class="mx-auto max-w-[720px] px-5 pt-6 pb-16 md:px-8">
	<!-- Owner: delete this note once a lawyer has reviewed the page and the [OWNER: …] items are filled in. -->
	<p
		role="note"
		data-testid="legal-draft-note"
		class="mb-6 rounded-xl border border-[#F0C36D] bg-[#FFF6DD] px-4 py-3 text-sm font-semibold text-[#6B4A00]"
	>
		{m.legal_draft_note()}
	</p>
	<h1 class="h2">{title}</h1>
	<p class="mt-2 text-sm text-muted">{m.legal_updated({ date: updated })}</p>
	<div class="legal mt-8 text-[16px] leading-relaxed text-[#3F4450]">
		{@render children()}
	</div>
	<a
		href={resolve('/[[lang=locale]]', { lang: langParam() })}
		class="mt-10 inline-flex min-h-11 items-center font-semibold underline"
	>
		{m.back_home()}
	</a>
</main>

<style>
	.legal :global(h2) {
		margin-top: 2rem;
		margin-bottom: 0.5rem;
		font-size: 1.25rem;
		font-weight: 700;
		color: #0e1116;
	}
	.legal :global(p),
	.legal :global(ul) {
		margin-top: 0.75rem;
	}
	.legal :global(ul) {
		padding-left: 1.25rem;
		list-style: disc;
	}
	.legal :global(li) {
		margin-top: 0.35rem;
	}
	.legal :global(a) {
		text-decoration: underline;
	}
	.legal :global(.owner) {
		background: #fff1a8;
		padding: 0 0.25rem;
		border-radius: 3px;
		font-weight: 600;
	}
</style>
