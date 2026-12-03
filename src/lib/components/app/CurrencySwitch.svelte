<script lang="ts">
	import { m } from '#lib/i18n/index.ts';
	import { CURRENCIES, type Currency } from '#lib/currency.ts';

	let { value, onchange }: { value: Currency; onchange: (c: Currency) => void } = $props();
</script>

<div
	role="group"
	aria-label={m.currency_label()}
	data-testid="currency-switch"
	class="inline-flex rounded-full border border-[#C9C9C1] p-0.5 text-xs font-bold"
>
	{#each CURRENCIES as c (c)}
		<button
			type="button"
			aria-pressed={value === c}
			onclick={() => onchange(c)}
			class="min-h-8 rounded-full px-3 uppercase {value === c ? 'bg-ink text-white' : 'text-ink'}"
		>
			{c}
		</button>
	{/each}
</div>
