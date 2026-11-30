import type { ICache } from 'anylang/esm/utils/cache';
import { createStore, del, get, keys, set } from 'idb-keyval';
import type { EngineId } from '@/core/settings/schema';
import { hashText, makeCacheKey } from './hash';

/** 30 days, matching the Phase 1 cache policy. */
export const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface CacheEntry {
  text: string;
  createdAt: number;
}

const store = createStore('lingolens', 'translations');

function logCacheFailure(operation: string, error: unknown): void {
  if (import.meta.env.DEV) {
    console.warn(`[LingoLens] translation cache ${operation} failed`, error);
  }
}

/**
 * IndexedDB-backed translation cache.
 *
 * IndexedDB can be unavailable (private browsing, quota, corrupt profile), so
 * every operation degrades to "no cache" instead of failing the translation.
 */
export class IdbTranslationCache implements ICache {
  constructor(private readonly engine: EngineId) {}

  private async makeKey(text: string, from: string, to: string): Promise<string> {
    return makeCacheKey(this.engine, from, to, await hashText(text));
  }

  async get(text: string, from: string, to: string): Promise<string | null> {
    try {
      const key = await this.makeKey(text, from, to);
      const entry = await get<CacheEntry>(key, store);
      if (!entry) return null;

      if (Date.now() - entry.createdAt > CACHE_TTL_MS) {
        await del(key, store);
        return null;
      }

      return entry.text;
    } catch (error) {
      logCacheFailure('read', error);
      return null;
    }
  }

  async set(text: string, translated: string, from: string, to: string): Promise<void> {
    try {
      const key = await this.makeKey(text, from, to);
      await set(key, { text: translated, createdAt: Date.now() } satisfies CacheEntry, store);
    } catch (error) {
      logCacheFailure('write', error);
    }
  }

  async clear(): Promise<void> {
    try {
      const prefix = `${this.engine}|`;
      const allKeys = await keys(store);
      await Promise.all(
        allKeys
          .filter((key): key is string => typeof key === 'string' && key.startsWith(prefix))
          .map((key) => del(key, store)),
      );
    } catch (error) {
      logCacheFailure('clear', error);
    }
  }
}
