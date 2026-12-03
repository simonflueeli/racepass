<script lang="ts">
	import { resolve } from '$app/paths';
	import Logo from '#lib/components/Logo.svelte';
</script>

<header class="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-5 py-5 md:px-8">
	<a
		href={resolve('/')}
		class="inline-flex min-h-11 items-center rounded-lg"
		aria-label="Pacecard home"
	>
		<Logo />
	</a>
	<nav aria-label="Main" class="flex items-center gap-6 text-sm font-medium">
		<a href="#how" class="hidden min-h-11 items-center hover:text-accent-dark md:inline-flex">
			How it works
		</a>
		<a href="#pricing" class="hidden min-h-11 items-center hover:text-accent-dark md:inline-flex">
			Pricing
		</a>
		<a href="#faq" class="hidden min-h-11 items-center hover:text-accent-dark md:inline-flex">
			FAQ
		</a>
		<a
			href={resolve('/login')}
			class="hidden min-h-11 items-center font-semibold hover:text-accent-dark md:inline-flex"
		>
			Log in
		</a>
		<a
			href={resolve('/plan/new')}
			class="inline-flex min-h-11 items-center rounded-xl bg-ink px-[18px] py-3 font-bold text-white hover:bg-accent-dark"
		>
			Plan my race
		</a>
	</nav>
</header>
