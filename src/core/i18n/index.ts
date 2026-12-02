import { type UiLanguage, type UiLocaleCode, uiLocaleCodes } from '@/core/settings/schema';

export type LocaleMessages = Record<string, unknown>;
export type { UiLanguage, UiLocaleCode };

const RTL_LOCALES = new Set<UiLocaleCode>(['ar']);

const localeModules = import.meta.glob('/src/locales/*.{yml,yaml}', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;

function parseSimpleYaml(source: string): LocaleMessages {
  const root: LocaleMessages = {};
  const stack: { indent: number; obj: LocaleMessages }[] = [{ indent: -1, obj: root }];

  for (const rawLine of source.split(/\r?\n/)) {
    if (!rawLine.trim() || rawLine.trimStart().startsWith('#')) continue;
    const indent = rawLine.match(/^ */)?.[0].length ?? 0;
    const match = rawLine.match(/^(\s*)([^:#]+):(?:\s*(.*))?$/);
    if (!match) continue;
    const [, , rawKey, rawValue = ''] = match;
    if (rawKey === undefined) continue;
    const key = rawKey.trim();
    const value = rawValue.trim();

    while (stack.length > 1 && indent <= (stack[stack.length - 1]?.indent ?? -1)) {
      stack.pop();
    }
    const parent = stack[stack.length - 1]?.obj ?? root;

    if (value === '') {
      const child: LocaleMessages = {};
      parent[key] = child;
      stack.push({ indent, obj: child });
      continue;
    }

    parent[key] = unquote(value);
  }

  return root;
}

function unquote(value: string): string {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    const inner = value.slice(1, -1);
    if (value.startsWith('"')) {
      return inner.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    }
    return inner.replace(/''/g, "'");
  }
  return value;
}

function flattenMessages(obj: LocaleMessages, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(obj)) {
    const id = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(out, flattenMessages(value as LocaleMessages, id));
    } else if (typeof value === 'string') {
      out[id] = value;
    }
  }
  return out;
}

const messagesByLocale: Partial<Record<UiLocaleCode, Record<string, string>>> = {};

for (const [path, raw] of Object.entries(localeModules)) {
  const match = path.match(/\/([^/]+)\.(?:ya?ml)$/);
  const code = match?.[1];
  if (!code || !uiLocaleCodes.includes(code as UiLocaleCode)) continue;
  messagesByLocale[code as UiLocaleCode] = flattenMessages(parseSimpleYaml(raw));
}

let currentUiLanguage: UiLanguage = 'browser';
let currentResolved: UiLocaleCode = 'en';
const listeners = new Set<() => void>();

export function supportedUiLocales(): readonly UiLocaleCode[] {
  return uiLocaleCodes;
}

export function isRtlLocale(locale: string): boolean {
  return RTL_LOCALES.has(locale as UiLocaleCode);
}

export function getLocaleDirection(locale: string = currentResolved): 'ltr' | 'rtl' {
  return isRtlLocale(locale) ? 'rtl' : 'ltr';
}

export function resolveUiLanguage(language: UiLanguage): UiLocaleCode {
  if (language !== 'browser') return language;
  const browserLocale = getBrowserUiLocale();
  return matchSupportedLocale(browserLocale) ?? 'en';
}

function getBrowserUiLocale(): string {
  try {
    const nav = (globalThis as { navigator?: { language?: string } }).navigator;
    return nav?.language ?? 'en';
  } catch {
    return 'en';
  }
}

export function matchSupportedLocale(locale: string | undefined | null): UiLocaleCode | null {
  if (!locale) return null;
  const normalized = locale.replace('-', '_');
  if (uiLocaleCodes.includes(normalized as UiLocaleCode)) return normalized as UiLocaleCode;
  const lower = normalized.toLowerCase();
  for (const code of uiLocaleCodes) {
    if (code.toLowerCase() === lower) return code;
  }
  const base = lower.split('_')[0];
  for (const code of uiLocaleCodes) {
    if (code.toLowerCase() === base) return code;
  }
  return null;
}

export function setUiLanguage(language: UiLanguage): UiLocaleCode {
  currentUiLanguage = language;
  currentResolved = resolveUiLanguage(language);
  for (const listener of listeners) listener();
  return currentResolved;
}

export function getUiLanguage(): UiLanguage {
  return currentUiLanguage;
}

export function getResolvedLocale(): UiLocaleCode {
  return currentResolved;
}

export function onLocaleChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getMessage(locale: UiLocaleCode, key: string): string | undefined {
  return messagesByLocale[locale]?.[key];
}

export function t(key: string, subs?: string | string[] | Record<string, string | number>): string {
  const locales = localeFallbackChain(currentResolved);
  for (const locale of locales) {
    const msg = getMessage(locale, key);
    if (msg !== undefined) return applySubs(msg, subs);
  }
  return key;
}

function localeFallbackChain(locale: UiLocaleCode): UiLocaleCode[] {
  const chain: UiLocaleCode[] = [locale];
  const base = locale.split('_')[0] as UiLocaleCode;
  if (base !== locale && uiLocaleCodes.includes(base)) chain.push(base);
  if (!chain.includes('en')) chain.push('en');
  return chain;
}

function applySubs(
  msg: string,
  subs?: string | string[] | Record<string, string | number>,
): string {
  if (subs === undefined) return msg;
  if (typeof subs === 'string') return msg.replace('$1', subs);
  if (Array.isArray(subs)) {
    return msg.replace(/\$(\d+)/g, (_, n: string) => {
      const idx = Number(n) - 1;
      return subs[idx] ?? `$${n}`;
    });
  }
  return msg.replace(/\$([a-zA-Z_][a-zA-Z0-9_]*)\$/g, (_, name: string) => {
    const value = subs[name];
    return value === undefined ? `$${name}$` : String(value);
  });
}

/**
 * Compatibility object for existing `import { i18n } from '@/core/i18n'` call sites.
 * `t` reads the current runtime locale.
 */
export const i18n = {
  t: (key: string, subs?: string | string[] | Record<string, string | number>): string =>
    t(key, subs),
};
