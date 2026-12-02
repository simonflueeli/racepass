<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import AppShell from '#lib/components/app/AppShell.svelte';
	import AppHeader from '#lib/components/app/AppHeader.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state(false);
	const savedEmail = $derived(form && 'email' in form ? String(form.email ?? '') : '');
	const nextIsSave = $derived(data.next.includes('save=1'));
</script>

<svelte:head><title>Sign in · Pacecard</title></svelte:head>

<AppShell>
	<AppHeader />
	<main class="flex grow flex-col px-6 pt-6 pb-8">
		<h1 class="num text-[44px] leading-[0.95] font-extrabold uppercase">Sign in</h1>
		<p class="mt-3 text-[15px] text-muted">
			{nextIsSave
				? 'Sign in to save your race. No password: we email you a link.'
				: 'No password. We email you a link that signs you in.'}
		</p>

		{#if data.linkError}
			<p
				role="alert"
				class="mt-4 rounded-xl bg-[#FDE8E6] px-3 py-2 text-sm font-medium text-[#B42318]"
			>
				That link has expired or was already used. Request a new one below.
			</p>
		{/if}

		<form
			method="POST"
			action="?/email"
			class="mt-6"
			use:enhance={() => {
				busy = true;
				return async ({ update }) => {
					await update({ reset: false });
					busy = false;
				};
			}}
		>
			<input type="hidden" name="next" value={data.next} />
			<label for="email" class="text-sm font-semibold">Email</label>
			<input
				id="email"
				name="email"
				type="email"
				required
				autocomplete="email"
				inputmode="email"
				value={savedEmail}
				placeholder="you@example.com"
				aria-invalid={form?.error ? 'true' : undefined}
				aria-describedby={form?.error ? 'email-err' : undefined}
				class="mt-1.5 h-12 w-full rounded-xl border border-line bg-card px-4 text-base text-ink placeholder:text-[#B9B9B0]"
			/>
			{#if form?.error}
				<p id="email-err" role="alert" class="mt-2 text-xs font-medium text-[#B42318]">
					{form.error}
				</p>
			{/if}
			<button
				type="submit"
				disabled={busy}
				class="mt-4 flex h-14 w-full items-center justify-center rounded-2xl bg-accent text-base font-bold text-ink disabled:opacity-40"
			>
				Email me a sign-in link
			</button>
		</form>

		{#if data.googleEnabled}
			<div class="my-5 flex items-center gap-3 text-xs text-muted">
				<span class="h-px grow bg-line"></span>or<span class="h-px grow bg-line"></span>
			</div>
			<form method="POST" action="?/google">
				<input type="hidden" name="next" value={data.next} />
				<button
					type="submit"
					class="flex h-14 w-full items-center justify-center rounded-2xl border border-ink bg-card text-base font-bold text-ink"
				>
					Continue with Google
				</button>
			</form>
		{/if}

		<p class="mt-auto pt-8 text-xs text-muted">
			By signing in you agree to the <a class="underline" href={resolve('/terms')}>terms</a> and
			<a class="underline" href={resolve('/privacy')}>privacy policy</a>.
		</p>
	</main>
</AppShell>
