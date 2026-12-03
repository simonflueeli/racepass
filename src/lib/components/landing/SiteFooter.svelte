<script lang="ts">
	import { resolve } from '$app/paths';
</script>

<footer class="bg-ink py-10 text-[#A3A8B3]">
	<div
		class="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-5 text-[13px] md:px-8"
	>
		<span class="font-bold text-white">Pacecard</span>
		<span>Not affiliated with IRONMAN or any race organiser.</span>
		<nav aria-label="Footer" class="flex gap-5 text-[#C9CCD3]">
			<a href={resolve('/privacy')} class="inline-flex min-h-11 items-center hover:text-white">
				Privacy
			</a>
			<a href={resolve('/terms')} class="inline-flex min-h-11 items-center hover:text-white">
				Terms
			</a>
			<a
				href="mailto:hello@pacecard.app"
				class="inline-flex min-h-11 items-center hover:text-white"
			>
				Contact
			</a>
		</nav>
	</div>
</footer>
