import { browser, defineBackground } from '#imports';
import type { RequestResult } from '@/core/messaging/contracts';
import { messenger } from '@/core/messaging/messenger';
import { createEngineRegistry } from '@/core/translation/engines';
import { TranslationError, toErrorPayload } from '@/core/translation/errors';
import { TranslationService } from '@/core/translation/service';
import { ensureContentScript } from '@/features/page-translation/inject';

/** The only place that performs provider network calls. */
const service = new TranslationService(createEngineRegistry());

const NO_ACTIVE_TAB: RequestResult = {
  ok: false,
  error: new TranslationError('not_injected', 'No active tab.').toPayload(),
};

async function activeTabId(): Promise<number | undefined> {
  try {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    return tab?.id;
  } catch {
    return undefined;
  }
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    console.info('[LingoLens] extension installed');
  });

  // Listeners are registered synchronously at top level: MV3 workers restart
  // often, and listeners registered after an await are missed.
  messenger.onMessage('translation.batch', ({ data }) => service.translate(data));

  messenger.onMessage('translation.cancel', async ({ data }) => {
    await service.cancel(data.context);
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
});
