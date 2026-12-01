import { readable } from 'svelte/store';
import { defaultSettings, normalizeSettings, type Settings } from '@/core/settings/schema';
import { settings, updateSettings } from '@/core/settings/store';

let initialized: Promise<Settings> | null = null;

const inner = readable<Settings>(defaultSettings, (set) => {
  void settings.getValue().then((value) => set(normalizeSettings(value)));
  // Writes in the watch callback would loop; only read and emit here.
  return settings.watch((value) => set(normalizeSettings(value)));
});

/** Live view of the stored settings for options and popup UI. */
export const settingsStore = {
  subscribe: inner.subscribe,
  /** Resolve once the persisted value has been loaded into the store. */
  init(): Promise<Settings> {
    initialized ??= settings.getValue().then(normalizeSettings);
    return initialized;
  },
  patch: patchSettings,
};

export function patchSettings(patch: Partial<Settings>): Promise<Settings> {
  return updateSettings(patch);
}
