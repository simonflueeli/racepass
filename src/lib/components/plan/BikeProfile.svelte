<script lang="ts">
	import type { BikeSectionPlan } from '#lib/engine-client.ts';

	let {
		profile,
		fromM,
		toM,
		sections,
		power = false,
		height = 70,
		label
	}: {
		/** [distance m, elevation m] along the whole bike course. */
		profile: [number, number][];
		fromM: number;
		toM: number;
		sections: BikeSectionPlan[];
		/** Draws a power target bar per section (desktop pacing chart). */
		power?: boolean;
		height?: number;
		label: string;
	} = $props();

	const W = 342;
	const H = 96;
	const span = $derived(Math.max(1, toM - fromM));
	const x = (d: number) => ((d - fromM) / span) * W;

	const pts = $derived(profile.filter(([d]) => d >= fromM - 1 && d <= toM + 1));
	const eleMin = $derived(Math.min(...pts.map((p) => p[1])));
	const eleSpan = $derived(Math.max(1, Math.max(...pts.map((p) => p[1])) - eleMin));
	// With power bars the elevation line keeps to the upper part of the chart.
	const top = 8;
	const bottom = $derived(power ? 66 : 88);
	const y = (e: number) => top + (1 - (e - eleMin) / eleSpan) * (bottom - top);

	const line = $derived(
		pts.map(([d, e], i) => `${i ? 'L' : 'M'}${x(d).toFixed(1)} ${y(e).toFixed(1)}`).join(' ')
	);
	const area = $derived(
		pts.length
			? `${line} L${x(pts[pts.length - 1][0]).toFixed(1)} ${H} L${x(pts[0][0]).toFixed(1)} ${H} Z`
			: ''
	);

	const maxW = $derived(
		Math.max(1, ...sections.map((s) => (s.mode === 'cap' ? s.capW : s.targetW) ?? 0))
	);
	const barH = (s: BikeSectionPlan) => {
		if (s.mode === 'spin') return 5;
		const w = (s.mode === 'cap' ? s.capW : s.targetW) ?? 0;
		return w > 0 ? 8 + (w / maxW) * 20 : 0;
	};
</script>

<svg
	viewBox="0 0 {W} {H}"
	preserveAspectRatio="none"
	role="img"
	aria-label={label}
	class="block w-full"
	style:height="{height}px"
>
	{#each sections as s (s.sectionIndex)}
		<rect
			x={x(s.startM)}
			y="0"
			width={Math.max(0, x(s.endM) - x(s.startM))}
			height={H}
			fill={s.kind === 'climb' ? '#FFD3BF' : '#FFF1EA'}
			data-kind={s.kind}
		/>
	{/each}
	{#each sections.slice(1) as s (s.sectionIndex)}
		<rect x={x(s.startM) - 0.4} y="0" width="0.8" height={H} fill="#FFFFFF" />
	{/each}
	<path d={area} fill="#0E1116" fill-opacity="0.08" />
	<path
		d={line}
		fill="none"
		stroke="#0E1116"
		stroke-width="1.6"
		vector-effect="non-scaling-stroke"
	/>
	{#if power}
		{#each sections as s (s.sectionIndex)}
			{#if barH(s) > 0}
				<rect
					x={x(s.startM) + 1.5}
					y={H - barH(s)}
					width={Math.max(0, x(s.endM) - x(s.startM) - 3)}
					height={barH(s)}
					rx="1.5"
					fill={s.mode === 'cap' ? '#C2410C' : s.mode === 'spin' ? '#B9B9B0' : '#FF5A1F'}
					fill-opacity="0.85"
					data-power-bar={s.mode}
				/>
			{/if}
		{/each}
	{/if}
</svg>
