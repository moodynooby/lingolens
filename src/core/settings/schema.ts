export const themePreferences = ['system', 'light', 'dark'] as const;
export type ThemePreference = (typeof themePreferences)[number];

/**
 * Translation engines shipped in Phase 1.
 *
 * All three are keyless: Google and Yandex through `anylang`, Bing through its
 * public translator web endpoint (`engines/bing.ts`). Bing is unofficial and
 * can break without notice, so the UI labels it accordingly.
 */
export const engineIds = ['google', 'bing', 'yandex'] as const;
export type EngineId = (typeof engineIds)[number];

export const siteRuleModes = ['always', 'never'] as const;
export type SiteRuleMode = (typeof siteRuleModes)[number];

/**
 * UI locales shipped with the extension. `browser` resolves to the browser's
 * UI language (or nearest supported locale) at runtime.
 */
export const uiLocaleCodes = [
  'en',
  'es',
  'fr',
  'de',
  'pt_BR',
  'ru',
  'zh_CN',
  'ja',
  'ko',
  'ar',
] as const;
export type UiLocaleCode = (typeof uiLocaleCodes)[number];
export type UiLanguage = 'browser' | UiLocaleCode;

export interface SiteRule {
  /** Stable id for list rendering and removal. */
  id: string;
  /** A WebExtension match pattern, normalized before saving. */
  pattern: string;
  mode: SiteRuleMode;
}

export interface Settings {
  theme: ThemePreference;
  /** In-app UI language. `browser` follows the browser locale. */
  uiLanguage: UiLanguage;
  /** ISO 639-1 code or `auto`. */
  sourceLanguage: string;
  /** ISO 639-1 code. */
  targetLanguage: string;
  engine: EngineId;
  /** Global switch; site rules decide where it applies. */
  autoTranslate: boolean;
  /** Show the selection popover after text selection. */
  selectionTranslation: boolean;
  /** Ordered rules. `never` wins over `always`. */
  siteRules: SiteRule[];
}

export const defaultSettings: Settings = {
  theme: 'system',
  uiLanguage: 'browser',
  sourceLanguage: 'auto',
  targetLanguage: 'en',
  engine: 'google',
  autoTranslate: false,
  selectionTranslation: true,
  siteRules: [],
};

/** ISO 639-1, with an optional region/script subtag such as `pt-BR`. */
const languageCodePattern = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i;

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === 'string' && (themePreferences as readonly string[]).includes(value);
}

export function isEngineId(value: unknown): value is EngineId {
  return typeof value === 'string' && (engineIds as readonly string[]).includes(value);
}

export function isSiteRuleMode(value: unknown): value is SiteRuleMode {
  return typeof value === 'string' && (siteRuleModes as readonly string[]).includes(value);
}

export function isUiLocaleCode(value: unknown): value is UiLocaleCode {
  return typeof value === 'string' && (uiLocaleCodes as readonly string[]).includes(value);
}

export function isUiLanguage(value: unknown): value is UiLanguage {
  return value === 'browser' || isUiLocaleCode(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isLanguageCode(value: unknown): value is string {
  return isNonEmptyString(value) && languageCodePattern.test(value.trim());
}

export function isSiteRule(value: unknown): value is SiteRule {
  if (typeof value !== 'object' || value === null) return false;
  const rule = value as Record<string, unknown>;
  return isNonEmptyString(rule.id) && isNonEmptyString(rule.pattern) && isSiteRuleMode(rule.mode);
}

function normalizeSiteRules(value: unknown[]): SiteRule[] {
  const rules: SiteRule[] = [];
  for (const entry of value) {
    if (!isSiteRule(entry)) continue;
    rules.push({ id: entry.id.trim(), pattern: entry.pattern.trim(), mode: entry.mode });
  }
  return rules;
}

function normalizeLanguage(value: unknown, fallback: string, allowAuto: boolean): string {
  if (value === 'auto') return allowAuto ? 'auto' : fallback;
  if (!isLanguageCode(value)) return fallback;

  const code = value.trim().toLowerCase();
  if (code === 'auto') return allowAuto ? 'auto' : fallback;
  return code;
}

/**
 * Coerce untrusted persisted data into a valid `Settings` object.
 *
 * Never throws: hand-edited or corrupt storage must not brick the extension,
 * and unknown or retired engine ids fall back cleanly.
 */
export function normalizeSettings(value: unknown): Settings {
  if (typeof value !== 'object' || value === null) {
    return { ...defaultSettings, siteRules: [] };
  }

  const raw = value as Record<string, unknown>;

  return {
    theme: isThemePreference(raw.theme) ? raw.theme : defaultSettings.theme,
    uiLanguage: isUiLanguage(raw.uiLanguage) ? raw.uiLanguage : defaultSettings.uiLanguage,
    sourceLanguage: normalizeLanguage(raw.sourceLanguage, defaultSettings.sourceLanguage, true),
    targetLanguage: normalizeLanguage(raw.targetLanguage, defaultSettings.targetLanguage, false),
    engine: isEngineId(raw.engine) ? raw.engine : defaultSettings.engine,
    autoTranslate:
      typeof raw.autoTranslate === 'boolean' ? raw.autoTranslate : defaultSettings.autoTranslate,
    selectionTranslation:
      typeof raw.selectionTranslation === 'boolean'
        ? raw.selectionTranslation
        : defaultSettings.selectionTranslation,
    siteRules: Array.isArray(raw.siteRules) ? normalizeSiteRules(raw.siteRules) : [],
  };
}
