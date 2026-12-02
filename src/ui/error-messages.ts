import type { TranslationErrorCode } from '@/core/messaging/contracts';

/**
 * Message key shown for each translation error code.
 *
 * Kept in its own module so the i18n test can assert every key exists in
 * `en.yml`; a typo here would otherwise render the raw key to the user while
 * every literal `t('…')` call still resolves.
 */
export const ERROR_MESSAGE_KEYS: Record<TranslationErrorCode, string> = {
  network: 'errors.network',
  rate_limited: 'errors.rateLimited',
  unsupported_language: 'errors.unsupportedLanguage',
  engine_unavailable: 'errors.engineUnavailable',
  invalid_response: 'errors.invalidResponse',
  aborted: 'errors.aborted',
  restricted_page: 'popup.restricted',
  not_injected: 'errors.notInjected',
  unknown: 'errors.generic',
};
