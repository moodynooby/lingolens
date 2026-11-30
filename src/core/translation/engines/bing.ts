import { IdbTranslationCache } from '@/core/translation/cache';
import type { TranslationEngine, TranslationRequest } from '@/core/translation/engine';
import { classifyProviderError, TranslationError } from '@/core/translation/errors';
import { withTimeout } from '@/core/translation/timeout';

const BING_PAGE_URL = 'https://www.bing.com/translator';
const BING_TRANSLATE_URL = 'https://www.bing.com/ttranslatev3';
const BING_IID = 'translator.5028.1';

/** Bing's web endpoint rejects text longer than about 1,000 characters. */
export const BING_MAX_CHARS = 1000;

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_CONCURRENCY = 4;
/** The bootstrap advertises a 1 h token; refresh well before it expires. */
const DEFAULT_TOKEN_TTL_MS = 55 * 60 * 1000;

export interface BingCache {
  get(text: string, from: string, to: string): Promise<string | null>;
  set(text: string, translated: string, from: string, to: string): Promise<void>;
  clear(): Promise<void>;
}

export interface BingEngineOptions {
  cache?: BingCache;
  fetch?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
  concurrency?: number;
  tokenTtlMs?: number;
}

interface BingSession {
  ig: string;
  key: string;
  token: string;
  expiresAt: number;
}

interface BingTranslation {
  text: string;
  detectedSourceLanguage?: string;
}

/**
 * Split text into provider-sized chunks on word boundaries.
 *
 * The Bing endpoint is single-text and caps around 1,000 characters, so longer
 * text nodes are translated chunk by chunk and joined back with single spaces.
 */
export function chunkText(text: string, maxChars = BING_MAX_CHARS): string[] {
  const trimmed = text.trim();
  if (trimmed.length === 0) return [];
  if (trimmed.length <= maxChars) return [trimmed];

  const chunks: string[] = [];
  let current = '';

  for (const word of trimmed.split(/\s+/)) {
    if (word.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      for (let index = 0; index < word.length; index += maxChars) {
        chunks.push(word.slice(index, index + maxChars));
      }
      continue;
    }

    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxChars) {
      chunks.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

function parseSession(html: string): Pick<BingSession, 'ig' | 'key' | 'token'> {
  const ig = html.match(/IG:["']([^"']+)["']/)?.[1];
  const bootstrap = html.match(/params_AbusePreventionHelper\s*=\s*\[(\d+),"([^"]+)"/);
  const [, key, token] = bootstrap ?? [];

  if (!ig || !key || !token) {
    throw new TranslationError('engine_unavailable', 'Bing translator bootstrap changed');
  }

  return { ig, key, token };
}

function asFailure(value: unknown): { statusCode: number } | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const statusCode = (value as { statusCode?: unknown }).statusCode;
  return typeof statusCode === 'number' ? { statusCode } : null;
}

function readTranslation(payload: unknown): BingTranslation {
  const entry = Array.isArray(payload) ? payload[0] : undefined;
  const text = (entry as { translations?: Array<{ text?: unknown }> } | undefined)
    ?.translations?.[0]?.text;

  if (typeof text !== 'string') {
    throw new TranslationError('invalid_response', 'Bing response did not contain a translation');
  }

  const detected = (entry as { detectedLanguage?: { language?: unknown } } | undefined)
    ?.detectedLanguage?.language;

  return {
    text,
    detectedSourceLanguage: typeof detected === 'string' ? detected : undefined,
  };
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;

  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      const item = items[index];
      if (item === undefined) return;
      results[index] = await task(item);
    }
  });

  await Promise.all(workers);
  return results;
}

/**
 * Keyless Bing adapter.
 *
 * Bing has no public keyless JSON API. This uses the same web endpoint the
 * translator page calls: scrape the bootstrap token, then POST one text per
 * request. It is unofficial and may break without notice, which is why it is
 * labelled as such in the UI rather than silently trusted.
 */
export function createBingEngine(options: BingEngineOptions = {}): TranslationEngine {
  const doFetch = options.fetch ?? fetch;
  const cache: BingCache = options.cache ?? new IdbTranslationCache('bing');
  const now = options.now ?? Date.now;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const concurrency = Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY);
  const tokenTtlMs = options.tokenTtlMs ?? DEFAULT_TOKEN_TTL_MS;

  let session: BingSession | null = null;
  // Concurrent texts on a cold start must share one bootstrap fetch.
  let pending: Promise<BingSession> | null = null;

  const request = (url: string, init: RequestInit, label: string): Promise<Response> =>
    withTimeout(
      doFetch(url, init),
      timeoutMs,
      () =>
        new TranslationError('network', `${label} timed out after ${timeoutMs}ms`, {
          retryable: true,
        }),
    );

  async function loadSession(): Promise<BingSession> {
    const page = await request(BING_PAGE_URL, { headers: { accept: 'text/html' } }, 'Bing page');
    if (page.status === 429) {
      throw new TranslationError('rate_limited', 'Bing rate limited the translator page', {
        retryable: true,
      });
    }
    if (!page.ok) {
      throw new TranslationError(
        'engine_unavailable',
        `Bing translator page returned ${page.status}`,
        {
          retryable: page.status >= 500,
        },
      );
    }

    session = { ...parseSession(await page.text()), expiresAt: now() + tokenTtlMs };
    return session;
  }

  async function getSession(force: boolean): Promise<BingSession> {
    if (!force && session && now() < session.expiresAt) return session;
    if (!force && pending) return pending;

    if (force) session = null;
    const load = loadSession();
    pending = load;

    try {
      return await load;
    } finally {
      if (pending === load) pending = null;
    }
  }

  async function translateChunk(
    text: string,
    from: string,
    to: string,
    attempt: number,
  ): Promise<BingTranslation> {
    const current = await getSession(attempt > 0);
    const url = `${BING_TRANSLATE_URL}?isVertical=1&&IG=${encodeURIComponent(current.ig)}&IID=${encodeURIComponent(BING_IID)}`;
    const body = new URLSearchParams({
      fromLang: from === 'auto' ? 'auto-detect' : from,
      to,
      text,
      token: current.token,
      key: current.key,
    });

    const response = await request(
      url,
      {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
      },
      'Bing translate',
    );

    if (response.status === 429) {
      throw new TranslationError('rate_limited', 'Bing rate limited the translation', {
        retryable: true,
      });
    }
    if (!response.ok) {
      throw new TranslationError(
        'engine_unavailable',
        `Bing translate returned ${response.status}`,
        {
          retryable: response.status >= 500,
        },
      );
    }

    const raw = await response.text();
    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      throw new TranslationError('invalid_response', 'Bing returned a non-JSON response');
    }

    const failure = asFailure(payload);
    if (failure) {
      // 205 means the bootstrap token went stale; refresh once and retry.
      if (failure.statusCode === 205 && attempt === 0) {
        session = null;
        return translateChunk(text, from, to, 1);
      }
      if (failure.statusCode === 400) {
        throw new TranslationError(
          'unsupported_language',
          `Bing rejected the language pair: ${from} -> ${to}`,
        );
      }
      if (failure.statusCode === 429) {
        throw new TranslationError('rate_limited', 'Bing rate limited the translation', {
          retryable: true,
        });
      }
      throw new TranslationError(
        'engine_unavailable',
        `Bing rejected the request (${failure.statusCode})`,
      );
    }

    return readTranslation(payload);
  }

  async function translateText(text: string, from: string, to: string): Promise<BingTranslation> {
    const pieces: string[] = [];
    let detectedSourceLanguage: string | undefined;

    for (const chunk of chunkText(text)) {
      const result = await translateChunk(chunk, from, to, 0);
      pieces.push(result.text);
      detectedSourceLanguage ??= result.detectedSourceLanguage;
    }

    return { text: pieces.join(' '), detectedSourceLanguage };
  }

  return {
    id: 'bing',
    label: 'Bing (unofficial)',
    supportsAutoFrom: true,

    async translate({ texts, from, to }: TranslationRequest) {
      try {
        let detectedSourceLanguage: string | undefined;

        const results = await mapWithConcurrency(texts, concurrency, async (text) => {
          if (text.trim().length === 0) return text;

          const cached = await cache.get(text, from, to);
          if (cached !== null) return cached;

          const translated = await translateText(text, from, to);
          detectedSourceLanguage ??= translated.detectedSourceLanguage;
          await cache.set(text, translated.text, from, to);
          return translated.text;
        });

        return { texts: results, detectedSourceLanguage };
      } catch (error) {
        throw classifyProviderError(error);
      }
    },

    async clearCache() {
      await cache.clear();
    },
  };
}
