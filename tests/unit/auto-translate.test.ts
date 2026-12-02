import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSettings, type Settings, type SiteRule } from '@/core/settings/schema';
import { type AutoTranslateDeps, autoTranslateTab } from '@/features/site-rules/auto-translate';

const url = 'https://news.example.com/article';

const always = (pattern: string, id = pattern): SiteRule => ({ id, pattern, mode: 'always' });
const never = (pattern: string, id = pattern): SiteRule => ({ id, pattern, mode: 'never' });

function settingsWith(rules: SiteRule[], autoTranslate = true): Settings {
  return { ...defaultSettings, autoTranslate, siteRules: rules };
}

function createDeps(value: Settings) {
  return {
    getSettings: vi.fn(async () => value),
    ensureContentScript: vi.fn(async () => {}),
    sendTranslate: vi.fn(async () => undefined),
    hasPermission: vi.fn(async () => true),
  } satisfies AutoTranslateDeps;
}

describe('autoTranslateTab', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does nothing without a URL', async () => {
    const deps = createDeps(settingsWith([always('*://*.example.com/*')]));

    await autoTranslateTab(7, undefined, deps);

    expect(deps.getSettings).not.toHaveBeenCalled();
    expect(deps.ensureContentScript).not.toHaveBeenCalled();
    expect(deps.sendTranslate).not.toHaveBeenCalled();
  });

  it('does nothing when the global auto-translate switch is off', async () => {
    const deps = createDeps(settingsWith([always('*://*.example.com/*')], false));

    await autoTranslateTab(7, url, deps);

    expect(deps.ensureContentScript).not.toHaveBeenCalled();
    expect(deps.sendTranslate).not.toHaveBeenCalled();
  });

  it('does nothing when no rule matches', async () => {
    const deps = createDeps(settingsWith([always('*://*.example.org/*')]));

    await autoTranslateTab(7, url, deps);

    expect(deps.ensureContentScript).not.toHaveBeenCalled();
    expect(deps.sendTranslate).not.toHaveBeenCalled();
  });

  it('does nothing for a matching never rule', async () => {
    const deps = createDeps(settingsWith([never('*://*.example.com/*')]));

    await autoTranslateTab(7, url, deps);

    expect(deps.ensureContentScript).not.toHaveBeenCalled();
    expect(deps.sendTranslate).not.toHaveBeenCalled();
  });

  it('ensures the content script and translates for a matching always rule', async () => {
    const deps = createDeps(settingsWith([always('*://*.example.com/*')]));

    await autoTranslateTab(7, url, deps);

    expect(deps.ensureContentScript).toHaveBeenCalledWith(7);
    expect(deps.sendTranslate).toHaveBeenCalledWith(7);
  });

  it('does not inject when the host permission was never granted', async () => {
    const deps = createDeps(settingsWith([always('*://*.example.com/*')]));
    deps.hasPermission.mockResolvedValue(false);

    await autoTranslateTab(7, url, deps);

    expect(deps.hasPermission).toHaveBeenCalledWith('*://*.example.com/*');
    expect(deps.ensureContentScript).not.toHaveBeenCalled();
    expect(deps.sendTranslate).not.toHaveBeenCalled();
  });

  it('swallows a send failure instead of rejecting', async () => {
    const deps = createDeps(settingsWith([always('*://*.example.com/*')]));
    deps.sendTranslate.mockRejectedValue(new Error('no receiver'));

    await expect(autoTranslateTab(7, url, deps)).resolves.toBeUndefined();

    expect(deps.ensureContentScript).toHaveBeenCalledWith(7);
  });

  it('swallows a settings read failure instead of rejecting', async () => {
    const deps = createDeps(settingsWith([]));
    deps.getSettings.mockRejectedValue(new Error('storage unavailable'));

    await expect(autoTranslateTab(7, url, deps)).resolves.toBeUndefined();

    expect(deps.ensureContentScript).not.toHaveBeenCalled();
  });
});
