import { resolve } from 'node:path';
import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  manifestVersion: 3,
  modules: ['@wxt-dev/module-svelte', '@wxt-dev/auto-icons', '@wxt-dev/i18n/module'],
  imports: false,
  autoIcons: {
    baseIconPath: resolve('src/assets/icon.svg'),
  },
  manifest: {
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    permissions: ['storage'],
    action: {
      default_title: 'LingoLens',
    },
    browser_specific_settings: {
      gecko: {
        id: 'lingolens@moodynooby.github.io',
        strict_min_version: '128.0',
        // Update to ["websiteContent"] when translation network calls land.
        data_collection_permissions: {
          required: ['none'],
        },
      },
    },
    minimum_chrome_version: '123',
  },
});
