import { describe, expect, it } from 'vitest';
import { defaultSettings } from '@/core/settings/schema';
import { canSwapLanguages, swapLanguages } from '@/core/translation/language-pair';

describe('swapLanguages', () => {
  it('swaps a concrete source with the target', () => {
    expect(swapLanguages({ sourceLanguage: 'de', targetLanguage: 'en' })).toEqual({
      sourceLanguage: 'en',
      targetLanguage: 'de',
    });
  });

  it('refuses to swap when the source is auto-detect', () => {
    expect(canSwapLanguages('auto')).toBe(false);
    expect(swapLanguages({ sourceLanguage: 'auto', targetLanguage: 'en' })).toEqual({
      sourceLanguage: 'auto',
      targetLanguage: 'en',
    });
  });

  it('keeps defaults unchanged because source is auto-detect', () => {
    const next = swapLanguages(defaultSettings);
    expect(next).toEqual({
      sourceLanguage: defaultSettings.sourceLanguage,
      targetLanguage: defaultSettings.targetLanguage,
    });
  });
});
