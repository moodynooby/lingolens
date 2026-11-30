import { describe, expect, it } from 'vitest';
import { hashText, makeCacheKey } from '@/core/translation/hash';

describe('hashText', () => {
  it('is stable for identical input', async () => {
    expect(await hashText('hello')).toBe(await hashText('hello'));
  });

  it('differs for different input', async () => {
    expect(await hashText('hello')).not.toBe(await hashText('Hello'));
  });

  it('produces a 64 character lowercase hex digest', async () => {
    expect(await hashText('lingolens')).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('makeCacheKey', () => {
  it('includes engine and direction', () => {
    expect(makeCacheKey('google', 'en', 'de', 'abc')).toBe('google|en|de|abc');
  });

  it('does not collide across engines, directions, or text', () => {
    const base = makeCacheKey('google', 'en', 'de', 'abc');
    expect(base).not.toBe(makeCacheKey('yandex', 'en', 'de', 'abc'));
    expect(base).not.toBe(makeCacheKey('google', 'de', 'en', 'abc'));
    expect(base).not.toBe(makeCacheKey('google', 'en', 'de', 'xyz'));
  });
});
