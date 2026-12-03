<script lang="ts">
	import { resolve } from '$app/paths';
	import Logo from '#lib/components/Logo.svelte';
</script>

<svelte:head>
	<title>Privacy · Pacecard</title>
	<meta name="theme-color" content="#0E1116" />
</svelte:head>

<header class="mx-auto max-w-[1200px] px-5 py-5 md:px-8">
	<a href={resolve('/')} class="inline-flex min-h-11 items-center" aria-label="Pacecard home">
		<Logo />
	</a>
</header>
<main class="mx-auto max-w-[720px] px-5 py-12 md:px-8">
	<h1 class="h2">Privacy</h1>
	<p class="mt-6 text-[17px] leading-normal text-[#3F4450]">
		This page is being written. Questions: <a class="underline" href="mailto:hello@pacecard.app">
			hello@pacecard.app
		</a>
	</p>
	<a href={resolve('/')} class="mt-8 inline-flex min-h-11 items-center font-semibold underline">
		Back to home
	</a>
</main>
