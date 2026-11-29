import { describe, expect, it } from 'vitest';
import { defaultSettings, isThemePreference } from '@/core/settings/schema';

describe('settings schema', () => {
  it('defaults to the system theme', () => {
    expect(defaultSettings.theme).toBe('system');
  });

  it('validates theme preferences', () => {
    expect(isThemePreference('dark')).toBe(true);
    expect(isThemePreference('sepia')).toBe(false);
    expect(isThemePreference(undefined)).toBe(false);
  });
});
