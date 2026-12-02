import { browser, defineBackground } from '#imports';
import { getResolvedLocale, setUiLanguage, t } from '@/core/i18n';
import type { RequestResult } from '@/core/messaging/contracts';
import { messenger } from '@/core/messaging/messenger';
import { engineIds } from '@/core/settings/schema';
import { settings } from '@/core/settings/store';
import { createEngineRegistry } from '@/core/translation/engines';
import { TranslationError, toErrorPayload } from '@/core/translation/errors';
import { TranslationService } from '@/core/translation/service';
import { ensureContentScript } from '@/features/page-translation/inject';
import { autoTranslateTab } from '@/features/site-rules/auto-translate';

/** The only place that performs provider network calls. */
const service = new TranslationService(createEngineRegistry());

const NO_ACTIVE_TAB: RequestResult = {
  ok: false,
  error: new TranslationError('not_injected', 'No active tab.').toPayload(),
};

const SELECTION_MENU_ID = 'lingolens-translate-selection';
const SELECTION_COMMAND = 'translate-selection';

interface MenusApi {
  create(properties: { id: string; title: string; contexts: string[] }): unknown;
  removeAll(callback?: () => void): unknown;
  onClicked: {
    addListener(
      listener: (
        info: { menuItemId: string | number; selectionText?: string },
        tab?: { id?: number },
      ) => void,
    ): void;
  };
}

/**
 * Chrome exposes `contextMenus`, Firefox exposes `menus` (and Firefox also
 * commonly aliases `contextMenus`). Feature-detect so both builds work.
 */
const menus: MenusApi | undefined =
  (browser as unknown as { menus?: MenusApi }).menus ??
  (browser.contextMenus as unknown as MenusApi);

function createSelectionMenu(): void {
  if (!menus) return;

  try {
    menus.create({
      id: SELECTION_MENU_ID,
      title: t('contextMenu.translateSelection'),
      contexts: ['selection'],
    });
  } catch (error) {
    if (import.meta.env.DEV) console.warn('[LingoLens] could not create selection menu', error);
  }
}

/** Locale the current menu title was built with; menus are immutable once created. */
let menuLocale: string | null = null;

function refreshSelectionMenu(): void {
  if (!menus) return;
  const locale = getResolvedLocale();
  if (locale === menuLocale) return;
  menuLocale = locale;

  try {
    menus.removeAll(() => createSelectionMenu());
  } catch {
    createSelectionMenu();
  }
}

/**
 * The worker has no `<html>` to localize, but `t()` calls here (the context
 * menu title) still need the user's language, which defaults to English.
 */
async function syncInterfaceLanguage(): Promise<void> {
  try {
    const current = await settings.getValue();
    setUiLanguage(current.uiLanguage);
  } catch {
    // Storage unavailable: keep the default locale rather than failing startup.
  }
  refreshSelectionMenu();
}

async function translateSelectionInTab(tabId: number, text: string): Promise<void> {
  try {
    await ensureContentScript(tabId);
    const current = await settings.getValue();
    await messenger.sendMessage(
      'selection.translate',
      {
        text,
        from: current.sourceLanguage,
        to: current.targetLanguage,
      },
      tabId,
    );
  } catch (error) {
    if (import.meta.env.DEV) console.warn('[LingoLens] selection translation failed', error);
  }
}

async function handleMenuClick(
  info: { menuItemId: string | number; selectionText?: string },
  tab?: { id?: number },
): Promise<void> {
  if (info.menuItemId !== SELECTION_MENU_ID || tab?.id === undefined) return;
  await translateSelectionInTab(tab.id, info.selectionText ?? '');
}

async function handleCommand(command: string): Promise<void> {
  if (command !== SELECTION_COMMAND) return;

  try {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined) return;
    await translateSelectionInTab(tab.id, '');
  } catch (error) {
    if (import.meta.env.DEV) console.warn('[LingoLens] selection command failed', error);
  }
}

async function activeTabId(): Promise<number | undefined> {
  try {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    return tab?.id;
  } catch {
    return undefined;
  }
}

export default defineBackground(() => {
  // Registered synchronously, then resolved before the menu is first built.
  void syncInterfaceLanguage();
  settings.watch(() => void syncInterfaceLanguage());

  browser.runtime.onInstalled.addListener(async () => {
    if (import.meta.env.DEV) console.info('[LingoLens] extension installed');
    await syncInterfaceLanguage();
    if (!menus) return;
    try {
      menus.removeAll(() => createSelectionMenu());
    } catch {
      createSelectionMenu();
    }
  });

  // Listeners are registered synchronously at top level: MV3 workers restart
  // often, and listeners registered after an await are missed.
  messenger.onMessage('translation.batch', ({ data }) => service.translate(data));

  messenger.onMessage('translation.cancel', async ({ data }) => {
    await service.cancel(data.context);
  });

  // A context-menu click or command is an explicit user gesture, so it always
  // shows the popover even when automatic selection translation is off.
  menus?.onClicked.addListener((info, tab) => {
    void handleMenuClick(info, tab);
  });
  browser.commands?.onCommand?.addListener((command) => {
    void handleCommand(command);
  });

  // Auto-translate reads `tab.url` through existing host permissions, never the
  // `tabs` permission; pages without a grant simply report no URL.
  browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status !== 'complete') return;
    void autoTranslateTab(tabId, tab.url);
  });

  // Page requests are fire-and-confirm: the popup polls `page.getStatus`.
  messenger.onMessage('page.requestTranslate', async ({ data }) => {
    const tabId = data.tabId ?? (await activeTabId());
    if (tabId === undefined) return NO_ACTIVE_TAB;

    try {
      await ensureContentScript(tabId);
      await messenger.sendMessage('page.translate', undefined, tabId);
      return { ok: true } satisfies RequestResult;
    } catch (error) {
      return { ok: false, error: toErrorPayload(error) } satisfies RequestResult;
    }
  });

  messenger.onMessage('page.requestRestore', async ({ data }) => {
    const tabId = data.tabId ?? (await activeTabId());
    if (tabId === undefined) return NO_ACTIVE_TAB;

    try {
      await ensureContentScript(tabId);
      await messenger.sendMessage('page.restore', undefined, tabId);
      return { ok: true } satisfies RequestResult;
    } catch (error) {
      return { ok: false, error: toErrorPayload(error) } satisfies RequestResult;
    }
  });

  messenger.onMessage('cache.clear', async ({ data }) => {
    try {
      const ids = data.engine ? [data.engine] : [...engineIds];
      await Promise.all(ids.map((id) => service.clearCache(id)));
      return { ok: true } satisfies RequestResult;
    } catch (error) {
      return { ok: false, error: toErrorPayload(error) } satisfies RequestResult;
    }
  });
});
