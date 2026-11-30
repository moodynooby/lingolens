import type { TranslationBatchRequest, TranslationBatchResponse } from '@/core/messaging/contracts';
import type { EngineId } from '@/core/settings/schema';
import { BatchQueue } from '@/core/translation/batch-queue';
import { TranslationError } from '@/core/translation/errors';

export interface BatchClientOptions {
  from: string;
  to: string;
  engine: EngineId;
  context: string;
  send: (request: TranslationBatchRequest) => Promise<TranslationBatchResponse>;
}

/**
 * Coalesces DOM nodes into provider batches and hands them to the background.
 *
 * The content script never talks to a provider directly, so the same batching
 * and caching behavior applies whether the request comes from the page or
 * from the selection popover.
 */
export class BatchClient {
  private readonly queue: BatchQueue;

  constructor(options: BatchClientOptions) {
    this.queue = new BatchQueue({
      maxBatchSize: 50,
      flushDelayMs: 40,
      translate: async (texts) => {
        const response = await options.send({
          texts,
          from: options.from,
          to: options.to,
          engine: options.engine,
          context: options.context,
        });

        if (!response.ok) {
          throw new TranslationError(response.error.code, response.error.message, {
            retryable: response.error.retryable,
          });
        }

        return response.texts;
      },
    });
  }

  translate(text: string): Promise<string> {
    return this.queue.push(text);
  }

  destroy(): void {
    this.queue.clear();
  }
}
