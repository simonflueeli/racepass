/**
 * The page's locale in the browser. Reactive: message calls in templates read it (through
 * `getLocale`), so they re-render when a client-side navigation lands on a page in another locale
 * (e.g. "/de" → "/login"). Set by the root layout from `page.data.locale`.
 */
import { BASE_LOCALE, type Locale } from './resolve.ts';

export const clientLocale = $state<{ current: Locale }>({ current: BASE_LOCALE });
