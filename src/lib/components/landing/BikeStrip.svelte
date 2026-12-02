<div
	class="flex h-[76px] -rotate-[1.5deg] overflow-hidden rounded-md border-2 border-ink bg-white shadow-[0_10px_24px_rgba(14,17,22,0.12)]"
	role="img"
	aria-label="Bike sticker: 205 watts target. Km 0 to 17 at 210 W, km 17 to 21 up to 250 W, km 21 to 30 spin, km 30 to 36 at 205 W, km 36 to 39 up to 255 W."
>
	<div
		class="flex w-[54px] shrink-0 flex-col justify-between bg-ink px-2 py-1.5 text-white sm:w-[74px]"
	>
		<span class="text-[10px] font-bold text-accent-soft">BIKE</span>
		<span class="mb">205</span>
	</div>
	<div class="mc first" style="flex: 17 1 0">
		<span class="mk">KM 0–17</span><span class="mb">210</span>
	</div>
	<div class="mc bg-accent" style="flex: 9 1 0">
		<span class="mk">17–21</span><span class="mb">≤250</span>
	</div>
	<div class="mc" style="flex: 9 1 0">
		<span class="mk">21–30</span><span class="mb">SPIN</span>
	</div>
	<div class="mc" style="flex: 9 1 0"><span class="mk">30–36</span><span class="mb">205</span></div>
	<div class="mc bg-accent" style="flex: 9 1 0">
		<span class="mk">36–39</span><span class="mb">≤255</span>
	</div>
</div>

<style>
	.mc {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		min-width: 0;
		padding: 6px 4px 6px 6px;
		border-left: 2px solid #0e1116;
	}
	.mc.first {
		border-left: 0;
	}
	.mk {
		font-size: 10px;
		font-weight: 700;
		white-space: nowrap;
	}
	.mb {
		font-family: var(--font-display);
		font-stretch: 68%;
		font-weight: 900;
		font-size: 18px;
		line-height: 0.9;
	}
	@media (min-width: 640px) {
		.mc {
			padding: 6px 8px;
		}
		.mb {
			font-size: 30px;
		}
	}
</style>
