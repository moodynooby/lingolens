// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentScriptContext } from 'wxt/utils/content-script-context';
import { createShadowRootUi } from 'wxt/utils/content-script-ui/shadow-root';
import type { TranslationBatchRequest, TranslationBatchResponse } from '@/core/messaging/contracts';
import {
  SelectionTranslationController,
  type SelectionTranslationControllerOptions,
  type SelectionTranslationSettings,
} from '@/features/selection-translation/controller';

vi.mock('#i18n', () => ({ i18n: { t: (key: string) => key } }));

const uiMock = vi.hoisted(() => ({ mount: vi.fn(), remove: vi.fn() }));

vi.mock('../../src/features/selection-translation/Popover.svelte', () => ({ default: {} }));

vi.mock('wxt/utils/content-script-ui/shadow-root', () => ({
  createShadowRootUi: vi.fn(async () => ({
    mount: uiMock.mount,
    remove: uiMock.remove,
    shadowHost: document.createElement('div'),
    uiContainer: document.createElement('div'),
  })),
}));

const SETTINGS: SelectionTranslationSettings = {
  sourceLanguage: 'auto',
  targetLanguage: 'en',
  engine: 'google',
  selectionTranslation: true,
  theme: 'system',
};

const controllers: SelectionTranslationController[] = [];
const createUi = vi.mocked(createShadowRootUi);

function createController(
  overrides: Partial<SelectionTranslationControllerOptions> = {},
): SelectionTranslationController {
  const controller = new SelectionTranslationController({
    getSettings: async () => SETTINGS,
    sendBatch: async () => ({ ok: true, texts: ['Translated'] }),
    ...overrides,
  });
  controller.init(new ContentScriptContext('selection-test'));
  controllers.push(controller);
  return controller;
}

function deferredBatch() {
  const pending: Array<{
    request: TranslationBatchRequest;
    resolve: (response: TranslationBatchResponse) => void;
  }> = [];

  const sendBatch = vi.fn((request: TranslationBatchRequest) => {
    return new Promise<TranslationBatchResponse>((resolve) => {
      pending.push({ request, resolve });
    });
  });

  return { pending, sendBatch };
}

beforeEach(() => {
  uiMock.mount.mockClear();
  uiMock.remove.mockClear();
  createUi.mockClear();
});

afterEach(() => {
  for (const controller of controllers.splice(0)) controller.destroy();
});

describe('SelectionTranslationController', () => {
  it('shows loading and then the translation', async () => {
    const { pending, sendBatch } = deferredBatch();
    const controller = createController({ sendBatch });

    const result = controller.showAt({ left: 20, top: 30, width: 80, height: 16 }, 'Hello world');

    await vi.waitFor(() => expect(pending).toHaveLength(1));
    expect(controller.getState()).toMatchObject({
      visible: true,
      original: 'Hello world',
      loading: true,
      error: '',
    });
    expect(pending[0]?.request).toMatchObject({
      texts: ['Hello world'],
      from: 'auto',
      to: 'en',
      engine: 'google',
    });

    pending[0]?.resolve({ ok: true, texts: ['Bonjour le monde'] });

    await expect(result).resolves.toEqual({
      ok: true,
      original: 'Hello world',
      translation: 'Bonjour le monde',
    });
    expect(controller.getState()).toMatchObject({
      visible: true,
      loading: false,
      translation: 'Bonjour le monde',
    });
    expect(createUi).toHaveBeenCalledTimes(1);
    expect(createUi).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ name: 'lingolens-selection-popover', position: 'overlay' }),
    );
  });

  it('shows a failed batch as an error', async () => {
    const controller = createController({
      sendBatch: async () => ({
        ok: false,
        error: { code: 'network', message: 'Network unavailable.' },
      }),
    });

    await expect(controller.showAt(null, 'Hello world')).resolves.toEqual({
      ok: false,
      error: { code: 'network', message: 'Network unavailable.' },
    });
    expect(controller.getState()).toMatchObject({
      visible: true,
      loading: false,
      error: 'Network unavailable.',
    });
  });

  it('ignores a response that was superseded by a newer selection', async () => {
    const { pending, sendBatch } = deferredBatch();
    const controller = createController({ sendBatch });

    const first = controller.showAt({ left: 10, top: 10, width: 40, height: 10 }, 'First text');
    await vi.waitFor(() => expect(pending).toHaveLength(1));

    const second = controller.showAt({ left: 10, top: 10, width: 40, height: 10 }, 'Second text');
    await vi.waitFor(() => expect(pending).toHaveLength(2));

    pending[1]?.resolve({ ok: true, texts: ['Second translation'] });
    await expect(second).resolves.toMatchObject({ ok: true, translation: 'Second translation' });

    pending[0]?.resolve({ ok: true, texts: ['First translation'] });
    await expect(first).resolves.toMatchObject({ ok: false, error: { code: 'aborted' } });
    expect(controller.getState().translation).toBe('Second translation');
  });

  it('shows a friendly error for selections above the length limit', async () => {
    const controller = createController();

    const result = await controller.showAt(null, 'a'.repeat(1501));

    expect(result.ok).toBe(false);
    expect(controller.getState()).toMatchObject({ visible: true, loading: false });
    expect(controller.getState().error.length).toBeGreaterThan(0);
  });

  it('does not show the popover for empty selections', async () => {
    const controller = createController();

    const result = await controller.showAt(null, '   ');

    expect(result.ok).toBe(false);
    expect(controller.getState()).toMatchObject({ visible: true, loading: false });
    expect(controller.getState().error.length).toBeGreaterThan(0);
  });

  it('reuses one shadow-root UI across shows and removes it on destroy', async () => {
    const controller = createController();

    await controller.showAt({ left: 10, top: 10, width: 40, height: 10 }, 'Hello world');
    await controller.showAt({ left: 20, top: 20, width: 40, height: 10 }, 'Another text');

    expect(createUi).toHaveBeenCalledTimes(1);
    expect(uiMock.mount).toHaveBeenCalledTimes(1);

    controller.destroy();
    expect(uiMock.remove).toHaveBeenCalledTimes(1);
  });
});
