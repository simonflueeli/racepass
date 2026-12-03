<script lang="ts">
	import { resolve } from '$app/paths';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import PlanTabs from '#lib/components/plan/PlanTabs.svelte';
	import { bikeSticker, legTimes, km, type ExportKind, type ExportPlan } from '#lib/export/data.ts';
	import { formatPace } from '#lib/format.ts';
	import { currentLocale, m } from '#lib/i18n/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const exportPlan = $derived<ExportPlan>({
		race: data.race,
		plan: data.plan,
		athlete: data.athlete,
		distances: data.distances,
		course: data.course,
		planVersion: data.planVersion,
		firstName: data.firstName
	});
	const sticker = $derived(bikeSticker(exportPlan));
	const previewCells = $derived(sticker.cells.slice(0, 6));
	const legs = $derived(legTimes(data.plan));

	let busy = $state<ExportKind | null>(null);
	let error = $state('');
	let done = $state('');

	const labels = $derived<Record<ExportKind, string>>({
		stickers: m.export_sticker_sheet(),
		lockscreen: m.export_lockscreen(),
		plan: m.export_plan_pdf()
	});

	async function run(kind: ExportKind) {
		busy = kind;
		error = done = '';
		try {
			// Loaded on demand: pdf-lib, fontkit and the fonts stay out of the page bundle.
			const { download } = await import('#lib/export/client.ts');
			await download(kind, exportPlan);
			done = m.export_saved({ what: labels[kind] });
		} catch (err) {
			console.error(err);
			error = m.export_error({
				what: currentLocale() === 'en' ? labels[kind].toLowerCase() : labels[kind]
			});
		} finally {
			busy = null;
		}
	}

	const btn =
		'min-h-10 shrink-0 rounded-[11px] bg-ink px-3.5 text-[13px] font-bold whitespace-nowrap text-white disabled:opacity-50';
	const mk = 'text-[7px] font-bold';
	const mb = 'num leading-[0.9] font-black [font-stretch:68%]';
</script>

<svelte:head><title>{m.race_export()} · {data.race.name} · Pacecard</title></svelte:head>

<div class="min-h-dvh bg-ground">
	<PlanTabs raceId={data.race.id} active="export" />
	<AppShell>
		<div class="lg:hidden">
			<AppHeader
				backHref={resolve('/races/[id]/plan', { id: data.race.id })}
				backLabel={m.back_to_race_plan()}
			/>
		</div>

		<div class="px-6 lg:pt-8">
			<h1 class="num text-[44px] leading-[0.95] font-extrabold uppercase">
				{m.export_h1_1()}<br />{m.export_h1_2()}
			</h1>
			<p class="mt-2 text-sm text-muted">{m.export_intro()}</p>
		</div>

		<!-- Preview (decorative, real numbers) -->
		<div
			class="mx-4 mt-[18px] flex flex-col items-center gap-3.5 overflow-hidden rounded-3xl bg-[#E6E6E0] px-3.5 py-[22px]"
			aria-hidden="true"
			data-testid="export-preview"
		>
			<div
				class="flex h-[50px] w-full max-w-[330px] -rotate-2 overflow-hidden rounded border-[1.5px] border-ink bg-card shadow-[0_6px_14px_rgba(14,17,22,0.12)]"
			>
				<div
					class="flex w-[50px] shrink-0 flex-col justify-between bg-ink px-[5px] py-1 text-white"
				>
					<span class="{mk} text-accent-soft">{m.export_bike_caps()}</span><span
						class="{mb} text-[17px]"
					>
						{sticker.headline.value}
					</span>
				</div>
				{#each previewCells as c, i (i)}
					<div
						class="flex min-w-0 flex-col justify-between px-[5px] py-1 {i > 0
							? 'border-l-[1.5px] border-ink'
							: ''} {c.value.accent ? 'bg-accent' : ''}"
						style="flex: {Math.max(9, Math.round(c.weight / 1000))} 1 0"
					>
						<span class="{mk} truncate">{c.km.replace(/^KM /, '')}</span><span
							class="{mb} overflow-hidden text-[15px] whitespace-nowrap"
						>
							{c.value.text}
						</span>
					</div>
				{/each}
			</div>
			<div class="flex items-end gap-3">
				<div
					class="flex h-[46px] w-[150px] rotate-[1.5deg] overflow-hidden rounded border-[1.5px] border-ink bg-card shadow-[0_6px_14px_rgba(14,17,22,0.12)]"
				>
					<div class="w-[38px] shrink-0 bg-ink px-[5px] py-1">
						<span class="{mk} text-accent-soft">{m.export_run_caps()}</span>
					</div>
					{#each data.plan.run.blocks as b, i (i)}
						<div
							class="flex flex-1 flex-col justify-between px-[5px] py-1 {i > 0
								? 'border-l-[1.5px] border-ink'
								: ''} {i === data.plan.run.blocks.length - 1 ? 'bg-accent' : ''}"
						>
							<span class={mk}>{km(b.startM)}–{km(b.endM)}</span><span
								class="{mb} text-sm whitespace-nowrap"
							>
								{formatPace(b.paceSPerKm)}
							</span>
						</div>
					{/each}
				</div>
				<div
					class="flex h-[58px] w-[58px] -rotate-3 flex-col justify-between rounded-md border-[1.5px] border-ink bg-card p-[5px] shadow-[0_6px_14px_rgba(14,17,22,0.12)]"
				>
					<span class={mk}>{m.sticker_target_caps()}</span><span class="{mb} text-xl">
						{legs.total}
					</span>
				</div>
				<div
					class="flex h-24 w-[50px] flex-col justify-end rounded-[10px] bg-ink p-1.5 shadow-[0_6px_14px_rgba(14,17,22,0.18)]"
				>
					<span class="{mb} text-base text-white">{legs.total}</span>
					<span class="mt-[3px] h-[3px] rounded-sm bg-accent"></span>
				</div>
			</div>
		</div>

		<div class="mx-4 mt-3.5 overflow-hidden rounded-[20px] border border-line bg-card">
			<div class="flex items-center gap-3.5 px-4 py-3.5">
				<svg
					width="22"
					height="22"
					viewBox="0 0 24 24"
					aria-hidden="true"
					fill="none"
					stroke="#0E1116"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
					class="shrink-0"
				>
					<rect x="4" y="3" width="16" height="18" rx="2" /><path
						d="M4 9h16M9 9v12"
						stroke-dasharray="2 2"
					/>
				</svg>
				<span class="min-w-0 grow">
					<b class="text-sm">{m.export_sticker_sheet()}</b>
					<small class="block text-xs text-muted">{m.export_sticker_sub()}</small>
				</span>
				<button
					type="button"
					class={btn}
					disabled={busy !== null}
					onclick={() => run('stickers')}
					data-testid="export-stickers"
				>
					{busy === 'stickers' ? m.export_making() : m.export_download()}
				</button>
			</div>
			<div class="flex items-center gap-3.5 border-t border-line-soft px-4 py-3.5">
				<svg
					width="22"
					height="22"
					viewBox="0 0 24 24"
					aria-hidden="true"
					fill="none"
					stroke="#0E1116"
					stroke-width="2"
					stroke-linecap="round"
					class="shrink-0"
				>
					<rect x="6" y="2" width="12" height="20" rx="3" /><path d="M10 18h4" />
				</svg>
				<span class="min-w-0 grow">
					<b class="text-sm">{m.export_lockscreen()}</b>
					<small class="block text-xs text-muted">{m.export_lockscreen_sub()}</small>
				</span>
				<button
					type="button"
					class={btn}
					disabled={busy !== null}
					onclick={() => run('lockscreen')}
					data-testid="export-lockscreen"
				>
					{busy === 'lockscreen' ? m.export_making() : m.export_save()}
				</button>
			</div>
			<div class="flex items-center gap-3.5 border-t border-line-soft px-4 py-3.5">
				<svg
					width="22"
					height="22"
					viewBox="0 0 24 24"
					aria-hidden="true"
					fill="none"
					stroke="#0E1116"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
					class="shrink-0"
				>
					<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path
						d="M14 3v6h6"
					/>
				</svg>
				<span class="min-w-0 grow">
					<b class="text-sm">{m.export_full_plan()}</b>
					<small class="block text-xs text-muted">{m.export_full_plan_sub()}</small>
				</span>
				<button
					type="button"
					class={btn}
					disabled={busy !== null}
					onclick={() => run('plan')}
					data-testid="export-plan"
				>
					{busy === 'plan' ? m.export_making() : m.export_download()}
				</button>
			</div>
			<div class="flex items-center gap-3.5 border-t border-line-soft px-4 py-3.5">
				<svg
					width="22"
					height="22"
					viewBox="0 0 24 24"
					aria-hidden="true"
					fill="none"
					stroke="#C2410C"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
					class="shrink-0"
				>
					<path d="M3 7l9-4 9 4-9 4z" /><path d="M3 12l9 4 9-4M3 17l9 4 9-4" />
				</svg>
				<span class="min-w-0 grow">
					<b class="text-sm">{m.export_vinyl()}</b>
					<small class="block text-xs text-muted">{m.export_vinyl_sub()}</small>
				</span>
				<button
					type="button"
					class="min-h-10 shrink-0 rounded-[11px] bg-accent px-3.5 text-[13px] font-bold whitespace-nowrap text-ink disabled:opacity-50"
					disabled
				>
					{m.export_order()}
				</button>
			</div>
		</div>

		<div class="mx-6 mt-3 min-h-5 pb-8 text-xs" aria-live="polite">
			{#if error}
				<p role="alert" class="font-medium text-[#B42318]">{error}</p>
			{:else if done}
				<p role="status" class="text-muted">{done}</p>
			{:else}
				<p class="text-muted">{m.export_note()}</p>
			{/if}
		</div>
	</AppShell>
</div>
