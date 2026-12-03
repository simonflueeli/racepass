<script lang="ts">
	import LegalPage from '#lib/components/LegalPage.svelte';
	import PrivacyEn from '#lib/components/legal/PrivacyEn.svelte';
	import PrivacyDe from '#lib/components/legal/PrivacyDe.svelte';
	import { currentLocale, m } from '#lib/i18n/index.ts';
</script>

<LegalPage title={m.privacy_title()} updated="[OWNER: date]">
	{#if currentLocale() === 'de'}<PrivacyDe />{:else}<PrivacyEn />{/if}
</LegalPage>
