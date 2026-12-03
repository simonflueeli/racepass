<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
</script>

<section
	id="how"
	class="scroll-mt-4 border-y border-line bg-white py-14 md:py-[88px]"
	aria-labelledby="how-h"
>
	<div class="mx-auto max-w-[1200px] px-5 md:px-8">
		<h2 id="how-h" class="h2">{m.how_title_1()}<br />{m.how_title_2()}</h2>
		<div class="mt-10 grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-4">
			<div class="rounded-3xl bg-ground p-6">
				<div class="num text-[64px] leading-none font-black text-accent-dark">01</div>
				<h3 class="mt-4 text-xl font-semibold">{m.how_1_title()}</h3>
				<p class="mt-2 text-[15px] leading-normal text-[#3F4450]">
					{m.how_1_text()}
				</p>
			</div>
			<div class="rounded-3xl bg-ground p-6">
				<div class="num text-[64px] leading-none font-black text-accent-dark">02</div>
				<h3 class="mt-4 text-xl font-semibold">{m.how_2_title()}</h3>
				<p class="mt-2 text-[15px] leading-normal text-[#3F4450]">
					{m.how_2_text()}
				</p>
			</div>
			<div class="rounded-3xl bg-ink p-6 text-white">
				<div class="num text-[64px] leading-none font-black text-accent-soft">03</div>
				<h3 class="mt-4 text-xl font-semibold">{m.how_3_title()}</h3>
				<p class="mt-2 text-[15px] leading-normal text-[#C9CCD3]">
					{m.how_3_text()}
				</p>
			</div>
		</div>
	</div>
</section>
