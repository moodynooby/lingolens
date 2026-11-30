import { TranslationError } from './errors';

export interface BatchQueueOptions {
  /** Flush as soon as this many texts are queued. */
  maxBatchSize?: number;
  /** Flush this long after the first queued text. */
  flushDelayMs?: number;
  translate: (texts: string[]) => Promise<string[]>;
}

interface Waiter {
  resolve(value: string): void;
  reject(error: unknown): void;
  settled: boolean;
}

const DEFAULT_MAX_BATCH_SIZE = 50;
const DEFAULT_FLUSH_DELAY_MS = 40;

/**
 * Coalesces single-text translation requests into provider-sized batches.
 *
 * A flush happens when `maxBatchSize` texts are queued or after
 * `flushDelayMs`, whichever comes first. Identical texts queued in the same
 * window share one provider call and one result.
 */
export class BatchQueue {
  private readonly maxBatchSize: number;
  private readonly flushDelayMs: number;
  private readonly translate: BatchQueueOptions['translate'];
  private readonly pending: string[] = [];
  private readonly waiters = new Map<string, Waiter[]>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: BatchQueueOptions) {
    this.translate = options.translate;
    this.maxBatchSize = Math.max(1, Math.floor(options.maxBatchSize ?? DEFAULT_MAX_BATCH_SIZE));
    this.flushDelayMs = Math.max(0, Math.floor(options.flushDelayMs ?? DEFAULT_FLUSH_DELAY_MS));
  }

  get size(): number {
    return this.pending.length;
  }

  push(text: string): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const waiter: Waiter = { resolve, reject, settled: false };
      const queued = this.waiters.get(text);

      if (queued) {
        queued.push(waiter);
        return;
      }

      this.waiters.set(text, [waiter]);
      this.pending.push(text);

      if (this.pending.length >= this.maxBatchSize) {
        void this.flush();
        return;
      }

      this.scheduleFlush();
    });
  }

  /** Send everything queued right now, in one batch. */
  async flush(): Promise<void> {
    this.clearTimer();
    if (this.pending.length === 0) return;

    const texts = this.pending.splice(0, this.maxBatchSize);
    const waiters = texts.map((text) => this.waiters.get(text) ?? []);
    for (const text of texts) this.waiters.delete(text);

    try {
      const translated = await this.translate(texts);

      if (!Array.isArray(translated) || translated.length !== texts.length) {
        throw new TranslationError(
          'invalid_response',
          `Translator returned ${translated?.length ?? 0} results for ${texts.length} texts`,
        );
      }

      texts.forEach((text, index) => {
        const value = translated[index];
        const output = typeof value === 'string' ? value : text;
        for (const waiter of waiters[index] ?? []) {
          this.settle(waiter, () => waiter.resolve(output));
        }
      });
    } catch (error) {
      for (const group of waiters) {
        for (const waiter of group) {
          this.settle(waiter, () => waiter.reject(error));
        }
      }
    } finally {
      if (this.pending.length > 0) this.scheduleFlush();
    }
  }

  /** Reject every queued caller and drop the pending batch. */
  clear(reason: Error = new TranslationError('aborted', 'Batch queue cleared')): void {
    this.clearTimer();

    const groups = [...this.waiters.values()];
    this.waiters.clear();
    this.pending.length = 0;

    for (const group of groups) {
      for (const waiter of group) this.settle(waiter, () => waiter.reject(reason));
    }
  }

  private settle(waiter: Waiter, action: () => void): void {
    if (waiter.settled) return;
    waiter.settled = true;
    action();
  }

  private scheduleFlush(): void {
    if (this.timer !== null) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.flushDelayMs);
  }

  private clearTimer(): void {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
  }
}
