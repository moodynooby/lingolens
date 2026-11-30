import { readable } from 'svelte/store';
import { defaultSettings, normalizeSettings, type Settings } from '@/core/settings/schema';
import { settings, updateSettings } from '@/core/settings/store';

/** Live view of the stored settings for options and popup UI. */
export const settingsStore = readable<Settings>(defaultSettings, (set) => {
  void settings.getValue().then((value) => set(normalizeSettings(value)));
  // Writes in the watch callback would loop; only read and emit here.
  return settings.watch((value) => set(normalizeSettings(value)));
});

export function patchSettings(patch: Partial<Settings>): Promise<Settings> {
  return updateSettings(patch);
}
