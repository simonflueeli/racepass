<script lang="ts" generics="T extends string">
	/** Two-or-more option toggle. `big` is the grey tray from the goal toggle, `small` the inline one. */
	let {
		options,
		value = $bindable(),
		label,
		variant = 'small'
	}: {
		options: { value: T; label: string }[];
		value: T;
		label: string;
		variant?: 'big' | 'small';
	} = $props();
</script>

{#if variant === 'big'}
	<div
		role="group"
		aria-label={label}
		class="grid gap-1 rounded-[14px] bg-[#E6E6E0] p-1"
		style:grid-template-columns="repeat({options.length}, minmax(0, 1fr))"
	>
		{#each options as o (o.value)}
			<button
				type="button"
				aria-pressed={value === o.value}
				onclick={() => (value = o.value)}
				class="min-h-11 rounded-[11px] text-sm font-semibold {value === o.value
					? 'bg-ink text-white'
					: 'bg-transparent text-[#3F4450]'}"
			>
				{o.label}
			</button>
		{/each}
	</div>
{:else}
	<div role="group" aria-label={label} class="flex gap-1">
		{#each options as o (o.value)}
			<button
				type="button"
				aria-pressed={value === o.value}
				onclick={() => (value = o.value)}
				class="min-h-11 rounded-[9px] px-3 text-xs font-semibold {value === o.value
					? 'bg-ink text-white'
					: 'border border-[#DCDCD5] bg-white text-ink'}"
			>
				{o.label}
			</button>
		{/each}
	</div>
{/if}
