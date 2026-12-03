<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import LanguageSwitch from '#lib/components/LanguageSwitch.svelte';
	import { resolve } from '$app/paths';
	import { langParam } from '#lib/i18n/href.ts';
</script>

<footer class="bg-ink py-10 text-[#A3A8B3]">
	<div
		class="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-5 text-[13px] md:px-8"
	>
		<span class="font-bold text-white">Pacecard</span>
		<span>{m.footer_disclaimer()}</span>
		<nav aria-label={m.footer_nav()} class="flex flex-wrap items-center gap-5 text-[#C9CCD3]">
			<a
				href={resolve('/[[lang=locale]]/privacy', { lang: langParam() })}
				class="inline-flex min-h-11 items-center hover:text-white"
			>
				{m.footer_privacy()}
			</a>
			<a
				href={resolve('/[[lang=locale]]/terms', { lang: langParam() })}
				class="inline-flex min-h-11 items-center hover:text-white"
			>
				{m.footer_terms()}
			</a>
			<a
				href="mailto:hello@pacecard.app"
				class="inline-flex min-h-11 items-center hover:text-white"
			>
				{m.footer_contact()}
			</a>
		</nav>
		<LanguageSwitch tone="light" />
	</div>
</footer>
