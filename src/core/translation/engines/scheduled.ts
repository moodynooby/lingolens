import { Scheduler } from 'anylang/esm/scheduling/Scheduler';
import { SchedulerWithCache } from 'anylang/esm/scheduling/SchedulerWithCache';
import type { EngineId } from '@/core/settings/schema';
import { IdbTranslationCache } from '@/core/translation/cache';
import type { TranslationRequest } from '@/core/translation/engine';

type SchedulerTranslator = ConstructorParameters<typeof Scheduler>[0];

export interface ScheduledCacheOptions {
  cache?: IdbTranslationCache;
  /** Retries anylang's scheduler performs before surfacing a provider error. */
  retryAttemptLimit?: number;
}

/**
 * Wire anylang's scheduler and IndexedDB cache for one engine.
 *
 * The cache namespace is the engine id because anylang's cache key omits it.
 */
export function createScheduledCache(
  engine: EngineId,
  translator: SchedulerTranslator,
  options: ScheduledCacheOptions = {},
) {
  const scheduler = new Scheduler(translator, {
    translatePoolDelay: 50,
    translateRetryAttemptLimit: options.retryAttemptLimit ?? 2,
  });
  const cache = options.cache ?? new IdbTranslationCache(engine);

  return { cache, cached: new SchedulerWithCache(scheduler, cache) };
}

/**
 * Translate a batch, keeping the source text for any entry the provider drops.
 *
 * anylang's scheduler resolves an empty string for texts it cannot translate; a
 * page that rendered nothing would lose the original words, so the batch always
 * stays aligned with the request.
 */
export async function translateTexts(
  cached: SchedulerWithCache,
  { texts, from, to, context }: TranslationRequest,
): Promise<string[]> {
  const translated = await Promise.all(
    texts.map((text) => cached.translate(text, from, to, { context })),
  );
  return translated.map((value, index) => value || texts[index] || '');
}
