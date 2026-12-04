import { describe, expect, it } from 'vitest';
import { type IconName, iconPaths } from '@/ui/icons/paths';

const names = Object.keys(iconPaths) as IconName[];

describe('icon paths', () => {
  it('starts every contour with a move command', () => {
    for (const name of names) {
      expect(iconPaths[name].length, name).toBeGreaterThan(0);
      for (const d of iconPaths[name]) expect(d.startsWith('M'), `${name}: ${d}`).toBe(true);
    }
  });
});
