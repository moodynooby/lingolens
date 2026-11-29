import type { EngineId } from '@/core/settings/schema';

/**
 * Typed message contracts between the background, content scripts, popup, and
 * options page.
 *
 * Implementations will be added with the translation service. Keeping the
 * request/response shapes here prevents stringly-typed messaging.
 */
export interface MessageContracts {
  'translation.batch': {
    request: {
      texts: string[];
      from: string;
      to: string;
      engine: EngineId;
    };
    response: {
      texts: string[];
      detectedSourceLanguage?: string;
    };
  };
}
