import type { TranslationErrorCode, TranslationErrorPayload } from '@/core/messaging/contracts';

export class TranslationError extends Error {
  readonly code: TranslationErrorCode;
  readonly retryable: boolean;

  constructor(
    code: TranslationErrorCode,
    message: string,
    options: { retryable?: boolean; cause?: unknown } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'TranslationError';
    this.code = code;
    this.retryable = options.retryable ?? false;
  }

  /** Structured-clone-safe shape for message boundaries. */
  toPayload(): TranslationErrorPayload {
    return { code: this.code, message: this.message, retryable: this.retryable };
  }
}

export function toErrorPayload(error: unknown): TranslationErrorPayload {
  if (error instanceof TranslationError) return error.toPayload();
  return {
    code: 'unknown',
    message: error instanceof Error ? error.message : 'Unknown translation error',
    retryable: false,
  };
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.message === 'Aborted');
}

const RATE_LIMIT_PATTERN = /(429|too many requests|captcha|rate.?limit|quota)/i;
const NETWORK_PATTERN =
  /(failed to fetch|networkerror|network error|econn|etimedout|enotfound|timeout|load failed)/i;
const UNAVAILABLE_PATTERN = /(invalid sid|session is invalid|not supported|blocked)/i;

function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const status = (error as { status?: unknown }).status;
  return typeof status === 'number' ? status : undefined;
}

/** Translate an unknown provider failure into a typed, serializable error. */
export function classifyProviderError(error: unknown): TranslationError {
  if (error instanceof TranslationError) return error;

  const message = error instanceof Error ? error.message : String(error);
  const status = statusOf(error);

  if (isAbortError(error)) {
    return new TranslationError('aborted', message, { cause: error });
  }
  if (status === 429 || RATE_LIMIT_PATTERN.test(message)) {
    return new TranslationError('rate_limited', message, { retryable: true, cause: error });
  }
  if (status !== undefined && status >= 500) {
    return new TranslationError('network', message, { retryable: true, cause: error });
  }
  if (UNAVAILABLE_PATTERN.test(message)) {
    return new TranslationError('engine_unavailable', message, { retryable: true, cause: error });
  }
  if (NETWORK_PATTERN.test(message)) {
    return new TranslationError('network', message, { retryable: true, cause: error });
  }
  return new TranslationError('unknown', message, { cause: error });
}
