#!/usr/bin/env node
/**
 * Dev browser resolution for `wxt`.
 *
 * Everything the dev loop needs to know about browsers lives here: where they
 * are, whether they can load an unpacked extension, and whether a window can
 * open at all. `wxt.config.ts` imports the pure parts; running this file prints
 * the same facts (`node scripts/dev/browser.ts doctor`).
 */
import { execFileSync } from 'node:child_process';
import { type Dirent, existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Where each browser usually lives.
 *
 * Chromium-compatible first: Google Chrome 137+ removed `--load-extension`
 * from branded builds, so only Chromium and Chrome for Testing can load the
 * unpacked build. Snap and Flatpak are last because their sandboxes cannot read
 * the build path or web-ext's temporary profile.
 */
export const CHROMIUM_CANDIDATES = [
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/opt/google/chrome/chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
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

export const BROWSER_INSTALL_HINT = 'npx @puppeteer/browsers install chrome@stable';

export type BrowserChannel = 'native' | 'snap' | 'flatpak';

export type BrowserFlavor =
  | 'branded-chrome'
  | 'chrome-for-testing'
  | 'chromium'
  | 'firefox'
  | 'unknown';

export interface DetectedBrowser {
  path: string;
  version: string | null;
  major: number | null;
  channel: BrowserChannel;
  flavor: BrowserFlavor;
  canLoadUnpacked: boolean;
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
  chromiumProfile?: string;
  firefoxProfile?: string;
  keepProfileChanges?: boolean;
}

export interface DetectionOptions {
  env?: Record<string, string | undefined>;
  isFile?: (path: string) => boolean;
  readVersion?: (path: string) => string | null;
  chromeCandidates?: string[];
  firefoxCandidates?: string[];
  homeDir?: string;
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

export function classifyChrome(
  binaryPath: string,
  version: string | null,
): Pick<DetectedBrowser, 'flavor' | 'canLoadUnpacked'> & { reason?: string } {
  const channel = detectChannel(binaryPath);
  if (channel !== 'native') {
    return {
      flavor: 'unknown',
      canLoadUnpacked: false,
      reason: `a ${channel} build cannot load unpacked extensions`,
    };
  }

  const major = parseVersionMajor(version);
  if (/Chrome for Testing/i.test(version ?? '')) {
    return { flavor: 'chrome-for-testing', canLoadUnpacked: true };
  }
  if (/Chromium/i.test(version ?? '')) {
    return { flavor: 'chromium', canLoadUnpacked: true };
  }
  if (/Google Chrome/i.test(version ?? '')) {
    if (major !== null && major >= 137) {
      return {
        flavor: 'branded-chrome',
        canLoadUnpacked: false,
        reason: 'Chrome 137+ removed --load-extension',
      };
    }
    return { flavor: 'branded-chrome', canLoadUnpacked: true };
  }

  return {
    flavor: 'unknown',
    canLoadUnpacked: false,
    reason: 'the version could not be read, so unpacked extension support is unconfirmed',
  };
}

export function classifyFirefox(
  _binaryPath: string,
  version: string | null,
): Pick<DetectedBrowser, 'flavor' | 'canLoadUnpacked'> & { reason?: string } {
  // web-ext installs Firefox add-ons over remote debugging rather than a CLI
  // switch, so snap and flatpak builds work (verified with snap Firefox 161).
  if (version === null) {
    return {
      flavor: 'unknown',
      canLoadUnpacked: false,
      reason: 'the version could not be read',
    };
  }
  return { flavor: 'firefox', canLoadUnpacked: true };
}

function binaryNamesFor(platform: NodeJS.Platform): Set<string> {
  if (platform === 'win32') {
    return new Set(['chrome.exe', 'Google Chrome for Testing.exe', 'chromium.exe']);
  }
  return new Set(['chrome', 'Chromium', 'chromium', 'Google Chrome for Testing']);
}

function findChromeBinary(
  root: string,
  isFile: (path: string) => boolean,
  platform: NodeJS.Platform,
  depth = 5,
): string | null {
  if (depth < 0) return null;
  let entries: Dirent[];
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return null;
  }

  const names = binaryNamesFor(platform);
  for (const entry of entries) {
    if (entry.isFile() && names.has(entry.name)) {
      const candidate = join(root, entry.name);
      if (isFile(candidate)) return candidate;
    }
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const found = findChromeBinary(join(root, entry.name), isFile, platform, depth - 1);
    if (found) return found;
  }
  return null;
}

/** Chrome for Testing installs left by `@puppeteer/browsers` or a local install. */
export function discoverCachedChrome(
  homeDir: string = homedir(),
  platform: NodeJS.Platform = process.platform,
  isFile: (path: string) => boolean = existsSync,
): string[] {
  const roots = [
    resolve('.cache/chrome-for-testing'),
    join(homeDir, '.cache', 'puppeteer'),
    join(homeDir, 'Library', 'Caches', 'puppeteer'),
  ];
  const found: string[] = [];
  for (const root of roots) {
    const binary = findChromeBinary(root, isFile, platform);
    if (binary) found.push(binary);
  }
  return found;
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
  isFile: (path: string) => boolean,
  version: (path: string) => string | null,
  label: 'chrome' | 'firefox',
  notes: DetectionNote[],
): DetectedBrowser | null {
  const found = candidates.find(isFile);
  if (!found) {
    notes.push({
      level: 'warn',
      message: `No ${label} binary found. Set ${label.toUpperCase()}_PATH to the executable.`,
    });
    return null;
  }

  const raw = version(found);
  const verdict = label === 'chrome' ? classifyChrome(found, raw) : classifyFirefox(found, raw);
  if (!verdict.canLoadUnpacked && verdict.reason) {
    const message =
      label === 'chrome'
        ? `${label} resolves to ${found}, but ${verdict.reason}. Install Chromium or Chrome for Testing ` +
          `(${BROWSER_INSTALL_HINT}) or point CHROME_PATH at one.`
        : `${label} resolves to ${found}, but ${verdict.reason}. Point FIREFOX_PATH at a Firefox ` +
          'whose version can be read.';
    notes.push({ level: 'warn', message });
  }

  return {
    path: found,
    version: raw,
    major: parseVersionMajor(raw),
    channel: detectChannel(found),
    flavor: verdict.flavor,
    canLoadUnpacked: verdict.canLoadUnpacked,
  };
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
  chromeCandidates,
  firefoxCandidates,
  homeDir = homedir(),
}: DetectionOptions = {}): DetectedBrowsers {
  const notes: DetectionNote[] = [];
  const chromePaths = [
    ...(env.CHROME_PATH ? [env.CHROME_PATH] : []),
    ...(chromeCandidates ?? [...discoverCachedChrome(homeDir), ...CHROMIUM_CANDIDATES]),
  ];
  const firefoxPaths = firefoxCandidates ?? [
    ...(env.FIREFOX_PATH ? [env.FIREFOX_PATH] : []),
    ...FIREFOX_CANDIDATES,
  ];

  const chrome = pick(chromePaths, isFile, read, 'chrome', notes);
  const firefox = pick(firefoxPaths, isFile, read, 'firefox', notes);

  if ((chrome || firefox) && !chrome?.canLoadUnpacked && !firefox?.canLoadUnpacked) {
    notes.push({
      level: 'warn',
      message: `No browser here can load an unpacked extension. Install one and retry: ${BROWSER_INSTALL_HINT}.`,
    });
  }

  return { chrome, firefox, notes };
}

export type DevBrowserTarget = 'chrome' | 'firefox';

/** The browser a WXT CLI invocation targets, from `-b`/`--browser`. */
export function targetBrowser(argv: string[]): DevBrowserTarget {
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === undefined) continue;
    if (arg === '-b' || arg === '--browser') {
      return argv[index + 1] === 'firefox' ? 'firefox' : 'chrome';
    }
    if (arg.startsWith('--browser=')) {
      return arg.slice('--browser='.length) === 'firefox' ? 'firefox' : 'chrome';
    }
  }
  return 'chrome';
}

/** The `webExt` block `wxt.config.ts` hands to WXT, for one target browser. */
export function webExtConfig(
  detected: DetectedBrowsers,
  { display = true, target = 'chrome' }: { display?: boolean; target?: DevBrowserTarget } = {},
): WebExtOverrides {
  // No display: serve and watch, but do not start a browser that would exit
  // immediately and leave the dev server looking healthy with nothing loaded.
  if (!display) return { disabled: true };

  if (target === 'firefox') {
    const firefox = detected.firefox?.canLoadUnpacked ? detected.firefox : null;
    if (!firefox) return { disabled: true };
    return {
      keepProfileChanges: true,
      binaries: { firefox: firefox.path },
      firefoxProfile: '.dev/firefox-profile',
    };
  }

  const chrome = detected.chrome?.canLoadUnpacked ? detected.chrome : null;
  // web-ext does not fail when the browser refuses the extension: it prints a
  // success line and opens an empty window. Do not launch in that case.
  if (!chrome) return { disabled: true };
  return {
    keepProfileChanges: true,
    binaries: { chrome: chrome.path },
    chromiumProfile: '.dev/chrome-profile',
  };
}

/** Whether a browser window can appear at all. */
export function hasDisplay(
  env: Record<string, string | undefined> = process.env,
  platform: string = process.platform,
): boolean {
  if (platform === 'darwin' || platform === 'win32') return true;
  return Boolean(env.DISPLAY || env.WAYLAND_DISPLAY);
}

function doctor(strict: boolean): number {
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
    engines?: { node?: string };
    packageManager?: string;
  };

  const detected = detectBrowsers();
  const display = hasDisplay();
  const chromeBlock = webExtConfig(detected, { display, target: 'chrome' });
  const firefoxBlock = webExtConfig(detected, { display, target: 'firefox' });
  const canLaunch = !chromeBlock.disabled || !firefoxBlock.disabled;

  const describe = (browser: DetectedBrowser | null) => {
    if (!browser) return 'not found';
    const verdict = browser.canLoadUnpacked ? 'can load unpacked' : 'CANNOT load unpacked';
    return `${browser.version ?? 'unknown version'}  ${browser.channel}  ${verdict}  ${browser.path}`;
  };

  const describeLaunch = (block: WebExtOverrides): string => {
    if (!block.disabled) return `enabled, ${block.chromiumProfile ?? block.firefoxProfile}`;
    if (!display) return 'disabled: no display (build + watch only)';
    return 'disabled: no usable browser';
  };

  const rows: [string, string][] = [
    ['chrome', describe(detected.chrome)],
    ['firefox', describe(detected.firefox)],
    ['pnpm dev', describeLaunch(chromeBlock)],
    ['pnpm dev:firefox', describeLaunch(firefoxBlock)],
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

  if (canLaunch) return 0;
  if (strict) {
    console.log('\n--strict: no usable graphical browser.');
    return 1;
  }
  console.log(
    `\nLoad an unpacked build manually:\n` +
      `  pnpm dev          ${resolve('.output/chrome-mv3-dev')}\n` +
      `  pnpm dev:firefox  ${resolve('.output/firefox-mv3-dev')}\n` +
      `or install a browser that can load one: ${BROWSER_INSTALL_HINT}.`,
  );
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
