<script lang="ts">
	let {
		id,
		label,
		unit,
		dot,
		value = $bindable(''),
		placeholder = '',
		inputmode = 'decimal',
		error = '',
		indent = false,
		first = false,
		onblur
	}: {
		id: string;
		label: string;
		unit: string;
		/** Colour of the leading square; omit for an indented row. */
		dot?: string;
		value: string;
		placeholder?: string;
		inputmode?: 'decimal' | 'numeric' | 'text';
		error?: string;
		indent?: boolean;
		first?: boolean;
		onblur?: () => void;
	} = $props();
</script>

<div class={first ? '' : 'border-t border-line-soft'}>
	<div class="flex min-h-[54px] items-center gap-3 pr-4 {indent ? 'pl-9' : 'pl-4'}">
		{#if dot}<span class="h-2 w-2 shrink-0 rounded-[2px]" style:background={dot}></span>{/if}
		<label for={id} class="grow text-sm font-semibold">{label}</label>
		<input
			{id}
			bind:value
			{placeholder}
			{inputmode}
			{onblur}
			autocomplete="off"
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={error ? `${id}-err` : undefined}
			class="h-11 w-[84px] border-0 bg-transparent p-0 text-right num text-[22px] font-extrabold text-ink placeholder:text-[#B9B9B0]"
		/>
		<span class="w-11 shrink-0 text-xs text-muted">{unit}</span>
	</div>
	{#if error}
		<p id="{id}-err" class="px-4 pb-2.5 text-xs font-medium text-[#B42318] {indent ? 'pl-9' : ''}">
			{error}
		</p>
	{/if}
</div>
