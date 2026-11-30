import type { EngineId } from '@/core/settings/schema';

export interface TranslationRequest {
  texts: string[];
  from: string;
  to: string;
  /** Cancellation group, supplied by the caller. */
  context?: string;
}

export interface TranslationResult {
  texts: string[];
  detectedSourceLanguage?: string;
}

/**
 * Adapter boundary for every translation provider.
 *
 * The background service worker owns implementations. Content scripts and UI
 * only depend on this interface through typed messages, which keeps provider
 * details out of the rest of the extension.
 */
export interface TranslationEngine {
  readonly id: EngineId;
  readonly label: string;
  readonly supportsAutoFrom: boolean;
  translate(request: TranslationRequest): Promise<TranslationResult>;
  cancel?(context: string): Promise<void>;
  clearCache?(): Promise<void>;
}
