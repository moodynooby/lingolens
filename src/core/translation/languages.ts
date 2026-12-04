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

function createDisplayNames(locale: string): Intl.DisplayNames | null {
  try {
    return new Intl.DisplayNames([locale], { type: 'language' });
  } catch {
    // Invalid locale tags must not break the picker.
    return null;
  }
}

/** Malformed codes make `of` throw, so every lookup falls back to the code. */
function displayLabel(display: Intl.DisplayNames | null, code: string): string {
  if (!display) return code;
  try {
    return display.of(code) ?? code;
  } catch {
    return code;
  }
}

/**
 * Localized display name for a language code. Malformed codes fall back to the
 * code itself; well-formed but unknown codes get ICU's own placeholder label.
 */
export function getLanguageLabel(code: string, locale: string = defaultLocale()): string {
  return displayLabel(createDisplayNames(locale), code);
}

export interface LanguageOption {
  value: LanguageCode;
  label: string;
}

export function languageOptions(locale?: string): LanguageOption[] {
  // One formatter for the whole list: building one per code is needlessly slow.
  const display = createDisplayNames(locale ?? defaultLocale());
  return languageCodes.map((code) => ({ value: code, label: displayLabel(display, code) }));
}
