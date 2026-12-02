<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		label,
		onFile,
		big = false,
		children
	}: {
		/** Accessible name of the hidden file input. */
		label: string;
		onFile: (file: File) => void;
		big?: boolean;
		children: Snippet;
	} = $props();

	let input: HTMLInputElement | undefined = $state();
	let over = $state(false);

	function pick() {
		const f = input?.files?.[0];
		if (f) onFile(f);
		if (input) input.value = '';
	}
</script>

<div
	role="presentation"
	ondragover={(e) => {
		e.preventDefault();
		over = true;
	}}
	ondragleave={() => (over = false)}
	ondrop={(e) => {
		e.preventDefault();
		over = false;
		const f = e.dataTransfer?.files?.[0];
		if (f) onFile(f);
	}}
>
	<input
		bind:this={input}
		type="file"
		accept=".gpx,.xml,application/gpx+xml,text/xml,application/xml"
		aria-label={label}
		hidden
		onchange={pick}
	/>
	<button
		type="button"
		onclick={() => input?.click()}
		class="flex w-full items-center gap-3 rounded-[14px] border-[1.5px] border-dashed px-3.5 py-3 text-left text-sm font-semibold text-ink {big
			? 'min-h-24 justify-center'
			: 'min-h-12'} {over ? 'border-accent bg-[#FFF1EA]' : 'border-[#B9B9B0] bg-transparent'}"
	>
		<svg
			width="20"
			height="20"
			viewBox="0 0 24 24"
			aria-hidden="true"
			fill="none"
			stroke="#0E1116"
			stroke-width="2"
			stroke-linecap="round"
		>
			<path d="M12 5v14M5 12h14" />
		</svg>
		<span>{@render children()}</span>
	</button>
</div>
