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
      // Count files no test imports as 0% instead of dropping them from the
      // report, so a new untested module cannot hide behind the average.
      include: ['src/**/*.{ts,svelte}'],
      exclude: ['src/**/*.d.ts', 'src/ui/theme/apply-theme.ts'],
      // Measured 62.9/65.1/58.9/64.2 when these were set; the buffer is a
      // regression gate, not a target. Raise them as tests land, never lower.
      thresholds: {
        statements: 60,
        branches: 62,
        functions: 56,
        lines: 61,
      },
    },
  },
});
