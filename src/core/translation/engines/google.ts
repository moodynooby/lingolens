import { Scheduler } from 'anylang/esm/scheduling/Scheduler';
import { SchedulerWithCache } from 'anylang/esm/scheduling/SchedulerWithCache';
import { GoogleTranslatorTokenFree } from 'anylang/esm/translators';
import { IdbTranslationCache } from '@/core/translation/cache';
import type { TranslationEngine, TranslationRequest } from '@/core/translation/engine';

export interface GoogleEngineOptions {
  /** Escape hatch for tests; production uses Google's public token-free endpoints. */
  translatorOptions?: ConstructorParameters<typeof GoogleTranslatorTokenFree>[0];
  cache?: IdbTranslationCache;
}

export function createGoogleEngine(options: GoogleEngineOptions = {}): TranslationEngine {
  const translator = new GoogleTranslatorTokenFree(options.translatorOptions);
  const scheduler = new Scheduler(translator, {
    translatePoolDelay: 50,
    translateRetryAttemptLimit: 2,
  });
  const cache = options.cache ?? new IdbTranslationCache('google');
  const cached = new SchedulerWithCache(scheduler, cache);

  return {
    id: 'google',
    label: 'Google Translate',
    supportsAutoFrom: true,

    async translate({ texts, from, to, context }: TranslationRequest) {
      const translated = await Promise.all(
        texts.map((text) => cached.translate(text, from, to, { context })),
      );

      return {
        texts: translated.map((value, index) => value || texts[index] || ''),
      };
    },

    async cancel(context: string) {
      await cached.abort(context);
    },

    async clearCache() {
      await cache.clear();
    },
  };
}
