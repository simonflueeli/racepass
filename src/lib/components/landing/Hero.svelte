<script lang="ts">
	import { resolve } from '$app/paths';
	import BikeStrip from './BikeStrip.svelte';
</script>

<div
	class="mx-auto flex max-w-[1200px] flex-wrap items-center gap-12 px-5 pt-6 pb-14 md:px-8 md:pt-12 md:pb-[72px]"
>
	<div class="min-w-0 flex-[1_1_480px]">
		<div
			class="inline-flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1.5 text-[13px] font-semibold"
		>
			<span class="size-2 rounded-full bg-accent" aria-hidden="true"></span>For 70.3 and
			full-distance triathletes
		</div>
		<h1
			class="mt-5 num text-[64px] leading-[0.86] font-black tracking-[-0.01em] uppercase sm:text-[88px] lg:text-[112px]"
		>
			Your race,<br />planned to<br /><span class="text-accent-dark">the watt.</span>
		</h1>
		<p class="mt-6 max-w-[520px] text-[17px] leading-normal text-[#3F4450] sm:text-[19px]">
			Upload any course GPX. Get bike targets for every climb, a fuel timeline matched to the aid
			stations, and stickers for your top tube.
		</p>
		<div class="mt-8 flex flex-wrap gap-3">
			<a
				href={resolve('/plan/new')}
				class="inline-flex h-[58px] items-center gap-2.5 rounded-2xl bg-accent px-6 text-base font-bold text-ink hover:bg-accent-soft"
			>
				Upload a GPX, it's free
				<svg
					width="18"
					height="18"
					viewBox="0 0 24 24"
					aria-hidden="true"
					fill="none"
					stroke="#0E1116"
					stroke-width="2.4"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M5 12h14M13 6l6 6-6 6" />
				</svg>
			</a>
			<a
				href="#sample"
				class="inline-flex h-[58px] items-center rounded-2xl border border-[#C9C9C1] px-[22px] text-base font-bold hover:border-ink"
			>
				See a sample plan
			</a>
		</div>
		<div class="mt-5 text-[13px] text-muted">
			Any race · any watch · free finish-time prediction
		</div>
	</div>

	<div id="sample" class="flex min-w-0 flex-[1_1_420px] scroll-mt-6 flex-col gap-3.5">
		<div class="rounded-[28px] bg-ink p-6 text-white sm:p-7">
			<div class="text-[13px] text-[#A3A8B3]">IRONMAN 70.3 Rapperswil-Jona · sample plan</div>
			<div class="mt-3 num text-[72px] leading-[0.85] font-black sm:text-[104px]">4:56:00</div>
			<div class="mt-5 flex h-3 gap-[3px] overflow-hidden rounded-[4px]" aria-hidden="true">
				<span class="bg-swim" style="flex: 35 1 0"></span><span
					style="flex: 4 1 0; background: #3a404a"
				></span><span class="bg-accent" style="flex: 152 1 0"></span><span
					style="flex: 2.5 1 0; background: #3a404a"
				></span><span class="bg-white" style="flex: 102 1 0"></span>
			</div>
			<svg
				width="100%"
				height="90"
				viewBox="0 0 342 96"
				preserveAspectRatio="none"
				role="img"
				aria-label="Bike course elevation profile with two climbs"
				class="mt-5 block"
			>
				<rect x="55" y="0" width="30" height="96" fill="#2A1A14" />
				<rect x="205" y="0" width="40" height="96" fill="#2A1A14" />
				<path
					d="M0 80 L20 78 L40 74 L55 60 L65 40 L75 36 L85 50 L100 70 L120 72 L140 66 L150 58 L160 62 L175 74 L190 76 L205 70 L215 52 L225 30 L235 26 L245 42 L260 64 L280 72 L300 70 L320 76 L342 80"
					fill="none"
					stroke="#FF5A1F"
					stroke-width="2.2"
					vector-effect="non-scaling-stroke"
				/>
			</svg>
			<div class="mt-2.5 flex items-baseline justify-between text-[13px]">
				<span class="text-[#A3A8B3]">Climb 1 · cap</span><span
					class="num text-[22px] font-extrabold"
				>
					250 W
				</span>
			</div>
		</div>
		<BikeStrip />
	</div>
</div>
