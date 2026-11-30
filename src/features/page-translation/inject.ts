import { browser } from '#imports';
import { messenger } from '@/core/messaging/messenger';
import { TranslationError } from '@/core/translation/errors';

const RESTRICTED_PREFIXES = [
  'chrome:',
  'edge:',
  'about:',
  'view-source:',
  'chrome-extension:',
  'moz-extension:',
];

interface RestrictedHost {
  hostname: string;
  /** Restrict only this path prefix, for hosts that mix store and docs pages. */
  pathPrefix?: string;
}

const RESTRICTED_HOSTS: RestrictedHost[] = [
  { hostname: 'chrome.google.com', pathPrefix: '/webstore' },
  { hostname: 'chromewebstore.google.com' },
  { hostname: 'addons.mozilla.org' },
];

/** Browser-owned pages reject injection before it reaches the content script. */
export function isRestrictedUrl(url: string | undefined): boolean {
  if (!url) return false;
  if (RESTRICTED_PREFIXES.some((prefix) => url.startsWith(prefix))) return true;

  try {
    const parsed = new URL(url);
    return RESTRICTED_HOSTS.some(({ hostname, pathPrefix }) => {
      const hostMatches = parsed.hostname === hostname || parsed.hostname.endsWith(`.${hostname}`);
      if (!hostMatches) return false;
      return pathPrefix === undefined || parsed.pathname.startsWith(pathPrefix);
    });
  } catch {
    return false;
  }
}

/**
 * Make sure the page controller is listening in `tabId`.
 *
 * `activeTab` is transient, so this runs on every popup action. The ping both
 * detects an existing script and waits for a freshly injected one to boot.
 */
export async function ensureContentScript(tabId: number): Promise<void> {
  try {
    await messenger.sendMessage('page.ping', undefined, tabId);
    return;
  } catch {
    // Not injected yet.
  }

  let url: string | undefined;
  try {
    url = (await browser.tabs.get(tabId)).url;
  } catch {
    // URL is unavailable without host access; attempt injection anyway.
  }

  if (isRestrictedUrl(url)) {
    throw new TranslationError('restricted_page', 'This page cannot be translated.');
  }

  try {
    await browser.scripting.executeScript({
      target: { tabId },
      files: ['/content-scripts/content.js'],
    });
  } catch (error) {
    throw new TranslationError('restricted_page', 'Cannot inject into this page.', {
      cause: error,
    });
  }

  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      await messenger.sendMessage('page.ping', undefined, tabId);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }

  throw new TranslationError('not_injected', 'Content script did not become ready.');
}
