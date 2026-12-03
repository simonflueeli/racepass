<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
</script>

<section
	class="mx-auto max-w-[1200px] px-5 py-14 md:px-8 md:py-[88px]"
	aria-labelledby="features-h"
>
	<h2 id="features-h" class="h2">{m.features_title_1()}<br />{m.features_title_2()}</h2>
	<div class="mt-10 grid grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] gap-4">
		<div class="rounded-3xl border border-line bg-white p-6">
			<div class="text-xs font-bold tracking-[0.06em] text-accent-dark">
				{m.features_fuel_tag()}
			</div>
			<h3 class="mt-2 text-[22px] font-semibold">{m.features_fuel_title()}</h3>
			<ul class="mt-[18px] flex flex-col gap-0.5 text-sm">
				<li class="grid grid-cols-[60px_1fr_auto] border-t border-line-soft py-2.5">
					<span class="num text-xl font-extrabold">0:45</span><span>{m.features_fuel_gel()}</span>
					<span class="num text-lg font-extrabold">25 g</span>
				</li>
				<li class="-mx-2 grid grid-cols-[60px_1fr_auto] rounded-[10px] bg-[#FFF1EA] px-2 py-2.5">
					<span class="num text-xl font-extrabold">1:10</span><span>
						<b>{m.features_fuel_aid()}</b> · {m.features_fuel_swap()}
					</span>
					<span class="num text-lg font-extrabold">60 g</span>
				</li>
				<li class="grid grid-cols-[60px_1fr_auto] border-t border-line-soft py-2.5">
					<span class="num text-xl font-extrabold">2:05</span><span>
						{m.eng_fuel_caffeine_gel()}
					</span>
					<span class="num text-lg font-extrabold">25 g</span>
				</li>
			</ul>
		</div>
		<div class="rounded-3xl bg-ink p-6 text-white">
			<div class="text-xs font-bold tracking-[0.06em] text-accent-soft">
				{m.features_cheer_tag()}
			</div>
			<h3 class="mt-2 text-[22px] font-semibold">{m.features_cheer_title()}</h3>
			<ul class="mt-[18px] flex flex-col text-sm">
				<li class="grid grid-cols-[70px_1fr] border-t border-[#262B33] py-2.5">
					<span class="num text-[22px] font-extrabold">08:41</span><span class="text-[#C9CCD3]">
						{m.eng_cheer_swim_exit()}
					</span>
				</li>
				<li class="grid grid-cols-[70px_1fr] border-t border-[#262B33] py-2.5">
					<span class="num text-[22px] font-extrabold">10:01</span><span class="text-[#C9CCD3]">
						{m.eng_cheer_bike_loop_end({ n: 1 })}
					</span>
				</li>
				<li
					class="-mx-3 mt-1 grid grid-cols-[70px_1fr] rounded-[10px] bg-accent px-3 py-2.5 text-ink"
				>
					<span class="num text-[22px] font-extrabold">13:02</span><span class="font-semibold">
						{m.eng_cheer_finish_line()}
					</span>
				</li>
			</ul>
		</div>
		<div class="rounded-3xl border border-line bg-white p-6">
			<div class="text-xs font-bold tracking-[0.06em] text-[#2457E6]">
				{m.features_review_tag()}
			</div>
			<h3 class="mt-2 text-[22px] font-semibold">{m.features_review_title()}</h3>
			<p class="mt-2 text-[15px] leading-normal text-[#3F4450]">
				{m.features_review_text()}
			</p>
			<svg
				width="100%"
				height="70"
				viewBox="0 0 326 60"
				preserveAspectRatio="none"
				role="img"
				aria-label={m.features_review_aria()}
				class="mt-3.5 block"
			>
				<polyline
					points="8,28 70,28 86,20 240,20 256,12 318,12"
					fill="none"
					stroke="#8A8A80"
					stroke-width="2"
					stroke-dasharray="4 4"
					vector-effect="non-scaling-stroke"
				/>
				<polyline
					points="8,26 54,24 101,21 148,22 194,25 210,28 240,38 272,46 302,50 318,44"
					fill="none"
					stroke="#0E1116"
					stroke-width="2.4"
					vector-effect="non-scaling-stroke"
				/>
			</svg>
		</div>
	</div>
</section>
