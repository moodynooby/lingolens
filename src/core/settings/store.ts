import { storage } from '#imports';
import { defaultSettings, type Settings } from './schema';

/**
 * The single source of truth for user settings.
 *
 * Keep new settings inside this object so migrations, defaults, and tests stay
 * centralized instead of spreading storage keys across features.
 */
export const settings = storage.defineItem<Settings>('local:settings', {
  fallback: defaultSettings,
});
