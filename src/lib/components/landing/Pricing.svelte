<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import CurrencySwitch from '#lib/components/app/CurrencySwitch.svelte';
	import { formatPrice, type Currency } from '#lib/currency.ts';
	import { currencyState } from '#lib/currency-state.svelte.ts';

	onMount(() => void currencyState.init());
</script>

<section
	id="pricing"
	class="scroll-mt-4 border-y border-line bg-white py-14 md:py-[88px]"
	aria-labelledby="pricing-h"
>
	<div class="mx-auto max-w-[1200px] px-5 md:px-8">
		<div class="flex flex-wrap items-end justify-between gap-4">
			<h2 id="pricing-h" class="h2">Pay per race.<br />No subscription.</h2>
			<CurrencySwitch
				value={currencyState.value}
				onchange={(c: Currency) => currencyState.set(c)}
			/>
		</div>
		<div class="mt-10 grid grid-cols-[repeat(auto-fit,minmax(min(100%,280px),1fr))] gap-4">
			<div class="rounded-3xl bg-ground p-7">
				<h3 class="text-[15px] font-bold">Prediction</h3>
				<div class="mt-2 num text-[64px] leading-tight font-black">Free</div>
				<p class="mt-2 text-sm leading-normal text-[#3F4450]">
					Finish time and splits for any course.
				</p>
				<a
					href={resolve('/plan/new')}
					class="mt-6 flex h-[52px] items-center justify-center rounded-[14px] border border-[#C9C9C1] font-bold hover:border-ink"
				>
					Start free
				</a>
			</div>
			<div class="rounded-3xl bg-ink p-7 text-white">
				<div class="flex items-center justify-between">
					<h3 class="text-[15px] font-bold">Race Pass</h3>
					<span
						class="rounded-md bg-accent px-2 py-1 text-[11px] font-bold tracking-[0.06em] text-ink"
					>
						MOST POPULAR
					</span>
				</div>
				<div class="mt-2 num text-[64px] leading-tight font-black" data-testid="price-race">
					{formatPrice(currencyState.value, 'race_pass')}
				</div>
				<p class="mt-2 text-sm leading-normal text-[#C9CCD3]">
					Full plan, fuel timeline, weather update, stickers, cheer link and review. One race.
				</p>
				<a
					href={resolve('/plan/new')}
					class="mt-6 flex h-[52px] items-center justify-center rounded-[14px] bg-accent font-bold text-ink hover:bg-accent-soft"
				>
					Get Race Pass
				</a>
			</div>
			<div class="rounded-3xl bg-ground p-7">
				<h3 class="text-[15px] font-bold">Season Pass</h3>
				<div class="mt-2 num text-[64px] leading-tight font-black" data-testid="price-season">
					{formatPrice(currencyState.value, 'season_pass')}
				</div>
				<p class="mt-2 text-sm leading-normal text-[#3F4450]">
					Everything in Race Pass, unlimited races for 12 months.
				</p>
				<a
					href={resolve('/plan/new')}
					class="mt-6 flex h-[52px] items-center justify-center rounded-[14px] border border-[#C9C9C1] font-bold hover:border-ink"
				>
					Get Season Pass
				</a>
			</div>
		</div>
	</div>
</section>
