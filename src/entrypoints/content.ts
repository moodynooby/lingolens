import '@/ui/theme/index.css';
import '@/features/selection-translation/selection.css';
import { defineContentScript } from '#imports';
import { setUiLanguage } from '@/core/i18n';
import { messenger } from '@/core/messaging/messenger';
import { settings } from '@/core/settings/store';
import { PageTranslationController } from '@/features/page-translation/controller';
import { SelectionTranslationController } from '@/features/selection-translation/controller';

const BOOT_KEY = '__lingolensContentBooted__';

/**
 * Injected on demand when the user asks to translate the current page or a
 * selection.
 *
 * `matches: []` + `registration: 'runtime'` keeps the manifest free of broad
 * host permissions. The boot guard makes a duplicate injection harmless.
 */
export default defineContentScript({
  matches: [],
  registration: 'runtime',
  cssInjectionMode: 'ui',
  runAt: 'document_idle',
  main(ctx) {
    const scope = globalThis as typeof globalThis & Record<string, unknown>;
    if (scope[BOOT_KEY]) return;
    scope[BOOT_KEY] = true;

    const controller = new PageTranslationController({
      getSettings: async () => {
        const value = await settings.getValue();
        return {
          sourceLanguage: value.sourceLanguage,
          targetLanguage: value.targetLanguage,
          engine: value.engine,
        };
      },
      sendBatch: (request) => messenger.sendMessage('translation.batch', request),
      sendCancel: (context) => messenger.sendMessage('translation.cancel', { context }),
    });

    const selection = new SelectionTranslationController({
      getSettings: async () => {
        const value = await settings.getValue();
        return {
          sourceLanguage: value.sourceLanguage,
          targetLanguage: value.targetLanguage,
          engine: value.engine,
          selectionTranslation: value.selectionTranslation,
          theme: value.theme,
        };
      },
      sendBatch: (request) => messenger.sendMessage('translation.batch', request),
      sendCancel: (context) => messenger.sendMessage('translation.cancel', { context }),
    });

    // The popover lives in this content script, so the UI locale has to be set
    // here too; the popup only localizes itself.
    void settings.getValue().then((value) => setUiLanguage(value.uiLanguage));
    ctx.onInvalidated(settings.watch((value) => setUiLanguage(value.uiLanguage)));

    selection.init(ctx);

    // Registered synchronously in main(): the background pings right after
    // injecting, and listeners added after an await would miss that message.
    messenger.onMessage('page.ping', () => true as const);
    messenger.onMessage('page.getStatus', () => controller.getStatus());
    messenger.onMessage('page.translate', () => controller.start());
    messenger.onMessage('page.restore', () => controller.restore());
    messenger.onMessage('selection.translate', ({ data }) =>
      selection.showAt(data.rect ?? null, data.text),
    );

    ctx.addEventListener(window, 'pagehide', () => {
      controller.destroy();
      selection.destroy();
    });
  },
});
