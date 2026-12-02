<script lang="ts">
	const items = [
		{
			q: 'Do I need a power meter?',
			a: 'No. Without one you get speed targets per section, estimated from a recent ride.'
		},
		{
			q: 'Which watches work?',
			a: 'Any that exports a .FIT file. You upload it yourself after the race. No account linking needed.'
		},
		{
			q: 'Who sees my data?',
			a: 'Only you. Your cheer link shows planned times, nothing else, and you can switch it off.'
		}
	];
</script>

<section
	id="faq"
	class="mx-auto flex max-w-[1200px] scroll-mt-4 flex-wrap gap-8 px-5 py-14 md:gap-12 md:px-8 md:py-[88px]"
	aria-labelledby="faq-h"
>
	<h2 id="faq-h" class="h2 flex-[1_1_300px]">Questions</h2>
	<div class="min-w-0 flex-[2_1_520px] border-b border-[#DCDCD5]">
		{#each items as item (item.q)}
			<details class="group border-t border-[#DCDCD5]">
				<summary
					class="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 py-5 text-lg font-semibold [&::-webkit-details-marker]:hidden"
				>
					{item.q}
					<span
						class="text-2xl leading-none text-accent-dark group-open:rotate-45"
						aria-hidden="true"
					>
						+
					</span>
				</summary>
				<p class="-mt-2 pb-5 text-[15px] leading-normal text-[#3F4450]">{item.a}</p>
			</details>
		{/each}
	</div>
</section>
