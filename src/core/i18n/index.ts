import localeMessages from 'virtual:locales';
import { type UiLanguage, type UiLocaleCode, uiLocaleCodes } from '@/core/settings/schema';

export type { UiLanguage, UiLocaleCode };

const RTL_LOCALES = new Set<UiLocaleCode>(['ar']);

/** Flattened `dotted.key` maps, produced at build time by scripts/vite-plugin-locales.mjs. */
const messagesByLocale: Partial<Record<UiLocaleCode, Record<string, string>>> = {};

for (const code of uiLocaleCodes) {
  const messages = localeMessages[code];
  if (messages) messagesByLocale[code] = messages;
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
  return msg.replace(/\$([a-zA-Z_][a-zA-Z0-9_]*)/g, (_, name: string) => {
    const value = subs[name];
    return value === undefined ? `$${name}` : String(value);
  });
}
