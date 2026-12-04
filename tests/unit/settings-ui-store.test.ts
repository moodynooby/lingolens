import { get } from 'svelte/store';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { defaultSettings } from '@/core/settings/schema';

describe('settings ui store', () => {
  beforeEach(async () => {
    await fakeBrowser.storage.local.clear();
    vi.resetModules();
  });

  it('emits the stored settings and follows later patches', async () => {
    const { settingsStore } = await import('@/ui/stores/settings');

    expect(get(settingsStore)).toEqual(defaultSettings);

    await settingsStore.patch({ targetLanguage: 'de' });
    await vi.waitFor(() => {
      expect(get(settingsStore).targetLanguage).toBe('de');
    });
  });

  it('persists patches through the core store', async () => {
    const { settingsStore } = await import('@/ui/stores/settings');
    const { settings } = await import('@/core/settings/store');

    const updated = await settingsStore.patch({ engine: 'yandex', autoTranslate: true });

    expect(updated.engine).toBe('yandex');
    expect(await settings.getValue()).toMatchObject({ engine: 'yandex', autoTranslate: true });
  });
});
