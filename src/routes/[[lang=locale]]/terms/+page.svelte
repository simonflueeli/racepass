<script lang="ts">
	import LegalPage from '#lib/components/LegalPage.svelte';
	import TermsEn from '#lib/components/legal/TermsEn.svelte';
	import TermsDe from '#lib/components/legal/TermsDe.svelte';
	import { currentLocale, m } from '#lib/i18n/index.ts';
</script>

<LegalPage title={m.terms_title()} updated="[OWNER: date]">
	{#if currentLocale() === 'de'}<TermsDe />{:else}<TermsEn />{/if}
</LegalPage>
