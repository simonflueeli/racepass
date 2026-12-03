<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import { resolve } from '$app/paths';
	import Logo from '#lib/components/Logo.svelte';
	import LanguageSwitch from '#lib/components/LanguageSwitch.svelte';
	import { langParam } from '#lib/i18n/href.ts';

	let open = $state(false);
	let button = $state<HTMLButtonElement>();
	let root = $state<HTMLElement>();

	const link = 'min-h-11 items-center hover:text-accent-dark';

	function close(refocus = false) {
		open = false;
		if (refocus) button?.focus();
	}

	function onKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') close(true);
	}

	function onPointerDown(e: PointerEvent) {
		if (open && root && !root.contains(e.target as Node)) close();
	}

	// The menu is for narrow screens only: reset it when the desktop nav takes over.
	$effect(() => {
		const mq = window.matchMedia('(min-width: 768px)');
		const onChange = () => mq.matches && (open = false);
		mq.addEventListener('change', onChange);
		return () => mq.removeEventListener('change', onChange);
	});
</script>

<svelte:window onkeydown={onKeydown} onpointerdown={onPointerDown} />

<header class="relative mx-auto max-w-[1200px] px-5 py-5 md:px-8" bind:this={root}>
	<div class="flex items-center justify-between gap-4">
		<a
			href={resolve('/[[lang=locale]]', { lang: langParam() })}
			class="inline-flex min-h-11 items-center rounded-lg"
			aria-label={m.home_aria()}
		>
			<Logo />
		</a>
		<nav aria-label="Main" class="flex items-center gap-3 text-sm font-medium md:gap-6">
			<a href="#how" class="{link} hidden md:inline-flex">{m.nav_how()}</a>
			<a href="#pricing" class="{link} hidden md:inline-flex">{m.nav_pricing()}</a>
			<a href="#faq" class="{link} hidden md:inline-flex">{m.nav_faq()}</a>
			<span class="hidden md:inline-flex"><LanguageSwitch /></span>
			<a href={resolve('/login')} class="{link} hidden font-semibold md:inline-flex">
				{m.nav_login()}
			</a>
			<a
				href={resolve('/plan/new')}
				class="inline-flex min-h-11 items-center rounded-xl bg-ink px-[18px] py-3 font-bold text-white hover:bg-accent-dark"
			>
				{m.nav_plan()}
			</a>
			<button
				type="button"
				bind:this={button}
				class="inline-flex size-11 items-center justify-center rounded-xl border border-line bg-card md:hidden"
				aria-expanded={open}
				aria-controls="site-menu"
				aria-label={open ? m.nav_menu_close() : m.nav_menu_open()}
				data-testid="menu-button"
				onclick={() => (open = !open)}
			>
				<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none">
					{#if open}
						<path
							d="M6 6l12 12M18 6L6 18"
							stroke="#0E1116"
							stroke-width="2"
							stroke-linecap="round"
						/>
					{:else}
						<path
							d="M4 7h16M4 12h16M4 17h16"
							stroke="#0E1116"
							stroke-width="2"
							stroke-linecap="round"
						/>
					{/if}
				</svg>
			</button>
		</nav>
	</div>

	{#if open}
		<nav
			id="site-menu"
			aria-label={m.nav_site_menu()}
			class="absolute inset-x-5 top-full z-20 -mt-2 flex flex-col rounded-2xl border border-line bg-card p-2 text-[15px] font-medium shadow-lg md:hidden"
			data-testid="site-menu"
		>
			<a href="#how" class="{link} flex rounded-xl px-3" onclick={() => close()}>{m.nav_how()}</a>
			<a href="#pricing" class="{link} flex rounded-xl px-3" onclick={() => close()}>
				{m.nav_pricing()}
			</a>
			<a href="#faq" class="{link} flex rounded-xl px-3" onclick={() => close()}>{m.nav_faq()}</a>
			<a
				href={resolve('/login')}
				class="{link} flex rounded-xl px-3 font-semibold"
				onclick={() => close()}
			>
				{m.nav_login()}
			</a>
			<div class="px-1"><LanguageSwitch /></div>
		</nav>
	{/if}

	<!-- Without JavaScript the button does nothing, so the links are listed in plain sight. -->
	<noscript>
		<nav
			aria-label={m.nav_site_menu()}
			class="flex flex-wrap gap-x-5 text-sm font-medium md:hidden"
		>
			<a href="#how" class="{link} inline-flex">{m.nav_how()}</a>
			<a href="#pricing" class="{link} inline-flex">{m.nav_pricing()}</a>
			<a href="#faq" class="{link} inline-flex">{m.nav_faq()}</a>
			<a href={resolve('/login')} class="{link} inline-flex font-semibold">{m.nav_login()}</a>
			<LanguageSwitch />
		</nav>
	</noscript>
</header>
