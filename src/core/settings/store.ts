import { storage } from '#imports';
import { defaultSettings, normalizeSettings, type Settings } from './schema';

/**
 * The single source of truth for user settings.
 *
 * Keep new settings inside this object so migrations, defaults, and tests stay
 * centralized instead of spreading storage keys across features.
 */
export const settings = storage.defineItem<Settings>('local:settings', {
  fallback: defaultSettings,
  version: 3,
  migrations: {
    // v1 -> v2: add `selectionTranslation` and `siteRules`, drop retired engines.
    2: (oldValue: unknown) => normalizeSettings(oldValue),
    // v2 -> v3: add `uiLanguage`.
    3: (oldValue: unknown) => normalizeSettings(oldValue),
  },
});

let updateQueue: Promise<unknown> = Promise.resolve();

/**
 * Apply a settings patch without losing concurrent writes.
 *
 * `getValue` + `setValue` is a read-modify-write race when two contexts update
 * settings at once, so every write is serialized through this queue.
 */
export function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const run = updateQueue.then(async () => {
    const current = await settings.getValue();
    const next = normalizeSettings({ ...current, ...patch });
    await settings.setValue(next);
    return next;
  });

  // Keep the queue alive even if one update fails.
  updateQueue = run.catch(() => {});
  return run;
}
