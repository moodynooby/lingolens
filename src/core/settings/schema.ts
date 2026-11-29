export const themePreferences = ['system', 'light', 'dark'] as const;
export type ThemePreference = (typeof themePreferences)[number];

/**
 * Translation engines are adapters behind a common interface. AI providers can
 * be added here later without changing the popup, options, or content scripts.
 */
export const engineIds = ['google', 'bing', 'yandex'] as const;
export type EngineId = (typeof engineIds)[number];

export interface Settings {
  theme: ThemePreference;
  sourceLanguage: string;
  targetLanguage: string;
  engine: EngineId;
  autoTranslate: boolean;
}

export const defaultSettings: Settings = {
  theme: 'system',
  sourceLanguage: 'auto',
  targetLanguage: 'en',
  engine: 'google',
  autoTranslate: false,
};

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === 'string' && (themePreferences as readonly string[]).includes(value);
}
