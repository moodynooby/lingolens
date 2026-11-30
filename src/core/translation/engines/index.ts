import type { EngineId } from '@/core/settings/schema';
import type { TranslationEngine } from '@/core/translation/engine';
import { createBingEngine } from './bing';
import { createGoogleEngine } from './google';
import { createYandexEngine } from './yandex';

/** Production registry: only engines shipped so far. */
export function createEngineRegistry(): Map<EngineId, TranslationEngine> {
  return createEngineRegistryForTests([
    createGoogleEngine(),
    createBingEngine(),
    createYandexEngine(),
  ]);
}

/** Build a registry from injected engines; tests pass fakes here. */
export function createEngineRegistryForTests(
  engines: TranslationEngine[],
): Map<EngineId, TranslationEngine> {
  return new Map(engines.map((engine) => [engine.id, engine]));
}
