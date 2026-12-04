import { describe, expect, it, vi } from 'vitest';
import { TranslationError } from '@/core/translation/errors';
import { withTimeout } from '@/core/translation/timeout';

describe('withTimeout', () => {
  it('resolves with the wrapped value when it settles in time', async () => {
    await expect(withTimeout(Promise.resolve('ok'), 1000, () => new Error('late'))).resolves.toBe(
      'ok',
    );
  });

  it('rejects with the factory error once the budget expires', async () => {
    vi.useFakeTimers();
    try {
      const guarded = withTimeout(
        new Promise<string>(() => {}),
        50,
        () => new TranslationError('network', 'timed out'),
      );
      const expectation = expect(guarded).rejects.toThrow('timed out');
      await vi.advanceTimersByTimeAsync(51);
      await expectation;
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not leave an unhandled rejection when the source settles after the timeout', async () => {
    vi.useFakeTimers();
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      let rejectSource: (error: Error) => void = () => {};
      const source = new Promise<string>((_, reject) => {
        rejectSource = reject;
      });
      const guarded = withTimeout(source, 20, () => new TranslationError('network', 'slow'));
      const expectation = expect(guarded).rejects.toThrow('slow');
      await vi.advanceTimersByTimeAsync(21);
      await expectation;

      rejectSource(new Error('provider failed late'));
      await Promise.resolve();
      await Promise.resolve();
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
      vi.useRealTimers();
    }
  });
});
