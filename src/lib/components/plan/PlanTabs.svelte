<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import { resolve } from '$app/paths';

	let { raceId, active }: { raceId: string; active: 'plan' | 'fuel' | 'export' | 'review' } =
		$props();

	const tabBase = 'py-2.5 text-sm no-underline';
	const on = 'font-semibold border-b-2 border-accent';
	const off = 'font-medium text-muted';
</script>

<!-- Desktop top bar (shown from 1024 px up). -->
<nav
	class="hidden items-center justify-between gap-4 border-b border-line bg-ground px-8 py-4 lg:flex"
	aria-label={m.tabs_aria()}
	data-testid="plan-tabs"
>
	<div class="flex items-center gap-6">
		<a href={resolve('/races')} class="flex items-center gap-2 text-[17px] font-bold no-underline">
			<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
				<rect x="2" y="5" width="20" height="14" rx="3" fill="#0E1116" /><path
					d="M6 15l3-6 3 4 2-2 4 4"
					stroke="#FF5A1F"
					stroke-width="2"
					fill="none"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			</svg>
			Pacecard
		</a>
		<a
			href={resolve('/races/[id]/plan', { id: raceId })}
			class="{tabBase} {active === 'plan' ? on : off}"
			aria-current={active === 'plan' ? 'page' : undefined}
		>
			{m.race_plan()}
		</a>
		<a
			href={resolve('/races/[id]/fuel', { id: raceId })}
			class="{tabBase} {active === 'fuel' ? on : off}"
			aria-current={active === 'fuel' ? 'page' : undefined}
		>
			{m.tabs_fuel()}
		</a>
		<a href="{resolve('/races/[id]/plan', { id: raceId })}#cheer" class="{tabBase} {off}">
			{m.race_cheer_link()}
		</a>
		<a
			href={resolve('/races/[id]/review', { id: raceId })}
			class="{tabBase} {active === 'review' ? on : off}"
			aria-current={active === 'review' ? 'page' : undefined}
		>
			{m.tabs_review()}
		</a>
	</div>
	<div class="flex items-center gap-2.5">
		<a
			href={resolve('/races/[id]/export', { id: raceId })}
			class="flex h-11 items-center rounded-xl border px-4 text-sm font-semibold no-underline {active ===
			'export'
				? 'border-ink bg-ink text-white'
				: 'border-line bg-card'}"
			aria-current={active === 'export' ? 'page' : undefined}
		>
			{m.tabs_export()}
		</a>
		<a
			href="{resolve('/races/[id]/plan', { id: raceId })}#cheer"
			class="flex h-11 items-center rounded-xl bg-accent px-4 text-sm font-bold text-ink no-underline"
		>
			{m.tabs_share_cheer()}
		</a>
	</div>
</nav>
