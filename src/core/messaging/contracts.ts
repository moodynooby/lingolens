import type { EngineId } from '@/core/settings/schema';

export type TranslationErrorCode =
  | 'network'
  | 'rate_limited'
  | 'unsupported_language'
  | 'engine_unavailable'
  | 'invalid_response'
  | 'aborted'
  | 'restricted_page'
  | 'not_injected'
  | 'unknown';

export interface TranslationErrorPayload {
  code: TranslationErrorCode;
  message: string;
  retryable?: boolean;
}

export interface TranslationBatchRequest {
  /** Texts to translate, in order. */
  texts: string[];
  /** ISO 639-1 code or `auto`. */
  from: string;
  /** ISO 639-1 code. */
  to: string;
  engine: EngineId;
  /** Groups requests for cancellation. */
  context: string;
}

export type TranslationBatchResponse =
  | { ok: true; texts: string[]; detectedSourceLanguage?: string }
  | { ok: false; error: TranslationErrorPayload };

export type PageState = 'idle' | 'translating' | 'translated' | 'error';

export interface PageStatus {
  state: PageState;
  /** Nodes/text chunks translated so far. */
  translatedCount: number;
  /** Nodes/text chunks still queued or in flight. */
  pendingCount: number;
  /** Total observed = translated + pending (approximate). */
  totalCount: number;
  error?: TranslationErrorPayload;
  engine: EngineId;
  targetLanguage: string;
}

export type RequestResult = { ok: true } | { ok: false; error: TranslationErrorPayload };

export interface SelectionTranslateRequest {
  /** Selected text. Empty means "read the current page selection". */
  text: string;
  from: string;
  to: string;
  /** Optional anchor rect captured by the trigger; content may recompute. */
  rect?: { left: number; top: number; width: number; height: number };
}

export type SelectionTranslateResponse =
  | {
      ok: true;
      original: string;
      translation: string;
      detectedSourceLanguage?: string;
    }
  | { ok: false; error: TranslationErrorPayload };

/**
 * Protocol map between the background, content scripts, popup, and options.
 *
 * Function syntax is the supported form for @webext-core/messaging v4: the data
 * type is the first parameter and the response is the return type.
 */
export interface MessageProtocol {
  // content -> background
  'translation.batch': (data: TranslationBatchRequest) => TranslationBatchResponse;
  'translation.cancel': (data: { context: string }) => void;

  // background -> content
  'page.ping': () => true;
  'page.getStatus': () => PageStatus;
  'page.translate': () => PageStatus;
  'page.restore': () => PageStatus;

  // popup/options -> background
  'page.requestTranslate': (data: { tabId?: number }) => RequestResult;
  'page.requestRestore': (data: { tabId?: number }) => RequestResult;
  'cache.clear': (data: { engine?: EngineId }) => RequestResult;

  // background -> content (context menu / command)
  'selection.translate': (data: SelectionTranslateRequest) => SelectionTranslateResponse;
}
