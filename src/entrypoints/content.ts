import { defineContentScript } from '#imports';
import { messenger } from '@/core/messaging/messenger';
import { settings } from '@/core/settings/store';
import { PageTranslationController } from '@/features/page-translation/controller';

const BOOT_KEY = '__lingolensContentBooted__';

/**
 * Injected on demand when the user asks to translate the current page.
 *
 * `matches: []` + `registration: 'runtime'` keeps the manifest free of broad
 * host permissions. The boot guard makes a duplicate injection harmless.
 */
export default defineContentScript({
  matches: [],
  registration: 'runtime',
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
    });

    // Registered synchronously in main(): the background pings right after
    // injecting, and listeners added after an await would miss that message.
    messenger.onMessage('page.ping', () => true as const);
    messenger.onMessage('page.getStatus', () => controller.getStatus());
    messenger.onMessage('page.translate', () => controller.start());
    messenger.onMessage('page.restore', () => controller.restore());

    ctx.addEventListener(window, 'pagehide', () => controller.destroy());
  },
});
