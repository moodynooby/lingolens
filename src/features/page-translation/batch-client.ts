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
  /** Abort the background work tagged with this client's `context`. */
  sendCancel?: (context: string) => Promise<unknown>;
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
  private readonly context: string;
  private readonly sendCancel?: (context: string) => Promise<unknown>;

  constructor(options: BatchClientOptions) {
    this.context = options.context;
    this.sendCancel = options.sendCancel;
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
    // Tell the background to drop in-flight provider requests for this run;
    // clearing the local queue alone leaves them running to completion.
    void this.sendCancel?.(this.context).catch(() => undefined);
  }
}
