import { messenger } from '@/core/messaging/messenger';
import type { Settings } from '@/core/settings/schema';
import { settings } from '@/core/settings/store';
import { ensureContentScript } from '@/features/page-translation/inject';
import { matchingAlwaysPattern } from './decide';
import { hasOriginPermission } from './permissions';

/** Browser side effects, injected so the decision path stays testable. */
export interface AutoTranslateDeps {
  getSettings: () => Promise<Settings>;
  ensureContentScript: (tabId: number) => Promise<void>;
  sendTranslate: (tabId: number) => Promise<unknown>;
  hasPermission: (pattern: string) => Promise<boolean>;
}

const defaultDeps: AutoTranslateDeps = {
  getSettings: () => settings.getValue(),
  ensureContentScript,
  sendTranslate: (tabId) => messenger.sendMessage('page.translate', undefined, tabId),
  hasPermission: hasOriginPermission,
};

/**
 * Translate `url` automatically when the user's site rules ask for it.
 *
 * Never throws: this runs from `tabs.onUpdated`, where a rejected listener is
 * unhandled and the tab may not be scriptable yet.
 */
export async function autoTranslateTab(
  tabId: number,
  url: string | undefined,
  deps: AutoTranslateDeps = defaultDeps,
): Promise<void> {
  if (!url) return;

  try {
    const current = await deps.getSettings();
    const pattern = matchingAlwaysPattern(current, url);
    if (!pattern) return;
    // Without the optional host grant, injection can only fail. Stay silent
    // instead of retrying on every page load; the options page shows the
    // "Grant permission" button for the rule.
    if (!(await deps.hasPermission(pattern))) return;
    await deps.ensureContentScript(tabId);
    await deps.sendTranslate(tabId);
  } catch (error) {
    if (import.meta.env.DEV) console.warn('[LingoLens] auto-translate failed', error);
  }
}
