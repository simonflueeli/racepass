<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import SiteHeader from '#lib/components/landing/SiteHeader.svelte';
	import Hero from '#lib/components/landing/Hero.svelte';
	import HowItWorks from '#lib/components/landing/HowItWorks.svelte';
	import Features from '#lib/components/landing/Features.svelte';
	import Pricing from '#lib/components/landing/Pricing.svelte';
	import Faq from '#lib/components/landing/Faq.svelte';
	import SiteFooter from '#lib/components/landing/SiteFooter.svelte';

	const title = $derived(m.landing_title());
	const description = $derived(m.landing_description());
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:type" content="website" />
	<meta name="theme-color" content="#0E1116" />
</svelte:head>

<SiteHeader />
<main>
	<Hero />
	<HowItWorks />
	<Features />
	<Pricing />
	<Faq />
</main>
<SiteFooter />
