import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';
import { localesPlugin } from './scripts/vite-plugin-locales.mjs';

export default defineConfig({
  plugins: [WxtVitest(), localesPlugin()],
  test: {
    environment: 'node',
    setupFiles: ['./tests/setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
    },
  },
});
