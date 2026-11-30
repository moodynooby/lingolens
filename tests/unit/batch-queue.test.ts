import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BatchQueue } from '@/core/translation/batch-queue';
import { TranslationError } from '@/core/translation/errors';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('BatchQueue', () => {
  it('flushes one batch after the delay', async () => {
    const calls: string[][] = [];
    const queue = new BatchQueue({
      flushDelayMs: 40,
      translate: async (texts) => {
        calls.push(texts);
        return texts.map((text) => text.toUpperCase());
      },
    });

    const result = queue.push('hello');
    expect(calls).toEqual([]);

    await vi.advanceTimersByTimeAsync(40);

    await expect(result).resolves.toBe('HELLO');
    expect(calls).toEqual([['hello']]);
  });

  it('flushes immediately when maxBatchSize is reached', async () => {
    const calls: string[][] = [];
    const queue = new BatchQueue({
      maxBatchSize: 2,
      flushDelayMs: 1000,
      translate: async (texts) => {
        calls.push(texts);
        return texts.map((text) => text.toUpperCase());
      },
    });

    const first = queue.push('a');
    const second = queue.push('b');
    await vi.advanceTimersByTimeAsync(0);

    expect(calls).toEqual([['a', 'b']]);
    await expect(first).resolves.toBe('A');
    await expect(second).resolves.toBe('B');
  });

  it('deduplicates identical texts within one window', async () => {
    const calls: string[][] = [];
    const queue = new BatchQueue({
      flushDelayMs: 20,
      translate: async (texts) => {
        calls.push(texts);
        return texts.map((text) => `T:${text}`);
      },
    });

    const first = queue.push('same');
    const second = queue.push('same');
    await vi.advanceTimersByTimeAsync(20);

    expect(calls).toEqual([['same']]);
    await expect(first).resolves.toBe('T:same');
    await expect(second).resolves.toBe('T:same');
  });

  it('keeps results aligned with request order', async () => {
    const queue = new BatchQueue({
      flushDelayMs: 10,
      translate: async (texts) => texts.map((text) => `[${text}]`),
    });

    const first = queue.push('one');
    const second = queue.push('two');
    const third = queue.push('three');
    await vi.advanceTimersByTimeAsync(10);

    await expect(first).resolves.toBe('[one]');
    await expect(second).resolves.toBe('[two]');
    await expect(third).resolves.toBe('[three]');
  });

  it('rejects every waiter when the batch fails', async () => {
    const queue = new BatchQueue({
      flushDelayMs: 10,
      translate: async () => {
        throw new Error('boom');
      },
    });

    const settled = Promise.allSettled([queue.push('x'), queue.push('y')]);
    await vi.advanceTimersByTimeAsync(10);

    const results = await settled;
    expect(results.every((result) => result.status === 'rejected')).toBe(true);
    expect((results[0] as PromiseRejectedResult).reason).toBeInstanceOf(Error);
  });

  it('rejects when the translator returns a mismatched count', async () => {
    const queue = new BatchQueue({
      flushDelayMs: 10,
      translate: async () => [],
    });

    const error = queue.push('x').catch((reason: unknown) => reason);
    await vi.advanceTimersByTimeAsync(10);

    const reason = await error;
    expect(reason).toBeInstanceOf(TranslationError);
    expect((reason as TranslationError).code).toBe('invalid_response');
  });

  it('clear() rejects pending callers and cancels the timer', async () => {
    const calls: string[][] = [];
    const queue = new BatchQueue({
      flushDelayMs: 50,
      translate: async (texts) => {
        calls.push(texts);
        return texts;
      },
    });

    const pending = queue.push('later').catch((reason: unknown) => reason);
    queue.clear();

    expect(queue.size).toBe(0);
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toEqual([]);

    const reason = await pending;
    expect(reason).toBeInstanceOf(TranslationError);
    expect((reason as TranslationError).code).toBe('aborted');
  });

  it('clear() uses the provided reason', async () => {
    const queue = new BatchQueue({
      flushDelayMs: 50,
      translate: async (texts) => texts,
    });

    const pending = queue.push('x').catch((reason: unknown) => reason);
    queue.clear(new Error('page restored'));

    await expect(pending).resolves.toBeInstanceOf(Error);
    await expect(pending).resolves.toHaveProperty('message', 'page restored');
  });
});
