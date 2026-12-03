<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import type { AidStation, Course } from '#lib/engine-client.ts';
	import { formatKm, formatMeters } from '#lib/format.ts';

	let {
		course,
		aidStations,
		label = m.export_bike_caps(),
		onAddAid
	}: {
		course: Course;
		aidStations: AidStation[];
		label?: string;
		/** Called with the distance (m) when the elevation profile is tapped. */
		onAddAid?: (atM: number) => void;
	} = $props();

	const MW = 342;
	const MH = 140;
	const PAD = 16;

	const track = $derived.by(() => {
		const pts = course.profile;
		const stepN = Math.max(1, Math.ceil(pts.length / 400));
		return pts.filter((_, i) => i % stepN === 0 || i === pts.length - 1);
	});

	/** Equirectangular projection fitted to the bbox. */
	const project = $derived.by(() => {
		const [minLon, minLat, maxLon, maxLat] = course.bbox;
		const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
		const w = Math.max((maxLon - minLon) * k, 1e-9);
		const h = Math.max(maxLat - minLat, 1e-9);
		const scale = Math.min((MW - 2 * PAD) / w, (MH - 2 * PAD) / h);
		const ox = (MW - w * scale) / 2;
		const oy = (MH - h * scale) / 2;
		return (lat: number, lon: number): [number, number] => [
			ox + (lon - minLon) * k * scale,
			oy + (maxLat - lat) * scale
		];
	});

	const routePath = $derived(
		track
			.map((p, i) => {
				const [x, y] = project(p.lat, p.lon);
				return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
			})
			.join('')
	);
	const startXY = $derived(project(course.start.lat, course.start.lon));

	function pointAt(atM: number) {
		let best = course.profile[0];
		for (const p of course.profile) if (Math.abs(p.d - atM) < Math.abs(best.d - atM)) best = p;
		return best;
	}
	const aidXY = $derived(
		aidStations.map((a) => {
			const p = pointAt(a.atM);
			return project(p.lat, p.lon);
		})
	);

	const EW = 342;
	const EH = 96;
	const eleRange = $derived.by(() => {
		let lo = Infinity;
		let hi = -Infinity;
		for (const p of track) {
			lo = Math.min(lo, p.ele);
			hi = Math.max(hi, p.ele);
		}
		return { lo, span: Math.max(hi - lo, 20) };
	});
	const eleLine = $derived(
		track
			.map((p, i) => {
				const x = (p.d / course.distanceM) * EW;
				const y = 8 + (1 - (p.ele - eleRange.lo) / eleRange.span) * (EH - 20);
				return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
			})
			.join('')
	);
	const eleArea = $derived(`${eleLine}L${EW} ${EH}L0 ${EH}Z`);

	const climbs = $derived(course.sections.filter((s) => s.kind === 'climb').length);
	const loopText = $derived(
		`${label} · ${course.loops === 1 ? m.course_loop_caps({ n: 1 }) : m.course_loops_caps({ n: course.loops })}`
	);

	function tap(e: MouseEvent & { currentTarget: HTMLButtonElement }) {
		if (!onAddAid || e.detail === 0) return; // keyboard activation has no position
		const r = e.currentTarget.getBoundingClientRect();
		const frac = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
		onAddAid(Math.round(frac * course.distanceM));
	}
</script>

<div class="overflow-hidden rounded-[20px] border border-line bg-card">
	<div class="relative h-[140px] bg-[#EEF0EA]">
		<svg
			viewBox="0 0 {MW} {MH}"
			preserveAspectRatio="xMidYMid meet"
			class="h-full w-full"
			role="img"
			aria-label={m.course_map_aria({ what: label.toLowerCase(), n: course.loops })}
		>
			<g stroke="#DCDFD6" stroke-width="1">
				<path d="M0 44H342M0 88H342M0 132H342M86 0V176M171 0V176M256 0V176" />
			</g>
			<path
				d={routePath}
				fill="none"
				stroke="#FF5A1F"
				stroke-width="4"
				stroke-linejoin="round"
				stroke-linecap="round"
			/>
			<circle cx={startXY[0]} cy={startXY[1]} r="7" fill="#0E1116" />
			<circle cx={startXY[0]} cy={startXY[1]} r="3" fill="#FFFFFF" />
			<g fill="#FFFFFF" stroke="#0E1116" stroke-width="2">
				{#each aidXY as [x, y], i (i)}<circle cx={x} cy={y} r="5" />{/each}
			</g>
		</svg>
		<span
			class="absolute top-3 left-3 rounded-md bg-ink px-2 py-1 text-[11px] font-bold tracking-wider text-white"
		>
			{loopText}
		</span>
	</div>

	<div class="px-4 pt-3 pb-1">
		<button
			type="button"
			onclick={tap}
			disabled={!onAddAid}
			aria-label={m.course_profile_aria()}
			class="relative block h-14 w-full cursor-crosshair border-0 bg-transparent p-0 disabled:cursor-default"
		>
			<svg
				viewBox="0 0 {EW} {EH}"
				preserveAspectRatio="none"
				class="h-full w-full"
				aria-hidden="true"
			>
				<path d={eleArea} fill="#FFE3D6" />
				<path
					d={eleLine}
					fill="none"
					stroke="#0E1116"
					stroke-width="2"
					vector-effect="non-scaling-stroke"
				/>
				{#each aidStations as a, i (i)}
					{@const x = (a.atM / course.distanceM) * EW}
					<line
						x1={x}
						x2={x}
						y1="0"
						y2={EH}
						stroke="#0E1116"
						stroke-width="1.5"
						stroke-dasharray="3 3"
						vector-effect="non-scaling-stroke"
					/>
				{/each}
			</svg>
		</button>
	</div>

	<div class="grid grid-cols-3 border-t border-line-soft">
		<div class="px-4 py-3">
			<div class="num text-[26px] font-extrabold">
				{formatKm(course.distanceM)}<span class="text-sm"> km</span>
			</div>
			<div class="text-[11px] text-muted">{m.new_distance()}</div>
		</div>
		<div class="border-l border-line-soft px-4 py-3">
			<div class="num text-[26px] font-extrabold">
				{formatMeters(course.gainM)}<span class="text-sm"> m</span>
			</div>
			<div class="text-[11px] text-muted">{m.course_climbing()}</div>
		</div>
		<div class="border-l border-line-soft px-4 py-3">
			<div class="num text-[26px] font-extrabold">{climbs}</div>
			<div class="text-[11px] text-muted">{m.course_key_climbs()}</div>
		</div>
	</div>
</div>
