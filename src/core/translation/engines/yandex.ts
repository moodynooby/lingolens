import { YandexTranslator } from 'anylang/esm/translators/unstable/YandexTranslator';
import type { IdbTranslationCache } from '@/core/translation/cache';
import type { TranslationEngine, TranslationRequest } from '@/core/translation/engine';
import { classifyProviderError, TranslationError } from '@/core/translation/errors';
import { withTimeout } from '@/core/translation/timeout';
import { createScheduledCache, translateTexts } from './scheduled';

export interface YandexEngineOptions {
  translatorOptions?: ConstructorParameters<typeof YandexTranslator>[0];
  cache?: IdbTranslationCache;
  /** Upper bound for a single batch; Yandex is frequently rate limited. */
  timeoutMs?: number;
  /** How long to fail fast after a failure, to avoid retry storms. */
  cooldownMs?: number;
  now?: () => number;
}

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_COOLDOWN_MS = 60_000;

/**
 * Yandex adapter.
 *
 * anylang's Yandex SID fetcher retries the widget up to 100 times before it
 * gives up, so a rate-limited Yandex would otherwise hold a worker request for
 * minutes. A bounded batch timeout plus a short cooldown keeps failures fast and
 * serialized as `rate_limited`.
 */
export function createYandexEngine(options: YandexEngineOptions = {}): TranslationEngine {
  const translator = new YandexTranslator(options.translatorOptions);
  const { cache, cached } = createScheduledCache('yandex', translator, {
    cache: options.cache,
    retryAttemptLimit: 1,
  });
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const cooldownMs = options.cooldownMs ?? DEFAULT_COOLDOWN_MS;
  const now = options.now ?? Date.now;
  let cooldownUntil = 0;

  return {
    id: 'yandex',
    label: 'Yandex Translate',
    supportsAutoFrom: true,

    async translate(request: TranslationRequest) {
      if (now() < cooldownUntil) {
        throw new TranslationError('rate_limited', 'Yandex is cooling down after a failure', {
          retryable: true,
        });
      }

      try {
        const translated = await withTimeout(
          translateTexts(cached, request),
          timeoutMs,
          () =>
            new TranslationError('rate_limited', `Yandex did not respond within ${timeoutMs}ms`, {
              retryable: true,
            }),
        );

        return { texts: translated };
      } catch (error) {
        cooldownUntil = now() + cooldownMs;
        throw classifyProviderError(error);
      }
    },

    async cancel(context: string) {
      await cached.abort(context);
    },

    async clearCache() {
      await cache.clear();
    },
  };
}
