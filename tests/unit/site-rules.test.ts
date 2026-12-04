import { describe, expect, it } from 'vitest';
import { defaultSettings, type Settings, type SiteRule } from '@/core/settings/schema';
import { shouldAutoTranslate } from '@/features/site-rules/decide';
import {
  normalizeSitePattern,
  SitePatternError,
  validateSitePattern,
} from '@/features/site-rules/normalize';
import { removeSiteRule, upsertSiteRule } from '@/features/site-rules/rules';

function reasonOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    return error instanceof SitePatternError ? error.reason : 'other';
  }
  return undefined;
}

function settingsWith(rules: SiteRule[], autoTranslate = true): Settings {
  return { ...defaultSettings, autoTranslate, siteRules: rules };
}

const always = (pattern: string, id = pattern): SiteRule => ({ id, pattern, mode: 'always' });
const never = (pattern: string, id = pattern): SiteRule => ({ id, pattern, mode: 'never' });

describe('normalizeSitePattern', () => {
  it.each([
    ['example.com', '*://*.example.com/*'],
    ['https://example.com/path?q=1', '*://*.example.com/*'],
    ['*.example.com', '*://*.example.com/*'],
    ['*://*.example.com/*', '*://*.example.com/*'],
    ['  Example.COM  ', '*://*.example.com/*'],
    ['.example.com.', '*://*.example.com/*'],
    ['sub.example.co.uk', '*://*.sub.example.co.uk/*'],
    ['münchen.de', '*://*.xn--mnchen-3ya.de/*'],
    ['localhost', '*://*.localhost/*'],
  ])('normalizes %s to %s', (input, expected) => {
    expect(normalizeSitePattern(input)).toBe(expected);
  });

  it('rejects empty input', () => {
    expect(reasonOf(() => normalizeSitePattern(''))).toBe('empty');
    expect(reasonOf(() => normalizeSitePattern('   '))).toBe('empty');
  });

  it('rejects inputs that would match every site', () => {
    expect(reasonOf(() => normalizeSitePattern('*'))).toBe('too_broad');
    expect(reasonOf(() => normalizeSitePattern('*://*/*'))).toBe('too_broad');
    expect(reasonOf(() => normalizeSitePattern('https://*'))).toBe('too_broad');
  });

  it.each([
    'example com',
    'example.com:8080',
    'user@example.com',
    'exa*mple.com',
    '*.*.example.com',
    'http://',
    '...',
    'bad_host.com',
  ])('rejects invalid website %s', (input) => {
    expect(reasonOf(() => normalizeSitePattern(input))).toBe('invalid');
  });

  it('throws SitePatternError, not a generic error', () => {
    expect(() => normalizeSitePattern('')).toThrow(SitePatternError);
  });
});

describe('validateSitePattern', () => {
  it('returns the normalized pattern for valid input', () => {
    expect(validateSitePattern('example.com')).toBe('*://*.example.com/*');
  });

  it('throws on invalid input', () => {
    expect(reasonOf(() => validateSitePattern('*'))).toBe('too_broad');
    expect(reasonOf(() => validateSitePattern('example com'))).toBe('invalid');
  });
});

describe('shouldAutoTranslate', () => {
  const url = 'https://news.example.com/article';

  it('is off when the global switch is off, even with an always rule', () => {
    expect(shouldAutoTranslate(settingsWith([always('*://*.example.com/*')], false), url)).toBe(
      false,
    );
  });

  it('is off with no rules', () => {
    expect(shouldAutoTranslate(settingsWith([]), url)).toBe(false);
  });

  it('is on for a matching always rule, including subdomains', () => {
    const settings = settingsWith([always('*://*.example.com/*')]);
    expect(shouldAutoTranslate(settings, url)).toBe(true);
    expect(shouldAutoTranslate(settings, 'http://example.com/')).toBe(true);
  });

  it('ignores always rules that do not match the URL', () => {
    expect(shouldAutoTranslate(settingsWith([always('*://*.example.org/*')]), url)).toBe(false);
  });

  it('is off for a matching never rule', () => {
    expect(shouldAutoTranslate(settingsWith([never('*://*.example.com/*')]), url)).toBe(false);
  });

  it('lets never win over always', () => {
    const settings = settingsWith([
      always('*://*.example.com/*', 'a'),
      never('*://news.example.com/*', 'n'),
    ]);
    expect(shouldAutoTranslate(settings, url)).toBe(false);
  });

  it('ignores invalid patterns in storage', () => {
    const settings = settingsWith([always('not a pattern'), always('*://*.example.com/*')]);
    expect(shouldAutoTranslate(settings, url)).toBe(true);
    expect(shouldAutoTranslate(settingsWith([always('not a pattern')]), url)).toBe(false);
  });

  it('requires an http(s) URL', () => {
    const settings = settingsWith([always('*://*/*')]);
    expect(shouldAutoTranslate(settings, 'chrome://extensions/')).toBe(false);
    expect(shouldAutoTranslate(settings, 'moz-extension://abc/page.html')).toBe(false);
    expect(shouldAutoTranslate(settings, 'file:///tmp/a.html')).toBe(false);
  });
});

describe('site rule mutations', () => {
  it('adds a rule without touching other hosts', () => {
    const next = upsertSiteRule([always('a')], 'b', 'always', 'new');
    expect(next).toEqual([always('a'), { id: 'new', pattern: 'b', mode: 'always' }]);
  });

  it('replaces the opposite mode instead of storing both', () => {
    const next = upsertSiteRule([always('a'), always('b')], 'a', 'never', 'n');
    expect(next).toEqual([always('b'), never('a', 'n')]);
  });

  it('updates a host to a new mode in place', () => {
    const next = upsertSiteRule([always('a')], 'a', 'never', 'next');
    expect(next).toEqual([never('a', 'next')]);
  });

  it('removes every rule for a host and keeps the rest', () => {
    const rules = [always('a'), never('a', 'n2'), always('b')];
    expect(removeSiteRule(rules, 'a')).toEqual([always('b')]);
  });
});
