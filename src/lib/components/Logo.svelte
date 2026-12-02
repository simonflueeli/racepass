<script lang="ts">
	type Props = {
		/** dark = dark mark on light ground, light = for dark backgrounds */
		variant?: 'dark' | 'light';
		wordmark?: boolean;
		size?: number;
		class?: string;
	};

	let { variant = 'dark', wordmark = true, size = 26, class: className = '' }: Props = $props();
</script>

<span class="inline-flex items-center gap-2 {className}">
	<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
		<rect
			x="2"
			y="5"
			width="20"
			height="14"
			rx="3"
			fill={variant === 'dark' ? '#0E1116' : '#FFFFFF'}
		/>
		<path
			d="M6 15l3-6 3 4 2-2 4 4"
			stroke="#FF5A1F"
			stroke-width="2"
			fill="none"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	</svg>
	{#if wordmark}
		<span class="text-lg font-bold {variant === 'dark' ? 'text-ink' : 'text-white'}">Pacecard</span>
	{/if}
</span>
