import {
  t as coreT,
  getLocaleDirection,
  getResolvedLocale,
  onLocaleChange,
  setUiLanguage as setCoreUiLanguage,
  supportedUiLocales,
  type UiLanguage,
  type UiLocaleCode,
} from '@/core/i18n';

/** Bumped by the core store so `t()` re-runs inside Svelte templates. */
let localeVersion = $state(0);

onLocaleChange(() => {
  localeVersion += 1;
});

export type { UiLanguage, UiLocaleCode };
export { getLocaleDirection, getResolvedLocale, supportedUiLocales };

export function t(key: string, subs?: string | string[] | Record<string, string | number>): string {
  void localeVersion;
  return coreT(key, subs);
}

export function applyDocumentLanguage(language: UiLanguage): UiLocaleCode {
  const resolved = setCoreUiLanguage(language);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = resolved.replace('_', '-');
    document.documentElement.dir = getLocaleDirection(resolved);
  }
  return resolved;
}
