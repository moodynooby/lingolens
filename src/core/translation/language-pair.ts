import type { Settings } from '@/core/settings/schema';

/** Auto-detect has no concrete source to move into the target slot. */
export function canSwapLanguages(sourceLanguage: Settings['sourceLanguage']): boolean {
  return sourceLanguage !== 'auto';
}

/**
 * Swap source and target for the popup direction control.
 *
 * Returns the original pair unchanged when the source is `auto`, so callers can
 * keep the button disabled without guarding every call site.
 */
export function swapLanguages(
  settings: Pick<Settings, 'sourceLanguage' | 'targetLanguage'>,
): Pick<Settings, 'sourceLanguage' | 'targetLanguage'> {
  if (!canSwapLanguages(settings.sourceLanguage)) {
    return {
      sourceLanguage: settings.sourceLanguage,
      targetLanguage: settings.targetLanguage,
    };
  }

  return {
    sourceLanguage: settings.targetLanguage,
    targetLanguage: settings.sourceLanguage,
  };
}
