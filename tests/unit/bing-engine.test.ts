import { describe, expect, it, vi } from 'vitest';
import { chunkText, createBingEngine } from '@/core/translation/engines/bing';

const TOKEN_HTML =
  '<script>_G.IG:"ABC123";var params_AbusePreventionHelper = [1796049404735,"token-abc",3600000];</script>';

interface Call {
  url: string;
  init?: RequestInit;
}

const isBootstrap = (call: Call) => call.url === 'https://www.bing.com/translator';

function fakeFetch(handler: (call: Call) => Promise<Response>) {
  return vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
    handler({ url: String(input), init }),
  ) as unknown as typeof fetch;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const html = (body: string) =>
  new Response(body, { status: 200, headers: { 'content-type': 'text/html' } });
const translated = (text: string, detected = 'en') =>
  json([{ translations: [{ text, to: 'de' }], detectedLanguage: { language: detected } }]);
const bodyOf = (call: Call) => new URLSearchParams(call.init?.body as URLSearchParams);

function memoryCache() {
  const store = new Map<string, string>();
  return {
    async get(_text: string, from: string, to: string) {
      return store.get(`${from}|${to}|${_text}`) ?? null;
    },
    async set(_text: string, value: string, from: string, to: string) {
      store.set(`${from}|${to}|${_text}`, value);
    },
    async clear() {
      store.clear();
    },
  };
}

describe('chunkText', () => {
  it('returns no chunks for blank input and one for short input', () => {
    expect(chunkText('   ')).toEqual([]);
    expect(chunkText('Hello world')).toEqual(['Hello world']);
  });

  it('splits on word boundaries and hard-splits oversized words', () => {
    expect(chunkText('aaaaa bbbbb', 5)).toEqual(['aaaaa', 'bbbbb']);
    expect(chunkText('abcdefghij', 4)).toEqual(['abcd', 'efgh', 'ij']);
    expect(chunkText('one two three', 7)).toEqual(['one two', 'three']);
  });
});

describe('createBingEngine', () => {
  it('bootstraps once and posts one text per request', async () => {
    const calls: Call[] = [];
    const engine = createBingEngine({
      cache: memoryCache(),
      fetch: fakeFetch(async (call) => {
        calls.push(call);
        return isBootstrap(call) ? html(TOKEN_HTML) : translated('Hallo');
      }),
    });

    const result = await engine.translate({ texts: ['Hello', 'Hi'], from: 'en', to: 'de' });

    expect(result.texts).toEqual(['Hallo', 'Hallo']);
    expect(calls.filter(isBootstrap)).toHaveLength(1);

    const posts = calls.filter((call) => !isBootstrap(call));
    expect(posts).toHaveLength(2);
    const post = posts[0];
    if (!post) throw new Error('expected a translate request');
    expect(post.url).toContain('ttranslatev3');
    expect(post.url).toContain('IG=ABC123');
    expect(post.init?.method).toBe('POST');

    const body = bodyOf(post);
    expect(body.get('fromLang')).toBe('en');
    expect(body.get('to')).toBe('de');
    expect(body.get('text')).toBe('Hello');
    expect(body.get('token')).toBe('token-abc');
    expect(body.get('key')).toBe('1796049404735');
  });

  it('refreshes the bootstrap once when Bing answers 205', async () => {
    let posts = 0;
    const engine = createBingEngine({
      cache: memoryCache(),
      fetch: fakeFetch(async (call) => {
        if (isBootstrap(call)) return html(TOKEN_HTML);
        posts += 1;
        return posts === 1 ? json({ statusCode: 205 }) : translated('Hallo');
      }),
    });

    const result = await engine.translate({ texts: ['Hello'], from: 'en', to: 'de' });

    expect(result.texts).toEqual(['Hallo']);
    expect(posts).toBe(2);
  });

  it('gives up after a second 205 and reports engine_unavailable', async () => {
    const engine = createBingEngine({
      cache: memoryCache(),
      fetch: fakeFetch(async (call) =>
        isBootstrap(call) ? html(TOKEN_HTML) : json({ statusCode: 205 }),
      ),
    });

    await expect(
      engine.translate({ texts: ['Hello'], from: 'en', to: 'de' }),
    ).rejects.toMatchObject({
      code: 'engine_unavailable',
    });
  });

  it('maps a 400 to unsupported_language', async () => {
    const engine = createBingEngine({
      cache: memoryCache(),
      fetch: fakeFetch(async (call) =>
        isBootstrap(call) ? html(TOKEN_HTML) : json({ statusCode: 400 }),
      ),
    });

    await expect(
      engine.translate({ texts: ['Hello'], from: 'en', to: 'zz' }),
    ).rejects.toMatchObject({
      code: 'unsupported_language',
    });
  });

  it('reports engine_unavailable when the bootstrap markup changes', async () => {
    const engine = createBingEngine({
      cache: memoryCache(),
      fetch: fakeFetch(async () => html('<html>no translator here</html>')),
    });

    await expect(
      engine.translate({ texts: ['Hello'], from: 'en', to: 'de' }),
    ).rejects.toMatchObject({
      code: 'engine_unavailable',
    });
  });

  it('rate limits the bootstrap page', async () => {
    const engine = createBingEngine({
      cache: memoryCache(),
      fetch: fakeFetch(async () => new Response('', { status: 429 })),
    });

    await expect(
      engine.translate({ texts: ['Hello'], from: 'en', to: 'de' }),
    ).rejects.toMatchObject({
      code: 'rate_limited',
    });
  });

  it('chunks long text, keeps every request under the limit, and joins the pieces', async () => {
    const texts: string[] = [];
    const engine = createBingEngine({
      cache: memoryCache(),
      fetch: fakeFetch(async (call) => {
        if (isBootstrap(call)) return html(TOKEN_HTML);
        const body = bodyOf(call);
        const text = body.get('text') ?? '';
        texts.push(text);
        return translated(`part-${texts.length}`);
      }),
    });

    const result = await engine.translate({
      texts: [Array.from({ length: 300 }, () => 'word').join(' ')],
      from: 'en',
      to: 'de',
    });

    expect(texts).toHaveLength(2);
    expect(texts.every((text) => text.length <= 1000)).toBe(true);
    expect(result.texts).toEqual(['part-1 part-2']);
  });

  it('uses auto-detect and surfaces the detected language', async () => {
    let fromLang: string | null = null;
    const engine = createBingEngine({
      cache: memoryCache(),
      fetch: fakeFetch(async (call) => {
        if (isBootstrap(call)) return html(TOKEN_HTML);
        fromLang = bodyOf(call).get('fromLang');
        return translated('Hallo', 'fr');
      }),
    });

    const result = await engine.translate({ texts: ['Bonjour'], from: 'auto', to: 'de' });

    expect(fromLang).toBe('auto-detect');
    expect(result.detectedSourceLanguage).toBe('fr');
  });

  it('serves cache hits without touching the network', async () => {
    const fetch = vi.fn();
    const engine = createBingEngine({
      cache: {
        async get() {
          return 'Hallo';
        },
        async set() {},
        async clear() {},
      },
      fetch: fetch as unknown as typeof fetch,
    });

    const result = await engine.translate({ texts: ['Hello'], from: 'en', to: 'de' });

    expect(result.texts).toEqual(['Hallo']);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('returns empty strings unchanged without a request', async () => {
    const fetch = vi.fn();
    const engine = createBingEngine({
      cache: memoryCache(),
      fetch: fetch as unknown as typeof fetch,
    });

    const result = await engine.translate({ texts: ['', '   '], from: 'en', to: 'de' });

    expect(result.texts).toEqual(['', '   ']);
    expect(fetch).not.toHaveBeenCalled();
  });
});
