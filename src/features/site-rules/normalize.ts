import { InvalidMatchPattern, MatchPattern } from 'wxt/utils/match-patterns';

export type SitePatternErrorReason = 'empty' | 'invalid' | 'too_broad';

/**
 * Thrown for user-entered site text that cannot become a rule.
 *
 * Carries a reason code instead of English copy so the options UI maps it to
 * a translated string.
 */
export class SitePatternError extends Error {
  readonly reason: SitePatternErrorReason;

  constructor(reason: SitePatternErrorReason) {
    super(reason);
    this.name = 'SitePatternError';
    this.reason = reason;
  }
}

const schemePrefix = /^(?:\*|https?):\/\//i;
/** Letters, digits, dots, and hyphens only; unicode letters allow IDN input. */
const hostCharacters = /^[\p{L}\p{N}.-]+$/u;
const asciiHostname = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/;

function toAsciiHostname(host: string): string | null {
  try {
    // URL performs IDN to punycode conversion and lowercasing.
    return new URL(`https://${host}`).hostname;
  } catch {
    return null;
  }
}

/**
 * Turn user input into the canonical rule pattern for the host and its
 * subdomains on every scheme (for example `example.com` becomes `*://*.example.com/*`).
 *
 * Accepts bare hosts, `*.host`, full URLs, and existing patterns. The scheme,
 * path, and wildcard prefix are dropped, since a rule always covers the host
 * on every scheme.
 */
export function normalizeSitePattern(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) throw new SitePatternError('empty');

  const authority = trimmed.replace(schemePrefix, '').split(/[/?#]/, 1)[0] ?? '';
  let host = authority.replace(/^(\*\.|\.+)/, '').replace(/\.+$/, '');
  // Strip leading www. so apex and www share one rule
  if (host.startsWith('www.')) host = host.slice(4);

  // `*`, `*://*/*`, and `https://*` would match every site.
  if (host === '*') throw new SitePatternError('too_broad');
  if (!host || !hostCharacters.test(host)) throw new SitePatternError('invalid');

  const hostname = toAsciiHostname(host);
  if (!hostname || !asciiHostname.test(hostname)) throw new SitePatternError('invalid');

  return `*://*.${hostname}/*`;
}

/** Normalize, then confirm the result parses as a WebExtension match pattern. */
export function validateSitePattern(input: string): string {
  const pattern = normalizeSitePattern(input);
  try {
    new MatchPattern(pattern);
  } catch (error) {
    if (error instanceof InvalidMatchPattern) throw new SitePatternError('invalid');
    throw error;
  }
  return pattern;
}
