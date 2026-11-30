import { MatchPattern } from 'wxt/utils/match-patterns';
import type { Settings } from '@/core/settings/schema';

/**
 * Whether a page at `url` should be translated automatically.
 *
 * Requires the global switch, an http(s) URL, and an `always` rule that
 * matches. A matching `never` rule always wins. Rules with invalid patterns
 * are ignored rather than failing the whole decision.
 *
 * Host permission is checked separately by the caller (see `permissions.ts`).
 */
export function shouldAutoTranslate(settings: Settings, url: string): boolean {
  if (!settings.autoTranslate) return false;
  if (!/^https?:\/\//i.test(url)) return false;

  const matching = settings.siteRules.filter((rule) => {
    try {
      return new MatchPattern(rule.pattern).includes(url);
    } catch {
      return false;
    }
  });

  if (matching.some((rule) => rule.mode === 'never')) return false;
  return matching.some((rule) => rule.mode === 'always');
}
