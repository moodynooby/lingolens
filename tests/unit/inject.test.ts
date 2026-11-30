import { describe, expect, it } from 'vitest';
import { isRestrictedUrl } from '@/features/page-translation/inject';

describe('isRestrictedUrl', () => {
  it('recognizes browser-owned pages', () => {
    expect(isRestrictedUrl('chrome://extensions')).toBe(true);
    expect(isRestrictedUrl('edge://settings')).toBe(true);
    expect(isRestrictedUrl('about:blank')).toBe(true);
    expect(isRestrictedUrl('view-source:https://example.com')).toBe(true);
    expect(isRestrictedUrl('chrome-extension://abc/popup.html')).toBe(true);
    expect(isRestrictedUrl('moz-extension://abc/popup.html')).toBe(true);
  });

  it('recognizes extension store pages', () => {
    expect(isRestrictedUrl('https://chrome.google.com/webstore/detail/lingolens/abc')).toBe(true);
    expect(isRestrictedUrl('https://chromewebstore.google.com/detail/abc')).toBe(true);
    expect(isRestrictedUrl('https://addons.mozilla.org/en-US/firefox/addon/lingolens/')).toBe(true);
  });

  it('allows normal websites and unrelated Chrome help pages', () => {
    expect(isRestrictedUrl('https://example.com/article')).toBe(false);
    expect(isRestrictedUrl('http://localhost:5173/')).toBe(false);
    expect(isRestrictedUrl('https://chrome.google.com/docs')).toBe(false);
    expect(isRestrictedUrl(undefined)).toBe(false);
  });
});
