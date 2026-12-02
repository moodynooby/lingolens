import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';

/**
 * Build-time locale loader: parses `src/locales/*.yml` once and emits a plain
 * JSON module. Malformed YAML, list values, and empty keys fail the build.
 */
export const LOCALES_VIRTUAL_ID = 'virtual:locales';
const RESOLVED_ID = `\0${LOCALES_VIRTUAL_ID}`;

export const LOCALES_DIR = 'src/locales';

function flatten(value, prefix, out, file) {
  if (Array.isArray(value)) {
    throw new Error(
      `[locales] ${file}: "${prefix || '<root>'}" is a list. Locale files must be nested maps of strings.`,
    );
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix ? `${prefix}.${key}` : key, out, file);
    }
    return out;
  }
  if (value === null || value === undefined || value === '') {
    throw new Error(`[locales] ${file}: "${prefix || '<root>'}" is empty.`);
  }
  // YAML turns bare yes/no/on/off into booleans and numeric-looking text into
  // numbers. Every locale value must be a string, so catch that here.
  if (typeof value !== 'string') {
    throw new Error(
      `[locales] ${file}: "${prefix}" parsed as ${typeof value} (${JSON.stringify(value)}); quote it as a string.`,
    );
  }
  out[prefix] = value;
  return out;
}

export function loadLocales(root = process.cwd()) {
  const dir = path.resolve(root, LOCALES_DIR);
  const files = fs
    .readdirSync(dir)
    .filter((file) => /\.ya?ml$/.test(file))
    .sort();
  if (files.length === 0) throw new Error(`[locales] no locale files found in ${dir}`);

  const messages = {};
  for (const file of files) {
    const code = file.replace(/\.ya?ml$/, '');
    const raw = fs.readFileSync(path.join(dir, file), 'utf8');
    let parsed;
    try {
      parsed = parse(raw);
    } catch (error) {
      throw new Error(`[locales] ${file} is not valid YAML: ${error.message}`);
    }
    if (!parsed || typeof parsed !== 'object') {
      throw new Error(`[locales] ${file} does not contain a YAML map.`);
    }
    messages[code] = flatten(parsed, '', {}, file);
  }
  return messages;
}

export function localesPlugin() {
  let root = process.cwd();

  return {
    name: 'lingolens-locales',
    configResolved(config) {
      root = config.root;
    },
    resolveId(id) {
      if (id === LOCALES_VIRTUAL_ID) return RESOLVED_ID;
      return null;
    },
    load(id) {
      if (id !== RESOLVED_ID) return null;
      const messages = loadLocales(root);
      const dir = path.resolve(root, LOCALES_DIR);
      for (const file of fs.readdirSync(dir)) {
        if (/\.ya?ml$/.test(file)) this.addWatchFile(path.join(dir, file));
      }
      return `export default ${JSON.stringify(messages)};`;
    },
  };
}
