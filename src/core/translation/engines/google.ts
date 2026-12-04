import { GoogleTranslatorTokenFree } from 'anylang/esm/translators';
import type { IdbTranslationCache } from '@/core/translation/cache';
import type { TranslationEngine, TranslationRequest } from '@/core/translation/engine';
import { createScheduledCache, translateTexts } from './scheduled';

export interface GoogleEngineOptions {
  /** Escape hatch for tests; production uses Google's public token-free endpoints. */
  translatorOptions?: ConstructorParameters<typeof GoogleTranslatorTokenFree>[0];
  cache?: IdbTranslationCache;
}

export function createGoogleEngine(options: GoogleEngineOptions = {}): TranslationEngine {
  const translator = new GoogleTranslatorTokenFree(options.translatorOptions);
  const { cache, cached } = createScheduledCache('google', translator, { cache: options.cache });

  return {
    id: 'google',
    label: 'Google Translate',
    supportsAutoFrom: true,

    async translate(request: TranslationRequest) {
      return { texts: await translateTexts(cached, request) };
    },

    async cancel(context: string) {
      await cached.abort(context);
    },

    async clearCache() {
      await cache.clear();
    },
  };
}
