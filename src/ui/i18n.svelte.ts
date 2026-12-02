import {
  t as coreT,
  getLocaleDirection,
  getResolvedLocale,
  getUiLanguage,
  onLocaleChange,
  resolveUiLanguage,
  setUiLanguage as setCoreUiLanguage,
  supportedUiLocales,
  type UiLanguage,
  type UiLocaleCode,
} from '@/core/i18n';

let localeVersion = $state(0);
let resolvedLocale = $state<UiLocaleCode>(getResolvedLocale());

onLocaleChange(() => {
  resolvedLocale = getResolvedLocale();
  localeVersion += 1;
});

export function initUiI18n(language: UiLanguage) {
  setCoreUiLanguage(language);
  resolvedLocale = getResolvedLocale();
}

export function setUiLanguage(language: UiLanguage) {
  initUiI18n(language);
}

export type { UiLanguage, UiLocaleCode };
export { getLocaleDirection, getUiLanguage, resolveUiLanguage, supportedUiLocales };

export function t(key: string, subs?: string | string[] | Record<string, string | number>): string {
  // Read reactive state so Svelte tracks locale changes.
  void localeVersion;
  void resolvedLocale;
  return coreT(key, subs);
}

export const i18n = {
  t,
};

export function applyDocumentLanguage(language: UiLanguage): UiLocaleCode {
  const resolved = resolveUiLanguage(language);
  setUiLanguage(language);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = resolved.replace('_', '-');
    document.documentElement.dir = getLocaleDirection(resolved);
  }
  return resolved;
}
