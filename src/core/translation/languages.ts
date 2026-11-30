/**
 * Curated language list for the target and source pickers.
 *
 * Labels come from `Intl.DisplayNames`, so no language names are hard-coded
 * here. The `auto` source option is a UI concern and is not part of this list.
 */
export const languageCodes = [
  'en',
  'es',
  'fr',
  'de',
  'it',
  'pt',
  'nl',
  'pl',
  'ru',
  'uk',
  'tr',
  'ar',
  'he',
  'hi',
  'bn',
  'ur',
  'fa',
  'zh',
  'ja',
  'ko',
  'vi',
  'th',
  'id',
  'ms',
  'sv',
  'da',
  'fi',
  'no',
  'cs',
  'el',
  'hu',
  'ro',
  'sk',
  'bg',
  'hr',
  'sr',
  'lt',
  'lv',
  'et',
  'sl',
] as const;

export type LanguageCode = (typeof languageCodes)[number];

export function isLanguageCode(value: unknown): value is LanguageCode {
  return typeof value === 'string' && (languageCodes as readonly string[]).includes(value);
}

function defaultLocale(): string {
  // `navigator` exists in UI contexts only. The background passes an explicit
  // locale or never asks for labels.
  return globalThis.navigator?.language ?? 'en';
}

/**
 * Localized display name for a language code. Malformed codes fall back to the
 * code itself; well-formed but unknown codes get ICU's own placeholder label.
 */
export function getLanguageLabel(code: string, locale: string = defaultLocale()): string {
  try {
    const display = new Intl.DisplayNames([locale], { type: 'language' });
    return display.of(code) ?? code;
  } catch {
    // Invalid locale tags or unknown codes must not break the picker.
    return code;
  }
}

export interface LanguageOption {
  value: LanguageCode;
  label: string;
}

export function languageOptions(locale?: string): LanguageOption[] {
  return languageCodes.map((code) => ({ value: code, label: getLanguageLabel(code, locale) }));
}
