<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import { formatMinor } from '#lib/currency.ts';
	import { formatDate } from '#lib/format.ts';
	import { LOCALES, LOCALE_NAMES, m } from '#lib/i18n/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	function statusLabel(status: string): string {
		if (status === 'active') return m.account_pass_active();
		if (status === 'refunded') return m.account_pass_refunded();
		if (status === 'expired') return m.account_pass_expired();
		if (status === 'disputed') return m.account_pass_disputed();
		return status;
	}
	function passLabel(p: PageProps['data']['passes'][number]): string {
		if (p.kind === 'season_pass') return 'Season Pass';
		return p.raceName ? `Race Pass · ${p.raceName}` : m.account_pass_race_deleted();
	}
	function passState(p: PageProps['data']['passes'][number]): string {
		if (p.status === 'active' && p.validUntil !== null && p.validUntil < Date.now())
			return m.account_pass_expired();
		if (p.status === 'active' && p.validUntil !== null)
			return m.account_pass_until({
				status: statusLabel(p.status),
				date: formatDate(new Date(p.validUntil).toISOString().slice(0, 10))
			});
		return statusLabel(p.status);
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
			error = m.account_delete_error();
			busy = false;
		}
	}
</script>

<svelte:head><title>{m.account_title()} · Pacecard</title></svelte:head>

<AppShell>
	<AppHeader backHref={resolve('/races')} backLabel={m.back_to_races()} />
	<main class="px-6 pt-4 pb-8">
		<h1 class="num text-[44px] leading-[0.95] font-extrabold uppercase">{m.account_title()}</h1>

		<div class="mt-5 rounded-[20px] border border-line bg-card p-4">
			<div class="text-xs font-semibold text-muted">{m.account_signed_in_as()}</div>
			<div class="mt-1 text-base font-semibold break-all" data-testid="account-email">
				{data.email}
			</div>
		</div>

		<form method="POST" action="?/signOut" class="mt-4">
			<button
				type="submit"
				class="h-12 w-full rounded-2xl border border-ink bg-card text-sm font-bold"
			>
				{m.account_sign_out()}
			</button>
		</form>

		<h2 class="mt-8 text-sm font-bold">{m.account_language()}</h2>
		<form method="POST" action="?/locale" use:enhance class="mt-3 grid grid-cols-2 gap-3">
			{#each LOCALES as l (l)}
				<button
					type="submit"
					name="locale"
					value={l}
					lang={l}
					aria-pressed={data.locale === l}
					data-testid="account-locale-{l}"
					class="h-12 rounded-2xl border text-sm font-bold {data.locale === l
						? 'border-ink bg-ink text-white'
						: 'border-line bg-card'}"
				>
					{LOCALE_NAMES[l]}
				</button>
			{/each}
		</form>

		{#if data.passes.length}
			<h2 class="mt-8 text-sm font-bold">{m.account_passes()}</h2>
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

		<h2 class="mt-8 text-sm font-bold">{m.account_weather_h()}</h2>
		<p class="mt-1 text-sm text-muted">{m.account_weather_p()}</p>
		<form method="POST" action="?/weatherEmails" use:enhance class="mt-3">
			<input type="hidden" name="on" value={data.weatherEmails ? '0' : '1'} />
			<button
				type="submit"
				aria-pressed={data.weatherEmails}
				class="flex h-12 w-full items-center justify-between rounded-2xl border border-line bg-card px-4 text-sm font-bold"
			>
				<span>{m.account_weather_toggle()}</span>
				<span
					data-testid="weather-emails-state"
					class={data.weatherEmails ? 'text-ink' : 'text-muted'}
				>
					{data.weatherEmails ? m.account_on() : m.account_off()}
				</span>
			</button>
		</form>

		<h2 class="mt-8 text-sm font-bold">{m.account_review_h()}</h2>
		<p class="mt-1 text-sm text-muted">{m.account_review_p()}</p>
		<form method="POST" action="?/reviewEmails" use:enhance class="mt-3">
			<input type="hidden" name="on" value={data.reviewEmails ? '0' : '1'} />
			<button
				type="submit"
				aria-pressed={data.reviewEmails}
				class="flex h-12 w-full items-center justify-between rounded-2xl border border-line bg-card px-4 text-sm font-bold"
			>
				<span>{m.account_review_toggle()}</span>
				<span
					data-testid="review-emails-state"
					class={data.reviewEmails ? 'text-ink' : 'text-muted'}
				>
					{data.reviewEmails ? m.account_on() : m.account_off()}
				</span>
			</button>
		</form>

		<h2 class="mt-8 text-sm font-bold">{m.account_data_h()}</h2>
		<p class="mt-1 text-sm text-muted">{m.account_data_p()}</p>
		<a
			href={resolve('/api/me/export')}
			download
			class="mt-3 flex h-12 w-full items-center justify-center rounded-2xl border border-line bg-card text-sm font-bold text-ink no-underline"
		>
			{m.account_data_download()}
		</a>

		<h2 class="mt-8 text-sm font-bold">{m.account_delete()}</h2>
		<p class="mt-1 text-sm text-muted">{m.account_delete_p()}</p>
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
					{m.account_delete_keep()}
				</button>
				<button
					type="button"
					onclick={deleteAccount}
					disabled={busy}
					class="h-12 rounded-2xl bg-[#B42318] text-sm font-bold text-white disabled:opacity-40"
				>
					{m.account_delete_yes()}
				</button>
			</div>
		{:else}
			<button
				type="button"
				onclick={() => (confirming = true)}
				class="mt-3 h-12 w-full rounded-2xl border border-[#B42318] bg-card text-sm font-bold text-[#B42318]"
			>
				{m.account_delete()}
			</button>
		{/if}
	</main>
</AppShell>
