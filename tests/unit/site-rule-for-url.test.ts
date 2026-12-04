import { describe, expect, it } from 'vitest';
import { defaultSettings, type Settings } from '@/core/settings/schema';
import { sitePatternForUrl, siteRuleModeForPattern } from '@/features/site-rules/for-url';

function withRules(...rules: Settings['siteRules']): Settings {
  return { ...defaultSettings, siteRules: rules };
}

describe('sitePatternForUrl', () => {
  it('maps a page URL to a host wildcard pattern', () => {
    expect(sitePatternForUrl('https://example.com/a/b?c=1')).toBe('*://*.example.com/*');
  });

  it('drops a leading www so apex and www share one rule', () => {
    expect(sitePatternForUrl('https://www.example.com/')).toBe('*://*.example.com/*');
  });

  it('returns null for pages that cannot be auto-translated', () => {
    expect(sitePatternForUrl('chrome://extensions')).toBeNull();
    expect(sitePatternForUrl('file:///home/a.html')).toBeNull();
    expect(sitePatternForUrl('about:blank')).toBeNull();
    expect(sitePatternForUrl(undefined)).toBeNull();
  });

  it('returns null for garbage input', () => {
    expect(sitePatternForUrl('not a url')).toBeNull();
  });
});

describe('siteRuleModeForPattern', () => {
  it('returns null without a rule', () => {
    expect(siteRuleModeForPattern(defaultSettings, '*://*.example.com/*')).toBeNull();
  });

  it('reports the mode of the exact matching rule', () => {
    const settings = withRules({
      id: '1',
      pattern: '*://*.example.com/*',
      mode: 'always',
    });
    expect(siteRuleModeForPattern(settings, '*://*.example.com/*')).toBe('always');
  });

  it('treats a never rule as the site state even if always exists', () => {
    const settings = withRules(
      { id: '1', pattern: '*://*.example.com/*', mode: 'always' },
      { id: '2', pattern: '*://*.example.com/*', mode: 'never' },
    );
    expect(siteRuleModeForPattern(settings, '*://*.example.com/*')).toBe('never');
  });

  it('ignores malformed rule patterns', () => {
    const settings = withRules({ id: '1', pattern: 'not a pattern', mode: 'always' });
    expect(siteRuleModeForPattern(settings, '*://*.example.com/*')).toBeNull();
  });
});
