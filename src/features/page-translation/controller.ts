import {
  DOMTranslator,
  IntersectionScheduler,
  NodesTranslator,
  PersistentDOMTranslator,
} from 'domtranslator';
import type {
  PageStatus,
  TranslationBatchRequest,
  TranslationBatchResponse,
  TranslationErrorPayload,
} from '@/core/messaging/contracts';
import { defaultSettings, type Settings } from '@/core/settings/schema';
import { toErrorPayload } from '@/core/translation/errors';
import { BatchClient } from './batch-client';
import { createPageFilter } from './filters';
import { idleStatus, withCounts } from './status';

type ControllerSettings = Pick<Settings, 'sourceLanguage' | 'targetLanguage' | 'engine'>;

export interface PageTranslationControllerOptions {
  getSettings: () => Promise<ControllerSettings>;
  sendBatch: (request: TranslationBatchRequest) => Promise<TranslationBatchResponse>;
  /** Optional: abort background work for a run that is being torn down. */
  sendCancel?: (context: string) => Promise<unknown>;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
}

/** Wait this long after the last node settles before calling the page done. */
const FINISH_DELAY_MS = 150;

function createContextId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/**
 * Owns one page translation run: DOM traversal, batching, progress, restore.
 *
 * The controller is deliberately framework-free and lives in the content
 * script. It never contacts a provider; every node goes through `sendBatch`.
 */
export class PageTranslationController {
  private readonly getSettings: PageTranslationControllerOptions['getSettings'];
  private readonly sendBatch: PageTranslationControllerOptions['sendBatch'];
  private readonly sendCancel: PageTranslationControllerOptions['sendCancel'];
  private readonly setTimer: NonNullable<PageTranslationControllerOptions['setTimer']>;
  private readonly clearTimer: NonNullable<PageTranslationControllerOptions['clearTimer']>;

  private base: Pick<Settings, 'engine' | 'targetLanguage'> = defaultSettings;
  private status: PageStatus = idleStatus(defaultSettings);
  private translated = 0;
  private pending = 0;
  private error: TranslationErrorPayload | undefined;
  private batchClient: BatchClient | null = null;
  private persistent: PersistentDOMTranslator | null = null;
  private root: Element | null = null;
  private finishTimer: ReturnType<typeof setTimeout> | null = null;
  /** Invalidates callbacks that outlive a restore or a new run. */
  private generation = 0;

  constructor(options: PageTranslationControllerOptions) {
    this.getSettings = options.getSettings;
    this.sendBatch = options.sendBatch;
    this.sendCancel = options.sendCancel;
    this.setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = options.clearTimer ?? ((id) => clearTimeout(id));
  }

  async start(): Promise<PageStatus> {
    if (this.isActive()) return this.getStatus();

    // A failed run may still hold a partially observed tree; reset before retrying.
    if (this.status.state === 'error') this.teardown();

    let settings: ControllerSettings;
    try {
      settings = await this.getSettings();
    } catch (error) {
      this.error = toErrorPayload(error);
      this.status = { ...this.status, state: 'error' };
      this.publish();
      return this.getStatus();
    }

    // Two rapid clicks both await settings; only the first one may start a run.
    if (this.isActive()) return this.getStatus();

    const root = document.body;
    if (!root) {
      this.base = settings;
      this.status = {
        ...idleStatus(settings),
        state: 'error',
        error: {
          code: 'invalid_response',
          message: 'This page has no body to translate.',
        },
      };
      return this.getStatus();
    }

    this.base = settings;
    this.error = undefined;
    this.translated = 0;
    this.pending = 0;
    this.status = { ...idleStatus(settings), state: 'translating' };
    this.generation += 1;
    const generation = this.generation;

    const client = new BatchClient({
      from: settings.sourceLanguage,
      to: settings.targetLanguage,
      engine: settings.engine,
      context: `page:${createContextId()}`,
      send: this.sendBatch,
      ...(this.sendCancel ? { sendCancel: this.sendCancel } : {}),
    });
    this.batchClient = client;
    this.root = root;

    const nodesTranslator = new NodesTranslator(async (text) => {
      if (generation !== this.generation) return text;

      this.cancelFinishTimer();
      this.pending += 1;
      this.publish();

      try {
        const translated = await client.translate(text);
        if (generation !== this.generation) return text;

        this.translated += 1;
        this.pending = Math.max(0, this.pending - 1);
        this.publish();
        this.maybeFinish();
        return translated;
      } catch (error) {
        if (generation !== this.generation) return text;

        this.pending = Math.max(0, this.pending - 1);
        this.recordError(error);
        this.maybeFinish();
        // Never throw into domtranslator: one failed node must not break the page.
        return text;
      }
    });

    const domTranslator = new DOMTranslator(nodesTranslator, {
      filter: createPageFilter(),
      scheduler: new IntersectionScheduler({ rootMargin: '200px' }),
    });

    const persistent = new PersistentDOMTranslator(domTranslator);
    this.persistent = persistent;
    this.publish();

    try {
      persistent.translate(root);
    } catch (error) {
      // A traversal can fail after some nodes were already rewritten. Undo
      // those before dropping the observer so a retry starts from clean text.
      try {
        persistent.restore(root);
      } catch {
        // The observer may not have attached before the failure.
      }
      this.persistent = null;
      this.root = null;
      this.batchClient = null;
      client.destroy();
      this.generation += 1;
      this.recordError(error);
      this.status = { ...this.status, state: 'error' };
      this.publish();
      return this.getStatus();
    }

    this.publish();
    // Covers pages with no translatable text at all.
    this.maybeFinish();
    return this.getStatus();
  }

  restore(): PageStatus {
    this.generation += 1;
    this.teardown();
    this.status = idleStatus(this.base);
    return this.getStatus();
  }

  getStatus(): PageStatus {
    return {
      ...this.status,
      ...(this.status.error ? { error: { ...this.status.error } } : {}),
    };
  }

  destroy(): void {
    this.generation += 1;
    this.teardown();
    this.status = idleStatus(this.base);
  }

  private teardown(): void {
    this.cancelFinishTimer();

    if (this.persistent && this.root) {
      try {
        this.persistent.restore(this.root);
      } catch {
        // The root may already be detached by a SPA; nothing left to restore.
      }
    }

    this.persistent = null;
    this.root = null;
    this.batchClient?.destroy();
    this.batchClient = null;
    this.translated = 0;
    this.pending = 0;
    this.error = undefined;
  }

  private isActive(): boolean {
    return this.status.state === 'translating' || this.status.state === 'translated';
  }

  private publish(): void {
    const next = withCounts(
      {
        ...this.status,
        engine: this.base.engine,
        targetLanguage: this.base.targetLanguage,
      },
      this.translated,
      this.pending,
    );

    if (this.error) next.error = this.error;
    else delete next.error;

    this.status = next;
  }

  private recordError(error: unknown): void {
    this.error = toErrorPayload(error);
    this.publish();
  }

  private maybeFinish(): void {
    if (this.status.state !== 'translating' || this.pending > 0 || this.finishTimer !== null) {
      return;
    }

    this.finishTimer = this.setTimer(() => {
      this.finishTimer = null;
      if (this.status.state !== 'translating' || this.pending > 0) return;

      this.status = {
        ...this.status,
        state: this.translated === 0 && this.error ? 'error' : 'translated',
      };
      this.publish();
    }, FINISH_DELAY_MS);
  }

  private cancelFinishTimer(): void {
    if (this.finishTimer === null) return;
    this.clearTimer(this.finishTimer);
    this.finishTimer = null;
  }
}
