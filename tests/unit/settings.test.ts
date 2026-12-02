import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  defaultSettings,
  engineIds,
  isEngineId,
  isSiteRule,
  isSiteRuleMode,
  isThemePreference,
  normalizeSettings,
} from '@/core/settings/schema';
import { settings, updateSettings } from '@/core/settings/store';

describe('settings schema', () => {
  it('defaults to the system theme and the google engine', () => {
    expect(defaultSettings.theme).toBe('system');
    expect(defaultSettings.engine).toBe('google');
    expect(defaultSettings.selectionTranslation).toBe(true);
    expect(defaultSettings.siteRules).toEqual([]);
  });

  it('ships the keyless google, bing, and yandex engines', () => {
    expect(engineIds).toEqual(['google', 'bing', 'yandex']);
    expect(isEngineId('bing')).toBe(true);
    expect(isEngineId('yandex')).toBe(true);
    expect(isEngineId('azure')).toBe(false);
    expect(isEngineId(undefined)).toBe(false);
  });

  it('validates theme preferences', () => {
    expect(isThemePreference('dark')).toBe(true);
    expect(isThemePreference('sepia')).toBe(false);
    expect(isThemePreference(undefined)).toBe(false);
  });

  it('validates site rules', () => {
    expect(isSiteRule({ id: 'a', pattern: 'https://example.com/*', mode: 'always' })).toBe(true);
    expect(isSiteRule({ id: 'a', pattern: '   ', mode: 'always' })).toBe(false);
    expect(isSiteRule({ id: 'a', pattern: 'https://example.com/*', mode: 'sometimes' })).toBe(
      false,
    );
    expect(isSiteRule({ id: 'a', pattern: 'https://example.com/*' })).toBe(false);
    expect(isSiteRule(null)).toBe(false);
    expect(isSiteRuleMode('never')).toBe(true);
  });

  describe('normalizeSettings', () => {
    it('keeps valid values and trims site rules', () => {
      expect(
        normalizeSettings({
          theme: 'dark',
          sourceLanguage: ' DE ',
          targetLanguage: 'fr',
          engine: 'yandex',
          autoTranslate: true,
          selectionTranslation: false,
          siteRules: [{ id: ' rule-1 ', pattern: ' https://example.com/* ', mode: 'never' }],
        }),
      ).toEqual({
        theme: 'dark',
        uiLanguage: 'browser',
        sourceLanguage: 'de',
        targetLanguage: 'fr',
        engine: 'yandex',
        autoTranslate: true,
        selectionTranslation: false,
        siteRules: [{ id: 'rule-1', pattern: 'https://example.com/*', mode: 'never' }],
      });
    });

    it('keeps bing and falls back to google only for unknown engines', () => {
      expect(normalizeSettings({ engine: 'bing' }).engine).toBe('bing');
      expect(normalizeSettings({ engine: 'deepl' }).engine).toBe('google');
    });

    it('falls back when field types are invalid', () => {
      expect(
        normalizeSettings({ theme: 'sepia', autoTranslate: 'yes', selectionTranslation: 1 }),
      ).toEqual({
        ...defaultSettings,
        siteRules: [],
      });
    });

    it('drops invalid site rules instead of throwing', () => {
      const normalized = normalizeSettings({
        siteRules: [
          { id: 'keep', pattern: 'https://example.com/*', mode: 'always' },
          { id: '', pattern: 'https://example.org/*', mode: 'always' },
          { id: 'no-mode', pattern: 'https://example.net/*' },
          'not-a-rule',
        ],
      });

      expect(normalized.siteRules).toEqual([
        { id: 'keep', pattern: 'https://example.com/*', mode: 'always' },
      ]);
    });

    it('never throws on garbage input', () => {
      expect(() => normalizeSettings(undefined)).not.toThrow();
      expect(normalizeSettings(null)).toEqual({ ...defaultSettings, siteRules: [] });
      expect(normalizeSettings('nope')).toEqual({ ...defaultSettings, siteRules: [] });
      expect(normalizeSettings(42).selectionTranslation).toBe(defaultSettings.selectionTranslation);
    });

    it('rejects invalid language codes and keeps auto for the source', () => {
      const normalized = normalizeSettings({
        sourceLanguage: 'not a code',
        targetLanguage: 'auto',
      });
      expect(normalized.sourceLanguage).toBe('auto');
      expect(normalized.targetLanguage).toBe('en');
      expect(normalizeSettings({ sourceLanguage: 'auto', targetLanguage: 'pt-BR' })).toMatchObject({
        sourceLanguage: 'auto',
        targetLanguage: 'pt-br',
      });
    });
  });
});

describe('settings store', () => {
  beforeEach(async () => {
    // Also drops the settings$ version metadata, so the migration test can
    // seed a genuine v1 value instead of one already stamped as v2.
    await fakeBrowser.storage.local.clear();
    await fakeBrowser.storage.sync.clear();
  });

  it('migrates a stored v1 value to v2', async () => {
    await fakeBrowser.storage.local.set({
      settings: {
        theme: 'dark',
        sourceLanguage: 'de',
        targetLanguage: 'fr',
        engine: 'bing',
        autoTranslate: true,
      },
    });

    vi.resetModules();
    const migrated = await import('@/core/settings/store');
    const value = await migrated.settings.getValue();

    expect(value.theme).toBe('dark');
    expect(value.engine).toBe('bing');
    expect(value.autoTranslate).toBe(true);
    expect(value.selectionTranslation).toBe(true);
    expect(value.siteRules).toEqual([]);
  });

  it('serializes concurrent updates instead of clobbering them', async () => {
    const [first, second] = await Promise.all([
      updateSettings({ targetLanguage: 'de' }),
      updateSettings({ engine: 'yandex' }),
    ]);

    const stored = await settings.getValue();
    expect(stored.targetLanguage).toBe('de');
    expect(stored.engine).toBe('yandex');
    expect(stored.theme).toBe(defaultSettings.theme);

    // The second update ran after the first one committed.
    expect(first.engine).toBe('google');
    expect(second.targetLanguage).toBe('de');
  });

  it('normalizes invalid patches', async () => {
    const updated = await updateSettings({ engine: 'deepl' as never });
    expect(updated.engine).toBe('google');
  });
});
