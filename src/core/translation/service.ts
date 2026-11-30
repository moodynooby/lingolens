import type { TranslationBatchRequest, TranslationBatchResponse } from '@/core/messaging/contracts';
import type { EngineId } from '@/core/settings/schema';
import type { TranslationEngine } from './engine';
import { classifyProviderError, TranslationError, toErrorPayload } from './errors';

/**
 * Orchestrates engines behind the messaging protocol.
 *
 * Recoverable failures are returned as discriminated results, never thrown:
 * custom error classes do not survive the message boundary.
 */
export class TranslationService {
  constructor(private readonly engines: Map<EngineId, TranslationEngine>) {}

  async translate(request: TranslationBatchRequest): Promise<TranslationBatchResponse> {
    if (!request || !Array.isArray(request.texts)) {
      return {
        ok: false,
        error: new TranslationError(
          'invalid_response',
          'Malformed translation request',
        ).toPayload(),
      };
    }

    if (request.texts.length === 0) return { ok: true, texts: [] };

    if (!request.texts.every((text) => typeof text === 'string')) {
      return {
        ok: false,
        error: new TranslationError(
          'invalid_response',
          'Translation texts must be strings',
        ).toPayload(),
      };
    }

    const engine = this.engines.get(request.engine);
    if (!engine) {
      return {
        ok: false,
        error: new TranslationError(
          'engine_unavailable',
          `Engine is not available: ${String(request.engine)}`,
        ).toPayload(),
      };
    }

    try {
      const result = await engine.translate({
        texts: request.texts,
        from: request.from,
        to: request.to,
        context: request.context,
      });

      if (!Array.isArray(result?.texts) || result.texts.length !== request.texts.length) {
        return {
          ok: false,
          error: new TranslationError(
            'invalid_response',
            'Engine returned a mismatched number of translations',
          ).toPayload(),
        };
      }

      return {
        ok: true,
        texts: result.texts,
        detectedSourceLanguage: result.detectedSourceLanguage,
      };
    } catch (error) {
      return { ok: false, error: toErrorPayload(classifyProviderError(error)) };
    }
  }

  /** Abort every in-flight batch tagged with `context`. */
  async cancel(context: string): Promise<void> {
    await Promise.all([...this.engines.values()].map((engine) => engine.cancel?.(context)));
  }

  async clearCache(engineId: EngineId): Promise<void> {
    await this.engines.get(engineId)?.clearCache?.();
  }
}
