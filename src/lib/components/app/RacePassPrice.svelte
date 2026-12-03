<script lang="ts">
	import { onMount } from 'svelte';
	import { formatPrice } from '#lib/currency.ts';
	import { currencyState } from '#lib/currency-state.svelte.ts';

	onMount(() => void currencyState.init());
</script>

{formatPrice(currencyState.value, 'race_pass')}
