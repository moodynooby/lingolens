#!/usr/bin/env node
/**
 * Dev browser resolution for `wxt`.
 *
 * Everything the dev loop needs to know about browsers lives here: where they
 * are, which switches Chrome needs to load an unpacked extension, and whether a
 * window can open at all. `wxt.config.ts` imports the pure parts; running this
 * file prints the same facts (`node scripts/dev/browser.ts doctor`).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * Where each browser usually lives, Linux first.
 *
 * Snap and Flatpak builds are listed last: they start, but load-unpacked fails
 * because the sandbox cannot read the build path or web-ext's temporary profile.
 */
export const CHROMIUM_CANDIDATES = [
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/opt/google/chrome/chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/snap/bin/chromium',
  '/var/lib/flatpak/exports/bin/com.google.Chrome',
];

export const FIREFOX_CANDIDATES = [
  '/usr/bin/firefox',
  '/usr/local/bin/firefox',
  '/Applications/Firefox.app/Contents/MacOS/firefox',
  'C:\\Program Files\\Mozilla Firefox\\firefox.exe',
  '/snap/bin/firefox',
  '/var/lib/flatpak/exports/bin/org.mozilla.firefox',
];

/**
 * Chrome 137 stopped honouring `--load-extension`; the feature flag that
 * restores it is still present in 158. Chromium never lost the switch, so the
 * flag is harmless there, and unknown feature names are ignored.
 */
export const LOAD_UNPACKED_SWITCH = '--disable-features=DisableLoadExtensionCommandLineSwitch';

export type BrowserChannel = 'native' | 'snap' | 'flatpak';

export interface DetectedBrowser {
  path: string;
  version: string | null;
  major: number | null;
  channel: BrowserChannel;
}

export interface DetectionNote {
  level: 'warn' | 'info';
  message: string;
}

export interface DetectedBrowsers {
  chrome: DetectedBrowser | null;
  firefox: DetectedBrowser | null;
  notes: DetectionNote[];
}

export interface WebExtOverrides {
  disabled?: boolean;
  binaries?: Record<string, string>;
  chromiumArgs?: string[];
  chromiumProfile?: string;
  firefoxProfile?: string;
  keepProfileChanges?: boolean;
}

/** "Google Chrome 158.0.8127.107" -> 158. Returns null when unparseable. */
export function parseVersionMajor(output: string | null | undefined): number | null {
  const match = /(\d+)\.\d+/.exec(output ?? '');
  return match?.[1] ? Number(match[1]) : null;
}

/** `snap`, `flatpak`, or `native`. */
export function detectChannel(binaryPath: string): BrowserChannel {
  if (binaryPath.startsWith('/snap/')) return 'snap';
  if (binaryPath.includes('/flatpak/')) return 'flatpak';
  return 'native';
}

export function chromiumSwitches(major: number | null): string[] {
  if (major !== null && major < 137) return [];
  return [LOAD_UNPACKED_SWITCH];
}

/**
 * Whether a browser window can appear at all.
 *
 * Agents and CI often run without a display; web-ext then starts Chrome, which
 * exits immediately, and the dev server looks healthy while nothing is loaded.
 */
export function hasDisplay(
  env: Record<string, string | undefined> = process.env,
  platform: string = process.platform,
): boolean {
  if (platform === 'darwin' || platform === 'win32') return true;
  return Boolean(env.DISPLAY || env.WAYLAND_DISPLAY);
}

function readVersion(binaryPath: string): string | null {
  try {
    return execFileSync(binaryPath, ['--version'], {
      encoding: 'utf8',
      timeout: 5000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

function pick(
  candidates: string[],
  override: string | undefined,
  isFile: (path: string) => boolean,
  version: (path: string) => string | null,
  label: string,
  notes: DetectionNote[],
): DetectedBrowser | null {
  const found = (override ? [override, ...candidates] : candidates).find(isFile);
  if (!found) {
    notes.push({
      level: 'warn',
      message: `No ${label} binary found. Set ${label.toUpperCase()}_PATH to the executable.`,
    });
    return null;
  }

  const channel = detectChannel(found);
  if (channel !== 'native') {
    notes.push({
      level: 'warn',
      message:
        `${label} resolves to a ${channel} build (${found}). Unpacked extensions cannot load ` +
        `from there; install the vendor build or point ${label.toUpperCase()}_PATH at one.`,
    });
  }

  const raw = version(found);
  return { path: found, version: raw, major: parseVersionMajor(raw), channel };
}

/**
 * Find the browsers the dev server can actually load the extension into.
 *
 * Filesystem and process calls are injectable so the decision logic is tested
 * without a browser installed.
 */
export function detectBrowsers({
  env = process.env,
  isFile = existsSync,
  readVersion: read = readVersion,
}: {
  env?: Record<string, string | undefined>;
  isFile?: (path: string) => boolean;
  readVersion?: (path: string) => string | null;
} = {}): DetectedBrowsers {
  const notes: DetectionNote[] = [];
  const chrome = pick(CHROMIUM_CANDIDATES, env.CHROME_PATH, isFile, read, 'chrome', notes);
  const firefox = pick(FIREFOX_CANDIDATES, env.FIREFOX_PATH, isFile, read, 'firefox', notes);
  return { chrome, firefox, notes };
}

/** The `webExt` block `wxt.config.ts` hands to WXT, given what we found. */
export function webExtConfig(
  detected: DetectedBrowsers,
  { display = true }: { display?: boolean } = {},
): WebExtOverrides {
  // No display: serve and watch, but do not start a browser that would exit
  // immediately and leave the dev server looking healthy with nothing loaded.
  if (!display) return { disabled: true };

  const binaries: Record<string, string> = {};
  if (detected.chrome) binaries.chrome = detected.chrome.path;
  if (detected.firefox) binaries.firefox = detected.firefox.path;

  const config: WebExtOverrides = { keepProfileChanges: true };
  if (Object.keys(binaries).length > 0) config.binaries = binaries;
  if (detected.chrome) {
    config.chromiumArgs = chromiumSwitches(detected.chrome.major);
    config.chromiumProfile = '.dev/chrome-profile';
  }
  if (detected.firefox) config.firefoxProfile = '.dev/firefox-profile';
  return config;
}

function doctor(strict: boolean): number {
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
    engines?: { node?: string };
    packageManager?: string;
  };

  const detected = detectBrowsers();
  const display = hasDisplay();
  const block = webExtConfig(detected, { display });

  const describe = (browser: DetectedBrowser | null) =>
    browser
      ? `${browser.version ?? 'unknown version'}  ${browser.channel}  ${browser.path}`
      : 'not found';

  const launch = block.disabled
    ? 'disabled: no display (build + watch only)'
    : `enabled, ${[block.chromiumProfile, block.firefoxProfile].filter(Boolean).join(', ')}`;

  const rows: [string, string][] = [
    ['chrome', describe(detected.chrome)],
    ['firefox', describe(detected.firefox)],
    ['chrome args', chromiumSwitches(detected.chrome?.major ?? null).join(' ') || '(none)'],
    ['browser launch', launch],
    ['node', `${process.version} (engines: ${pkg.engines?.node ?? 'unset'})`],
    [
      'pnpm',
      process.env.npm_config_user_agent?.match(/pnpm\/(\S+)/)?.[1] ??
        pkg.packageManager ??
        'unknown',
    ],
  ];

  const width = Math.max(...rows.map(([label]) => label.length));
  console.log('LingoLens dev environment\n');
  for (const [label, value] of rows) console.log(`  ${label.padEnd(width)}  ${value}`);

  const warnings = detected.notes.filter((note) => note.level === 'warn');
  if (warnings.length > 0) {
    console.log('\nWarnings');
    for (const note of warnings) console.log(`  - ${note.message}`);
  }

  const usableChrome = detected.chrome?.channel === 'native';
  const usableFirefox = detected.firefox?.channel === 'native';
  if (!block.disabled && !usableChrome && !usableFirefox) {
    console.log(
      '\nNo native browser found: `pnpm dev` cannot load the extension.\n' +
        'Install Chrome/Chromium (vendor build, not snap/flatpak), or point CHROME_PATH at one.',
    );
  }

  if (strict && (block.disabled || (!usableChrome && !usableFirefox))) {
    console.log('\n--strict: no usable graphical browser.');
    return 1;
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args[0] === 'doctor') {
    process.exitCode = doctor(args.includes('--strict'));
  } else {
    console.error('usage: node scripts/dev/browser.ts doctor [--strict]');
    process.exitCode = 1;
  }
}
