import type { SiteRule, SiteRuleMode } from '@/core/settings/schema';

/**
 * Store `mode` for `pattern`, replacing any rule already saved for that host.
 *
 * A host maps to exactly one mode: `decide.ts` lets a `never` rule win no matter
 * which rule came first, so keeping both would show "always" in the UI while
 * nothing was translated.
 */
export function upsertSiteRule(
  rules: readonly SiteRule[],
  pattern: string,
  mode: SiteRuleMode,
  id: string,
): SiteRule[] {
  return [...rules.filter((rule) => rule.pattern !== pattern), { id, pattern, mode }];
}

/** Drop every rule for `pattern`, matching the one-rule-per-host invariant. */
export function removeSiteRule(rules: readonly SiteRule[], pattern: string): SiteRule[] {
  return rules.filter((rule) => rule.pattern !== pattern);
}
