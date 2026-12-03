<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import { formatMinor } from '#lib/currency.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const STATUS: Record<string, string> = {
		active: 'Active',
		refunded: 'Refunded',
		expired: 'Expired',
		disputed: 'Disputed'
	};
	function passLabel(p: PageProps['data']['passes'][number]): string {
		if (p.kind === 'season_pass') return 'Season Pass';
		return p.raceName ? `Race Pass · ${p.raceName}` : 'Race Pass (race deleted)';
	}
	function passState(p: PageProps['data']['passes'][number]): string {
		if (p.status === 'active' && p.validUntil !== null && p.validUntil < Date.now())
			return 'Expired';
		const until =
			p.status === 'active' && p.validUntil !== null
				? ` until ${new Date(p.validUntil).toISOString().slice(0, 10)}`
				: '';
		return `${STATUS[p.status] ?? p.status}${until}`;
	}
	let confirming = $state(false);
	let busy = $state(false);
	let error = $state('');

	async function deleteAccount() {
		busy = true;
		error = '';
		try {
			const res = await fetch('/api/me', { method: 'DELETE' });
			if (!res.ok) throw new Error();
			window.location.assign('/');
		} catch {
			error = 'Could not delete your account. Please try again.';
			busy = false;
		}
	}
</script>

<svelte:head><title>Account · Pacecard</title></svelte:head>

<AppShell>
	<AppHeader backHref={resolve('/races')} backLabel="Back to my races" />
	<main class="px-6 pt-4 pb-8">
		<h1 class="num text-[44px] leading-[0.95] font-extrabold uppercase">Account</h1>

		<div class="mt-5 rounded-[20px] border border-line bg-card p-4">
			<div class="text-xs font-semibold text-muted">Signed in as</div>
			<div class="mt-1 text-base font-semibold break-all" data-testid="account-email">
				{data.email}
			</div>
		</div>

		<form method="POST" action="?/signOut" class="mt-4">
			<button
				type="submit"
				class="h-12 w-full rounded-2xl border border-ink bg-card text-sm font-bold"
			>
				Sign out
			</button>
		</form>

		{#if data.passes.length}
			<h2 class="mt-8 text-sm font-bold">Passes</h2>
			<ul class="mt-3 grid gap-2" data-testid="passes">
				{#each data.passes as p, i (i)}
					<li
						class="flex items-center justify-between gap-3 rounded-2xl border border-line bg-card px-4 py-3 text-sm"
					>
						<span class="font-semibold break-words">
							{passLabel(p)}
							{#if p.amountTotal !== null && p.currency}
								<span class="font-normal text-muted" data-testid="pass-amount">
									· {formatMinor(p.amountTotal, p.currency)}
								</span>
							{/if}
						</span>
						<span class="shrink-0 text-muted">{passState(p)}</span>
					</li>
				{/each}
			</ul>
		{/if}

		<h2 class="mt-8 text-sm font-bold">Weather emails</h2>
		<p class="mt-1 text-sm text-muted">
			In race week we email you when the forecast arrives and when it changes your plan (at most one
			a day per race).
		</p>
		<form method="POST" action="?/weatherEmails" use:enhance class="mt-3">
			<input type="hidden" name="on" value={data.weatherEmails ? '0' : '1'} />
			<button
				type="submit"
				aria-pressed={data.weatherEmails}
				class="flex h-12 w-full items-center justify-between rounded-2xl border border-line bg-card px-4 text-sm font-bold"
			>
				<span>Race-week weather emails</span>
				<span
					data-testid="weather-emails-state"
					class={data.weatherEmails ? 'text-ink' : 'text-muted'}
				>
					{data.weatherEmails ? 'On · turn off' : 'Off · turn on'}
				</span>
			</button>
		</form>

		<h2 class="mt-8 text-sm font-bold">Race review email</h2>
		<p class="mt-1 text-sm text-muted">
			The day after race day we ask how it went and link to your race review (once per race, only
			with a Race Pass and no review yet).
		</p>
		<form method="POST" action="?/reviewEmails" use:enhance class="mt-3">
			<input type="hidden" name="on" value={data.reviewEmails ? '0' : '1'} />
			<button
				type="submit"
				aria-pressed={data.reviewEmails}
				class="flex h-12 w-full items-center justify-between rounded-2xl border border-line bg-card px-4 text-sm font-bold"
			>
				<span>After-race review email</span>
				<span
					data-testid="review-emails-state"
					class={data.reviewEmails ? 'text-ink' : 'text-muted'}
				>
					{data.reviewEmails ? 'On · turn off' : 'Off · turn on'}
				</span>
			</button>
		</form>

		<h2 class="mt-8 text-sm font-bold">Your data</h2>
		<p class="mt-1 text-sm text-muted">
			Download everything we store about you: races, plans, courses and your profile.
		</p>
		<a
			href={resolve('/api/me/export')}
			download
			class="mt-3 flex h-12 w-full items-center justify-center rounded-2xl border border-line bg-card text-sm font-bold text-ink no-underline"
		>
			Download my data
		</a>

		<h2 class="mt-8 text-sm font-bold">Delete account</h2>
		<p class="mt-1 text-sm text-muted">
			Removes your account, races, courses and files for good. This cannot be undone.
		</p>
		{#if error}
			<p role="alert" class="mt-2 text-xs font-medium text-[#B42318]">{error}</p>
		{/if}
		{#if confirming}
			<div class="mt-3 grid grid-cols-2 gap-3">
				<button
					type="button"
					onclick={() => (confirming = false)}
					class="h-12 rounded-2xl border border-line bg-card text-sm font-bold"
				>
					Keep my account
				</button>
				<button
					type="button"
					onclick={deleteAccount}
					disabled={busy}
					class="h-12 rounded-2xl bg-[#B42318] text-sm font-bold text-white disabled:opacity-40"
				>
					Yes, delete everything
				</button>
			</div>
		{:else}
			<button
				type="button"
				onclick={() => (confirming = true)}
				class="mt-3 h-12 w-full rounded-2xl border border-[#B42318] bg-card text-sm font-bold text-[#B42318]"
			>
				Delete account
			</button>
		{/if}
	</main>
</AppShell>
