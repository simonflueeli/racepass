<script lang="ts">
	import SiteHeader from '#lib/components/landing/SiteHeader.svelte';
	import Hero from '#lib/components/landing/Hero.svelte';
	import HowItWorks from '#lib/components/landing/HowItWorks.svelte';
	import Features from '#lib/components/landing/Features.svelte';
	import Pricing from '#lib/components/landing/Pricing.svelte';
	import Faq from '#lib/components/landing/Faq.svelte';
	import SiteFooter from '#lib/components/landing/SiteFooter.svelte';

	const title = 'Pacecard · Race plans for triathletes';
	const description =
		'Upload any course GPX. Get bike targets for every climb, a fuel timeline matched to the aid stations, and stickers for your top tube.';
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
