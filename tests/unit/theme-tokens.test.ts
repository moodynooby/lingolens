import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve(import.meta.dirname, '../../src');
const THEME_DIR = path.join(SRC, 'ui/theme');
const SCANNED = new Set(['.css', '.svelte', '.ts']);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const defined = new Set(
  walk(THEME_DIR)
    .filter((file) => file.endsWith('.css'))
    .flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/--ll-([a-z0-9-]+)\s*:/g)])
    .map((match) => match[1]),
);

const references = walk(SRC)
  .filter((file) => SCANNED.has(path.extname(file)) && !file.startsWith(THEME_DIR))
  .flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/var\(--ll-([a-z0-9-]+)/g)].map((match) => ({
      name: match[1],
      file: path.relative(SRC, file),
    })),
  );

describe('theme tokens', () => {
  it('only references tokens the theme defines', () => {
    // A misspelled token is silently invalid in CSS: the declaration is dropped
    // and the component renders unstyled, with nothing in the build to catch it.
    const missing = references
      .filter((ref) => !defined.has(ref.name))
      .map((ref) => `--ll-${ref.name} (${ref.file})`);

    expect([...new Set(missing)]).toEqual([]);
  });

  it('finds the token definitions it compares against', () => {
    expect(defined.size).toBeGreaterThan(50);
    expect(references.length).toBeGreaterThan(50);
  });
});
