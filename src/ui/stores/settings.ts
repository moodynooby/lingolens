import { readable } from 'svelte/store';
import { defaultSettings, normalizeSettings, type Settings } from '@/core/settings/schema';
import { settings, updateSettings } from '@/core/settings/store';

/**
 * Live view of the stored settings for the popup and options UI.
 *
 * The initial value is the built-in default so components can render before
 * storage resolves; the first async emission replaces it. Writes go through
 * `updateSettings`, which serializes them in the core store.
 */
const inner = readable<Settings>(defaultSettings, (set) => {
  void settings.getValue().then((value) => set(normalizeSettings(value)));
  return settings.watch((value) => set(normalizeSettings(value)));
});

export const settingsStore = {
  subscribe: inner.subscribe,
  patch: updateSettings,
};
