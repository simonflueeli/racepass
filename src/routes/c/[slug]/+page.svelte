<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import { resolve } from '$app/paths';
	import { langParam } from '#lib/i18n/href.ts';
	import { cheerLabel, cheerNote } from '#lib/i18n/engine-text.ts';
	import { page } from '$app/state';
	import { describeRace, formatLongDate } from '#lib/cheer-format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const c = $derived(data.cheer);
	const finish = $derived(c.spots[c.spots.length - 1]);
	const dateLine = $derived(formatLongDate(c.date));
	const headline = $derived(c.displayName.length <= 7 ? 64 : c.displayName.length <= 10 ? 52 : 40);
	const ogTitle = $derived(m.cheer_og_title({ name: c.displayName, race: c.raceName }));
	const ogDescription = $derived(
		[
			formatLongDate(c.date, true),
			finish ? m.cheer_og_finish({ time: finish.clockTime }) : '',
			m.cheer_og_where()
		]
			.filter(Boolean)
			.join(' · ')
	);

	let toast = $state('');
	let toastTimer: ReturnType<typeof setTimeout> | undefined;
	function showToast(text: string) {
		toast = text;
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => (toast = ''), 2500);
	}

	async function share() {
		const url = data.url;
		try {
			if (navigator.share) {
				await navigator.share({ title: ogTitle, url });
				return;
			}
		} catch (e) {
			if (e instanceof DOMException && e.name === 'AbortError') return;
		}
		try {
			await navigator.clipboard.writeText(url);
			showToast(m.cheer_ctl_copied());
		} catch {
			showToast(m.cheer_copy_address());
		}
	}
</script>

<svelte:head>
	<title>{ogTitle}</title>
	<meta name="robots" content="noindex" />
	<meta property="og:type" content="website" />
	<meta property="og:title" content={ogTitle} />
	<meta property="og:description" content={ogDescription} />
	<meta property="og:url" content={data.url} />
	<meta property="og:image" content="{data.origin}/og/cheer.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>

<div class="min-h-dvh bg-[#0E1116] text-white">
	<div class="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col">
		<header class="flex items-center justify-between px-6 pt-5">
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
			<span class="text-xs text-[#A3A8B3]">{m.race_cheer_link()}</span>
		</header>

		<section class="px-6 pt-7">
			<div class="text-[13px] font-semibold text-accent-soft" data-testid="cheer-race">
				{[dateLine, c.raceName].filter(Boolean).join(' · ')}
			</div>
			<h1
				class="mt-2.5 num font-extrabold tracking-[-0.01em] [overflow-wrap:anywhere] uppercase"
				style="font-size: {headline}px; line-height: 0.9"
			>
				{m.cheer_h1_1()}<br />{m.cheer_h1_2({ name: c.displayName })}
			</h1>
			<p class="mt-3.5 text-[15px] leading-normal text-[#C9CCD3]">
				{describeRace(c.displayName, c.distances, c.targetS)}
			</p>
		</section>

		<section
			class="mx-4 mt-[22px] rounded-[20px] bg-[#171B22] px-4 pt-1.5 pb-1"
			aria-label={m.cheer_where()}
			data-testid="cheer-spots"
		>
			{#each c.spots as spot, i (i)}
				{@const last = i === c.spots.length - 1}
				<div
					data-testid="cheer-spot"
					class="grid grid-cols-[64px_1fr] items-center gap-x-3.5 {last
						? '-mx-4 mt-1 rounded-b-[20px] bg-accent px-4 py-3.5 text-ink'
						: i
							? 'border-t border-[#262B33] py-3'
							: 'py-3'}"
				>
					<span class="num font-extrabold {last ? 'text-[28px]' : 'text-[26px]'}">
						{spot.clockTime}
					</span>
					<div>
						<b class="block text-[15px]">{cheerLabel(spot)}</b>
						<small class="text-xs {last ? 'text-[#3A1606]' : 'text-[#A3A8B3]'}">
							{cheerNote(spot)}
						</small>
					</div>
				</div>
			{/each}
		</section>

		<p class="mx-6 mt-3.5 text-xs leading-[1.45] text-[#A3A8B3]">
			{m.cheer_disclaimer({ name: c.displayName })}
		</p>

		<div class="grid grid-cols-2 gap-2 px-4 pt-[18px] pb-7">
			{#if c.date}
				<a
					href={resolve('/c/[slug]/calendar.ics', { slug: page.params.slug! })}
					download
					class="flex h-[52px] items-center justify-center gap-2 rounded-[14px] bg-white text-sm font-bold text-ink no-underline"
				>
					<svg
						width="18"
						height="18"
						viewBox="0 0 24 24"
						aria-hidden="true"
						fill="none"
						stroke="#0E1116"
						stroke-width="2"
						stroke-linecap="round"
					>
						<rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" />
					</svg>
					{m.cheer_add_calendar()}
				</a>
			{/if}
			<button
				type="button"
				onclick={share}
				class="flex h-[52px] items-center justify-center gap-2 rounded-[14px] border border-[#3A404A] bg-transparent text-sm font-bold text-white {c.date
					? ''
					: 'col-span-2'}"
			>
				<svg
					width="18"
					height="18"
					viewBox="0 0 24 24"
					aria-hidden="true"
					fill="none"
					stroke="#FFFFFF"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M12 3v13M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
				</svg>
				{m.cheer_send_family()}
			</button>
		</div>

		<a
			href={resolve('/[[lang=locale]]', { lang: langParam() })}
			class="mx-4 mt-auto mb-7 flex min-h-11 items-center justify-between border-t border-[#262B33] pt-4 text-white no-underline"
		>
			<span class="text-[13px] text-[#C9CCD3]">
				{m.cheer_racing_yourself()} <b class="text-white">{m.cheer_make_own()}</b>
			</span>
			<svg
				width="18"
				height="18"
				viewBox="0 0 24 24"
				aria-hidden="true"
				fill="none"
				stroke="#FF8A5C"
				stroke-width="2.4"
				stroke-linecap="round"
				stroke-linejoin="round"
			>
				<path d="M5 12h14M13 6l6 6-6 6" />
			</svg>
		</a>
	</div>

	<div
		role="status"
		aria-live="polite"
		class="pointer-events-none fixed inset-x-0 bottom-6 flex justify-center px-4 transition-opacity {toast
			? 'opacity-100'
			: 'opacity-0'}"
	>
		<span class="rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-ink shadow-lg">
			{toast}
		</span>
	</div>
</div>
