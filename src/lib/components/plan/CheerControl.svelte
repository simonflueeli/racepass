<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import type { CheerView } from '#lib/cheer-format.ts';

	let {
		raceId,
		cheer,
		mode,
		label = 'Share cheer link',
		summary = '',
		class: cls = ''
	}: {
		raceId: string;
		cheer: CheerView;
		/** "dialog": a button that opens the controls in a modal. "card": the dark desktop card. */
		mode: 'dialog' | 'card';
		label?: string;
		summary?: string;
		class?: string;
	} = $props();

	const uid = $props.id();
	let typed = $state<string | null>(null);
	let busy = $state(false);
	let error = $state('');
	let note = $state('');
	let dialog: HTMLDialogElement | undefined = $state();

	const name = $derived(typed ?? cheer.link?.displayName ?? cheer.defaultName);
	const dark = $derived(mode === 'card');

	async function put(enabled: boolean) {
		busy = true;
		error = note = '';
		try {
			const res = await fetch(`/api/races/${raceId}/cheer`, {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ enabled, displayName: name })
			});
			if (!res.ok) throw new Error();
			await invalidateAll();
		} catch {
			error = 'Could not update the cheer link. Try again.';
		} finally {
			busy = false;
		}
	}

	async function copy() {
		if (!cheer.link) return;
		try {
			await navigator.clipboard.writeText(cheer.link.url);
			note = 'Link copied';
		} catch {
			note = 'Copy failed. Select the link and copy it.';
		}
	}

	async function share() {
		if (!cheer.link) return;
		try {
			if (navigator.share) {
				await navigator.share({
					title: `Cheer for ${cheer.link.displayName}`,
					url: cheer.link.url
				});
				return;
			}
		} catch (e) {
			if (e instanceof DOMException && e.name === 'AbortError') return;
		}
		await copy();
	}

	const field = $derived(
		dark ? 'border-0 bg-[#171B22] text-white' : 'border border-line bg-card text-ink'
	);
	const btnPrimary = $derived(dark ? 'bg-white text-ink' : 'bg-ink text-white');
</script>

{#snippet panel()}
	<div data-testid="cheer-panel">
		{#if !cheer.link}
			<label for="{uid}-name" class="text-sm font-semibold">Name family will see</label>
			<input
				id="{uid}-name"
				value={name}
				oninput={(e) => (typed = e.currentTarget.value)}
				maxlength="30"
				autocomplete="given-name"
				class="mt-1.5 h-12 w-full rounded-xl px-4 text-base {field}"
			/>
			<p class="mt-1.5 text-xs {dark ? 'text-[#A3A8B3]' : 'text-muted'}">
				First name only. The page shows planned times, never your numbers.
			</p>
			<button
				type="button"
				disabled={busy || !name.trim()}
				onclick={() => put(true)}
				class="mt-3 h-12 w-full rounded-xl text-sm font-bold disabled:opacity-40 {btnPrimary}"
			>
				Create cheer link
			</button>
		{:else}
			<div
				class="flex items-center gap-2 rounded-xl p-1 pl-3 {dark
					? 'bg-[#171B22]'
					: 'border border-line bg-card'} {cheer.link.enabled ? '' : 'opacity-60'}"
			>
				<span
					class="min-w-0 grow truncate text-[13px] {dark ? 'text-[#C9CCD3]' : 'text-ink'}"
					data-testid="cheer-url"
				>
					{cheer.link.url.replace(/^https?:\/\//, '')}
				</span>
				<button
					type="button"
					onclick={copy}
					class="h-10 rounded-[9px] px-3.5 text-[13px] font-bold {btnPrimary}"
				>
					Copy
				</button>
				<button
					type="button"
					onclick={share}
					class="h-10 rounded-[9px] border px-3.5 text-[13px] font-bold {dark
						? 'border-[#3A404A] text-white'
						: 'border-line text-ink'}"
				>
					Share
				</button>
			</div>
			<div class="mt-3 flex items-center justify-between gap-3">
				<span id="{uid}-active" class="text-sm font-semibold">Link active</span>
				<button
					type="button"
					role="switch"
					aria-checked={cheer.link.enabled}
					aria-labelledby="{uid}-active"
					disabled={busy}
					onclick={() => put(!cheer.link?.enabled)}
					class="relative h-7 w-12 rounded-full transition-colors disabled:opacity-50 {cheer.link
						.enabled
						? 'bg-accent'
						: dark
							? 'bg-[#3A404A]'
							: 'bg-[#C9CCD3]'}"
				>
					<span
						class="absolute top-0.5 left-0.5 size-6 rounded-full bg-white transition-transform {cheer
							.link.enabled
							? 'translate-x-5'
							: ''}"
					></span>
				</button>
			</div>
			{#if !cheer.link.enabled}
				<p class="mt-2 text-xs {dark ? 'text-[#A3A8B3]' : 'text-muted'}">
					Switched off: anyone opening the link sees a "not active" page.
				</p>
			{/if}
		{/if}
		{#if note}<p role="status" class="mt-2 text-xs font-medium">{note}</p>{/if}
		{#if error}<p role="alert" class="mt-2 text-xs font-medium text-[#B42318]">{error}</p>{/if}
	</div>
{/snippet}

{#if mode === 'card'}
	<div id="cheer" class="rounded-[20px] bg-ink p-[18px] text-white" data-testid="cheer-card">
		<span class="text-[11px] font-bold tracking-[0.07em] text-accent-soft uppercase">
			Cheer link
		</span>
		<p class="mt-2 mb-3 text-sm leading-normal">{summary}</p>
		{@render panel()}
	</div>
{:else}
	<button type="button" onclick={() => dialog?.showModal()} class={cls}>{label}</button>
	<dialog
		bind:this={dialog}
		aria-label="Cheer link"
		class="m-auto w-[calc(100%-32px)] max-w-[420px] rounded-[20px] bg-ground p-5 text-ink backdrop:bg-black/50"
	>
		<div class="flex items-start justify-between gap-3">
			<h2 class="text-base font-bold">Cheer link</h2>
			<button
				type="button"
				onclick={() => dialog?.close()}
				class="-mt-1 -mr-2 flex size-11 items-center justify-center text-xl"
				aria-label="Close"
			>
				×
			</button>
		</div>
		<p class="mt-1 mb-4 text-sm text-muted">
			Family sees where to stand and when you'll pass. Planned times and your first name only.
		</p>
		{@render panel()}
	</dialog>
{/if}
