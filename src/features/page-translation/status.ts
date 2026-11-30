import type { PageStatus } from '@/core/messaging/contracts';
import type { Settings } from '@/core/settings/schema';

export function idleStatus(settings: Pick<Settings, 'engine' | 'targetLanguage'>): PageStatus {
  return {
    state: 'idle',
    translatedCount: 0,
    pendingCount: 0,
    totalCount: 0,
    engine: settings.engine,
    targetLanguage: settings.targetLanguage,
  };
}

export function withCounts(status: PageStatus, translated: number, pending: number): PageStatus {
  return {
    ...status,
    translatedCount: translated,
    pendingCount: pending,
    totalCount: translated + pending,
  };
}
