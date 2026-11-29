import type { ThemePreference } from '@/core/settings/schema';
import { settings } from '@/core/settings/store';

/**
 * Applies a theme preference to a document root or a shadow host.
 *
 * `system` removes the attribute so the CSS `light-dark()` tokens follow the
 * operating system. `light` and `dark` force a `color-scheme` in CSS.
 */
export function applyTheme(
  theme: ThemePreference,
  target: HTMLElement = document.documentElement,
): void {
  if (theme === 'system') {
    delete target.dataset.theme;
    return;
  }

  target.dataset.theme = theme;
}

/**
 * Applies the stored theme immediately and keeps it in sync with settings.
 * Returns the unwatch function so long-lived callers can clean up.
 */
export function initTheme(): () => void {
  void settings.getValue().then((value) => applyTheme(value.theme));
  return settings.watch((value) => applyTheme(value.theme));
}
