import { describe, expect, it } from 'vitest';
import {
  getLanguageLabel,
  isLanguageCode,
  languageCodes,
  languageOptions,
} from '@/core/translation/languages';

describe('languages', () => {
  it('returns a localized label for a known code', () => {
    expect(getLanguageLabel('de', 'en')).toBe('German');
    expect(getLanguageLabel('de', 'de')).toBe('Deutsch');
  });

  it('falls back to the code when the code is malformed', () => {
    expect(getLanguageLabel('not_a_code', 'en')).toBe('not_a_code');
    expect(getLanguageLabel('', 'en')).toBe('');
  });

  it('does not throw for an invalid locale', () => {
    expect(() => getLanguageLabel('fr', 'not a locale!!')).not.toThrow();
    expect(getLanguageLabel('fr', 'not a locale!!')).toBe('fr');
  });

  it('builds one option per curated code, without auto', () => {
    const options = languageOptions('en');
    expect(options).toHaveLength(languageCodes.length);
    expect(options.map((option) => option.value)).not.toContain('auto');
    expect(options.every((option) => option.label.length > 0)).toBe(true);
  });

  it('validates language codes', () => {
    expect(isLanguageCode('ja')).toBe(true);
    expect(isLanguageCode('auto')).toBe(false);
    expect(isLanguageCode('pt-BR')).toBe(false);
    expect(isLanguageCode(undefined)).toBe(false);
  });
});
