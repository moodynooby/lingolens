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
  return matchingAlwaysPattern(settings, url) !== null;
}

/**
 * The `always` rule that makes `url` auto-translate, or null.
 *
 * The caller needs the pattern itself to check the optional host grant: a rule
 * the user added but never granted cannot be injected, and injection attempts
 * would fail on every page load.
 */
export function matchingAlwaysPattern(settings: Settings, url: string): string | null {
  if (!settings.autoTranslate) return null;
  if (!/^https?:\/\//i.test(url)) return null;

  const matching = settings.siteRules.filter((rule) => {
    try {
      return new MatchPattern(rule.pattern).includes(url);
    } catch {
      return false;
    }
  });

  if (matching.some((rule) => rule.mode === 'never')) return null;
  return matching.find((rule) => rule.mode === 'always')?.pattern ?? null;
}
