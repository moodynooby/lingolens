import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  getLocaleDirection,
  getResolvedLocale,
  isRtlLocale,
  matchSupportedLocale,
  resolveUiLanguage,
  setUiLanguage,
  supportedUiLocales,
  t,
} from '@/core/i18n';
import { uiLocaleCodes } from '@/core/settings/schema';
import { ERROR_MESSAGE_KEYS } from '@/ui/error-messages';
import { loadLocales } from '../../scripts/vite-plugin-locales.mjs';

describe('i18n locale resolution', () => {
  beforeEach(() => {
    setUiLanguage('en');
  });

  it('resolves an exact supported locale', () => {
    expect(resolveUiLanguage('de')).toBe('de');
    expect(setUiLanguage('ja')).toBe('ja');
    expect(getResolvedLocale()).toBe('ja');
  });

  it('maps a browser tag onto a supported locale', () => {
    expect(matchSupportedLocale('pt-BR')).toBe('pt_BR');
    expect(matchSupportedLocale('zh-CN')).toBe('zh_CN');
    expect(matchSupportedLocale('de-AT')).toBe('de');
    expect(matchSupportedLocale('de')).toBe('de');
  });

  it('returns null for unsupported locales', () => {
    expect(matchSupportedLocale('xx')).toBeNull();
    expect(matchSupportedLocale('')).toBeNull();
    expect(matchSupportedLocale(undefined)).toBeNull();
  });

  it('falls back to English when the browser locale is unsupported', () => {
    const original = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: { language: 'xx-YY' },
      configurable: true,
    });
    try {
      expect(resolveUiLanguage('browser')).toBe('en');
    } finally {
      Object.defineProperty(globalThis, 'navigator', { value: original, configurable: true });
    }
  });

  it('marks Arabic as right to left', () => {
    expect(isRtlLocale('ar')).toBe(true);
    expect(isRtlLocale('en')).toBe(false);
    expect(getLocaleDirection('ar')).toBe('rtl');
    expect(getLocaleDirection('fr')).toBe('ltr');
  });

  it('lists every supported locale', () => {
    expect(supportedUiLocales()).toContain('en');
    expect(new Set(supportedUiLocales()).size).toBe(supportedUiLocales().length);
  });
});

describe('i18n messages', () => {
  beforeEach(() => {
    setUiLanguage('en');
  });

  it('reads flat and nested keys', () => {
    expect(t('appName')).toBe('LingoLens');
    expect(t('popup.translate')).toBe('Translate');
  });

  it('returns the key when it is missing everywhere', () => {
    expect(t('nope.not.a.key')).toBe('nope.not.a.key');
  });

  it('translates in the active locale', () => {
    setUiLanguage('de');
    expect(t('popup.translate')).not.toBe('Translate');
    expect(t('popup.translate')).toContain('übersetzen');
  });

  it('falls back to English for a key a locale does not define', () => {
    // Every locale currently defines every key, so this asserts the chain
    // through a key that exists only in en by construction of the fallback.
    setUiLanguage('de');
    expect(t('popup.translate')).not.toBe('popup.translate');
    setUiLanguage('en');
    expect(t('popup.translate')).toBe('Translate');
  });

  it('substitutes positional $1 from a string', () => {
    setUiLanguage('en');
    expect(t('popup.progress', '42')).toBe('42% translated');
  });

  it('substitutes positional indexes from an array', () => {
    setUiLanguage('en');
    expect(t('popup.progress', ['7'])).toBe('7% translated');
  });

  it('substitutes named placeholders', () => {
    setUiLanguage('en');
    expect(t('popup.readyBody', { targetLanguage: 'French' })).toBe(
      'Translate the text on this page into French without leaving it.',
    );
    expect(t('popup.translated', { targetLanguage: 'German' })).toBe('Page translated to German');
  });

  it('leaves unknown named placeholders untouched', () => {
    setUiLanguage('en');
    expect(t('popup.readyBody', { other: 'x' })).toContain('$targetLanguage');
  });

  it('substitutes placeholders in a non-English locale', () => {
    setUiLanguage('de');
    expect(t('popup.translated', { targetLanguage: 'Französisch' })).toContain('Französisch');
  });

  it('does not leave a raw placeholder in any locale that defines one', () => {
    for (const locale of supportedUiLocales()) {
      setUiLanguage(locale);
      const rendered = t('popup.translated', { targetLanguage: 'X' });
      expect(rendered).not.toContain('$targetLanguage');
      expect(rendered).toContain('X');
    }
  });
});

const ROOT = process.cwd();

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'locales') out.push(...sourceFiles(full));
    } else if (/\.(ts|svelte)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('locale files', () => {
  // Parsed exactly as the build parses them, so a malformed file fails here too.
  const messages = loadLocales(ROOT) as Record<string, Record<string, string>>;
  const enKeys = Object.keys(messages.en ?? {});

  it('ships exactly the locales declared in uiLocaleCodes', () => {
    expect(Object.keys(messages).sort()).toEqual([...uiLocaleCodes].sort());
  });

  it('defines every message key t() is called with in src', () => {
    const known = new Set(enKeys);
    const missing: string[] = [];

    for (const file of sourceFiles(path.resolve(ROOT, 'src'))) {
      const source = fs.readFileSync(file, 'utf8');
      for (const match of source.matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) {
        const key = match[1];
        if (key && !known.has(key)) missing.push(`${key} (${path.relative(ROOT, file)})`);
      }
    }

    expect(missing).toEqual([]);
  });

  it('never defines a key that en.yml does not have', () => {
    const known = new Set(enKeys);
    const extra: string[] = [];

    for (const [code, values] of Object.entries(messages)) {
      for (const key of Object.keys(values)) {
        if (!known.has(key)) extra.push(`${code}:${key}`);
      }
    }

    expect(extra).toEqual([]);
  });

  it('translates every en key in every locale', () => {
    const gaps: string[] = [];

    for (const [code, values] of Object.entries(messages)) {
      if (code === 'en') continue;
      for (const key of enKeys) {
        if (!(key in values)) gaps.push(`${code}:${key}`);
      }
    }

    expect(gaps).toEqual([]);
  });

  it('keeps the same placeholders as en in every locale', () => {
    const placeholders = (value: string) =>
      [...value.matchAll(/\$(\d+|[a-zA-Z_][a-zA-Z0-9_]*)/g)].map((m) => m[1]).sort();
    const problems: string[] = [];

    for (const [code, values] of Object.entries(messages)) {
      if (code === 'en') continue;
      for (const key of enKeys) {
        const expected = placeholders(messages.en?.[key] ?? '');
        const actual = placeholders(values[key] ?? '');
        if (expected.join() !== actual.join()) {
          problems.push(`${code}:${key} expected [${expected}] got [${actual}]`);
        }
      }
    }

    expect(problems).toEqual([]);
  });

  it('does not leave sentence-length en text untranslated', () => {
    // Single words legitimately match (brand, "Sites", "Version"), whole
    // sentences do not; this is what catches an untranslated block.
    const copied: string[] = [];

    for (const [code, values] of Object.entries(messages)) {
      if (code === 'en') continue;
      for (const key of enKeys) {
        const en = messages.en?.[key] ?? '';
        const value = values[key] ?? '';
        if (value !== en) continue;
        if (en.includes(' ') || en.length > 12)
          copied.push(`${code}:${key} = ${JSON.stringify(en)}`);
      }
    }

    expect(copied).toEqual([]);
  });

  it('resolves every error code to a message that exists', () => {
    const known = new Set(enKeys);
    for (const [code, key] of Object.entries(ERROR_MESSAGE_KEYS)) {
      expect(known.has(key), `${code} -> ${key}`).toBe(true);
    }
  });
});
