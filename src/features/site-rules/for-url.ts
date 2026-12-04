import type { Settings } from '@/core/settings/schema';
import { normalizeSitePattern, SitePatternError } from './normalize';

/**
 * Convert the active tab URL into the host-scope rule pattern the popup edits.
 *
 * Returns null for non-http(s) pages and anything `normalizeSitePattern`
 * rejects, so callers can disable site controls instead of guessing.
 */
export function sitePatternForUrl(url: string | undefined): string | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  try {
    return normalizeSitePattern(parsed.hostname);
  } catch (error) {
    if (error instanceof SitePatternError) return null;
    throw error;
  }
}

/**
 * The stored rule mode for an exact pattern, or null when no rule exists.
 *
 * A `never` rule wins because it wins in `decide.ts` too; the popup must not
 * offer to save an `always` rule over a site the user explicitly excluded.
 */
export function siteRuleModeForPattern(
  settings: Pick<Settings, 'siteRules'>,
  pattern: string,
): 'always' | 'never' | null {
  const rules = settings.siteRules.filter((rule) => {
    try {
      return normalizeSitePattern(rule.pattern) === pattern;
    } catch {
      return false;
    }
  });
  if (rules.some((rule) => rule.mode === 'never')) return 'never';
  if (rules.some((rule) => rule.mode === 'always')) return 'always';
  return null;
}
