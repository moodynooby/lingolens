import { describe, expect, it, vi } from 'vitest';
import type { TranslationBatchRequest } from '@/core/messaging/contracts';
import type { EngineId } from '@/core/settings/schema';
import type { TranslationEngine } from '@/core/translation/engine';
import { TranslationError } from '@/core/translation/errors';
import { TranslationService } from '@/core/translation/service';

function createFakeEngine(overrides: Partial<TranslationEngine> = {}): TranslationEngine {
  return {
    id: 'google',
    label: 'Fake engine',
    supportsAutoFrom: true,
    translate: vi.fn(async ({ texts }: { texts: string[] }) => ({
      texts: texts.map((text) => `[${text}]`),
    })),
    ...overrides,
  };
}

function createService(...engines: TranslationEngine[]): TranslationService {
  return new TranslationService(
    new Map<EngineId, TranslationEngine>(engines.map((engine) => [engine.id, engine])),
  );
}

function makeRequest(overrides: Partial<TranslationBatchRequest> = {}): TranslationBatchRequest {
  return {
    texts: ['hello'],
    from: 'en',
    to: 'de',
    engine: 'google',
    context: 'test-context',
    ...overrides,
  };
}

describe('TranslationService', () => {
  it('translates through the selected engine', async () => {
    const engine = createFakeEngine();
    const service = createService(engine);

    const response = await service.translate(makeRequest({ texts: ['one', 'two'] }));

    expect(response).toEqual({ ok: true, texts: ['[one]', '[two]'] });
    expect(engine.translate).toHaveBeenCalledWith({
      texts: ['one', 'two'],
      from: 'en',
      to: 'de',
      context: 'test-context',
    });
  });

  it('short-circuits empty batches without calling the engine', async () => {
    const engine = createFakeEngine();
    const service = createService(engine);

    await expect(service.translate(makeRequest({ texts: [] }))).resolves.toEqual({
      ok: true,
      texts: [],
    });
    expect(engine.translate).not.toHaveBeenCalled();
  });

  it('reports unknown engines as engine_unavailable', async () => {
    const service = createService(createFakeEngine());

    const response = await service.translate(makeRequest({ engine: 'yandex' }));

    expect(response).toMatchObject({ ok: false, error: { code: 'engine_unavailable' } });
  });

  it('serializes typed provider failures instead of throwing', async () => {
    const engine = createFakeEngine({
      translate: vi.fn(async () => {
        throw new TranslationError('rate_limited', 'slow down', { retryable: true });
      }),
    });
    const service = createService(engine);

    const response = await service.translate(makeRequest());

    expect(response).toEqual({
      ok: false,
      error: { code: 'rate_limited', message: 'slow down', retryable: true },
    });
  });

  it('classifies captcha failures as rate_limited', async () => {
    const engine = createFakeEngine({
      translate: vi.fn(async () => {
        throw new Error('Captcha required, too many requests');
      }),
    });
    const service = createService(engine);

    const response = await service.translate(makeRequest());

    expect(response).toMatchObject({ ok: false, error: { code: 'rate_limited', retryable: true } });
  });

  it('classifies untyped failures as unknown', async () => {
    const engine = createFakeEngine({
      translate: vi.fn(async () => {
        throw new Error('boom');
      }),
    });
    const service = createService(engine);

    const response = await service.translate(makeRequest());

    expect(response).toEqual({
      ok: false,
      error: { code: 'unknown', message: 'boom', retryable: false },
    });
  });

  it('rejects mismatched engine output as invalid_response', async () => {
    const engine = createFakeEngine({
      translate: vi.fn(async () => ({ texts: ['only one'] })),
    });
    const service = createService(engine);

    const response = await service.translate(makeRequest({ texts: ['a', 'b'] }));

    expect(response).toMatchObject({ ok: false, error: { code: 'invalid_response' } });
  });

  it('rejects malformed requests as invalid_response', async () => {
    const service = createService(createFakeEngine());

    const response = await service.translate(
      makeRequest({ texts: ['ok', 42 as unknown as string] }),
    );

    expect(response).toMatchObject({ ok: false, error: { code: 'invalid_response' } });
  });

  it('cancels every engine for a context', async () => {
    const googleCancel = vi.fn(async () => {});
    const yandexCancel = vi.fn(async () => {});
    const service = createService(
      createFakeEngine({ cancel: googleCancel }),
      createFakeEngine({ id: 'yandex', cancel: yandexCancel }),
    );

    await service.cancel('ctx-1');

    expect(googleCancel).toHaveBeenCalledWith('ctx-1');
    expect(yandexCancel).toHaveBeenCalledWith('ctx-1');
  });

  it('clears the cache of one engine', async () => {
    const clearCache = vi.fn(async () => {});
    const service = createService(createFakeEngine({ clearCache }));

    await service.clearCache('google');

    expect(clearCache).toHaveBeenCalledOnce();
  });
});
