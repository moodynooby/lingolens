// @vitest-environment happy-dom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TranslationBatchRequest, TranslationBatchResponse } from '@/core/messaging/contracts';
import { PageTranslationController } from '@/features/page-translation/controller';

const TEST_SETTINGS = {
  sourceLanguage: 'auto',
  targetLanguage: 'en',
  engine: 'google',
} as const;

class ImmediateIntersectionObserver {
  private readonly targets = new Set<Element>();

  constructor(private readonly callback: IntersectionObserverCallback) {}

  observe(target: Element): void {
    this.targets.add(target);
    queueMicrotask(() => {
      if (!this.targets.has(target)) return;
      this.callback(
        [{ target, isIntersecting: true } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      );
    });
  }

  unobserve(target: Element): void {
    this.targets.delete(target);
  }

  disconnect(): void {
    this.targets.clear();
  }

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

function upperCaseBatch(request: TranslationBatchRequest): Promise<TranslationBatchResponse> {
  return Promise.resolve({ ok: true, texts: request.texts.map((text) => text.toUpperCase()) });
}

function createController(
  sendBatch: (
    request: TranslationBatchRequest,
  ) => Promise<TranslationBatchResponse> = upperCaseBatch,
) {
  const controller = new PageTranslationController({
    getSettings: async () => TEST_SETTINGS,
    sendBatch,
  });
  controllers.push(controller);
  return controller;
}

// happy-dom 21 exposes attributes as a proxy whose Object.values() output
// includes undefined entries. domtranslator iterates attributes with
// Object.values, so filter them for this file only; real browsers are fine.
const nativeObjectValues = Object.values;
const controllers: PageTranslationController[] = [];

beforeAll(() => {
  Object.values = ((value: object) =>
    nativeObjectValues(value).filter((entry) => entry !== undefined)) as typeof Object.values;
});

afterAll(() => {
  Object.values = nativeObjectValues;
});

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', ImmediateIntersectionObserver);
  document.body.innerHTML = [
    '<article>',
    '<h1 title="Greeting">Hello</h1>',
    '<p>World</p>',
    '<code>const x = 1</code>',
    '<p data-ll-ui>UI text</p>',
    '<img alt="Cat">',
    '</article>',
  ].join('');
});

afterEach(() => {
  for (const controller of controllers.splice(0)) controller.destroy();
  vi.unstubAllGlobals();
});

describe('PageTranslationController', () => {
  it('translates page text and finishes', async () => {
    const sendBatch = vi.fn(upperCaseBatch);
    const controller = createController(sendBatch);

    const started = await controller.start();
    expect(started.state).toBe('translating');

    await vi.waitFor(() => {
      expect(controller.getStatus().state).toBe('translated');
    });

    expect(sendBatch).toHaveBeenCalledOnce();
    expect(document.querySelector('h1')?.textContent).toBe('HELLO');
    expect(document.querySelector('p')?.textContent).toBe('WORLD');
    expect(document.querySelector('code')?.textContent).toBe('const x = 1');
    expect(document.querySelector('[data-ll-ui]')?.textContent).toBe('UI text');
    // happy-dom reports Attr.nodeValue as null, so attribute translation only
    // runs in a real browser. The filter unit tests cover attribute selection.
    expect(document.querySelector('img')?.getAttribute('alt')).toBe('Cat');

    const status = controller.getStatus();
    expect(status.translatedCount).toBe(2);
    expect(status.pendingCount).toBe(0);
  });

  it('restores the exact original text', async () => {
    const controller = createController();
    await controller.start();
    await vi.waitFor(() => {
      expect(controller.getStatus().state).toBe('translated');
    });

    const restored = controller.restore();

    expect(restored.state).toBe('idle');
    expect(restored.translatedCount).toBe(0);
    expect(document.querySelector('h1')?.textContent).toBe('Hello');
    expect(document.querySelector('p')?.textContent).toBe('World');
    expect(document.querySelector('img')?.getAttribute('alt')).toBe('Cat');
  });

  it('does not duplicate work when start is called twice', async () => {
    const sendBatch = vi.fn(upperCaseBatch);
    const controller = createController(sendBatch);

    await controller.start();
    await controller.start();
    await vi.waitFor(() => {
      expect(controller.getStatus().state).toBe('translated');
    });

    await controller.start();
    expect(sendBatch).toHaveBeenCalledOnce();
    expect(document.querySelector('h1')?.textContent).toBe('HELLO');
  });

  it('records a provider failure and leaves original text in place', async () => {
    const sendBatch = vi.fn(
      async (): Promise<TranslationBatchResponse> => ({
        ok: false,
        error: { code: 'rate_limited', message: 'slow down', retryable: true },
      }),
    );
    const controller = createController(sendBatch);

    await controller.start();
    await vi.waitFor(() => {
      expect(controller.getStatus().state).toBe('error');
    });

    const status = controller.getStatus();
    expect(status.error).toMatchObject({ code: 'rate_limited', retryable: true });
    expect(status.translatedCount).toBe(0);
    expect(document.querySelector('h1')?.textContent).toBe('Hello');
    expect(document.querySelector('p')?.textContent).toBe('World');
  });
});
