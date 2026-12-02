import { resolve } from 'node:path';
import { defineConfig } from 'wxt';
import { localesPlugin } from './scripts/vite-plugin-locales.mjs';

export default defineConfig({
  srcDir: 'src',
  manifestVersion: 3,
  modules: ['@wxt-dev/module-svelte', '@wxt-dev/auto-icons', '@wxt-dev/i18n/module'],
  imports: false,
  vite: () => ({ plugins: [localesPlugin()] }),
  autoIcons: {
    baseIconPath: resolve('src/assets/icon.svg'),
  },
  manifest: ({ browser }) => ({
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    // activeTab is granted by the popup click; scripting performs the on-demand
    // content-script injection. No broad host permissions in Phase 2.
    permissions: [
      'storage',
      'activeTab',
      'scripting',
      browser === 'firefox' ? 'menus' : 'contextMenus',
    ],
    // Exact provider hosts only: page text is sent to Google, Bing, or Yandex
    // from the background. Bing is the keyless web endpoint, bootstrap scrape
    // included. No broad host access until a site rule is enabled (Phase 4).
    host_permissions: [
      'https://translate.googleapis.com/*',
      'https://translate.google.com/*',
      'https://www.bing.com/*',
      'https://translate.yandex.net/*',
      'https://translate.yandex.ru/*',
    ],
    // Granted per origin from a user gesture, for sites the user adds to a
    // site rule. Never requested on load, and never `<all_urls>` as required.
    optional_host_permissions: ['*://*/*'],
    action: {
      default_title: 'LingoLens',
    },
    commands: {
      'translate-selection': {
        suggested_key: { default: 'Alt+T' },
        description: 'Translate selected text',
      },
    },
    browser_specific_settings: {
      gecko: {
        id: 'lingolens@moodynooby.github.io',
        strict_min_version: '140.0',
        // Page text now leaves the device, so AMO requires the disclosure.
        data_collection_permissions: {
          required: ['websiteContent'],
        },
      },
      gecko_android: {
        strict_min_version: '142.0',
      },
    },
    minimum_chrome_version: '123',
  }),
});
