import { describe, expect, it } from 'vitest';
import {
  BROWSER_INSTALL_HINT,
  classifyChrome,
  classifyFirefox,
  detectBrowsers,
  detectChannel,
  hasDisplay,
  parseVersionMajor,
  targetBrowser,
  webExtConfig,
} from '../../scripts/dev/browser.ts';

const BRANDED_158 = 'Google Chrome 158.0.8127.107';
const BRANDED_136 = 'Google Chrome 136.0.7103.113';
const CFT_158 = 'Google Chrome for Testing 158.0.8127.91';
const CHROMIUM_140 = 'Chromium 140.0.7339.80';
const FIREFOX_161 = 'Mozilla Firefox 161.0.1';

const fakeFs = (present: string[]) => (path: string) => present.includes(path);
const fakeVersion = (value: string) => () => value;

describe('parseVersionMajor', () => {
  it('reads the major from each vendor format', () => {
    expect(parseVersionMajor(BRANDED_158)).toBe(158);
    expect(parseVersionMajor(CFT_158)).toBe(158);
    expect(parseVersionMajor(CHROMIUM_140)).toBe(140);
    expect(parseVersionMajor(FIREFOX_161)).toBe(161);
  });

  it('returns null instead of guessing when the output is odd', () => {
    expect(parseVersionMajor('')).toBeNull();
    expect(parseVersionMajor('not a version')).toBeNull();
    expect(parseVersionMajor(null)).toBeNull();
    expect(parseVersionMajor(undefined)).toBeNull();
  });
});

describe('detectChannel', () => {
  it('flags sandboxed distributions', () => {
    expect(detectChannel('/snap/bin/chromium')).toBe('snap');
    expect(detectChannel('/var/lib/flatpak/exports/bin/com.google.Chrome')).toBe('flatpak');
    expect(detectChannel('/usr/bin/google-chrome')).toBe('native');
  });
});

describe('classifyChrome', () => {
  it('rejects branded Chrome 137 and newer', () => {
    const verdict = classifyChrome('/usr/bin/google-chrome', BRANDED_158);
    expect(verdict.flavor).toBe('branded-chrome');
    expect(verdict.canLoadUnpacked).toBe(false);
    expect(verdict.reason).toContain('137');
  });

  it('accepts branded Chrome older than 137', () => {
    expect(classifyChrome('/usr/bin/google-chrome', BRANDED_136).canLoadUnpacked).toBe(true);
  });

  it('accepts Chrome for Testing and Chromium', () => {
    expect(classifyChrome('/tmp/cft/chrome', CFT_158)).toMatchObject({
      flavor: 'chrome-for-testing',
      canLoadUnpacked: true,
    });
    expect(classifyChrome('/usr/bin/chromium', CHROMIUM_140)).toMatchObject({
      flavor: 'chromium',
      canLoadUnpacked: true,
    });
  });

  it('rejects snap and flatpak builds even when the version looks usable', () => {
    expect(classifyChrome('/snap/bin/chromium', CHROMIUM_140).canLoadUnpacked).toBe(false);
    expect(
      classifyChrome('/var/lib/flatpak/exports/bin/com.google.Chrome', BRANDED_136).canLoadUnpacked,
    ).toBe(false);
  });

  it('does not assume unpacked support when the version is unknown', () => {
    expect(classifyChrome('/usr/bin/chrome', null).canLoadUnpacked).toBe(false);
  });
});

describe('classifyFirefox', () => {
  it('accepts native, snap, and flatpak builds', () => {
    expect(classifyFirefox('/usr/bin/firefox', FIREFOX_161)).toMatchObject({
      flavor: 'firefox',
      canLoadUnpacked: true,
    });
    // web-ext installs Firefox add-ons over remote debugging, not a CLI switch,
    // so sandboxed builds can load the extension (verified with snap Firefox).
    expect(classifyFirefox('/snap/bin/firefox', FIREFOX_161).canLoadUnpacked).toBe(true);
    expect(
      classifyFirefox('/var/lib/flatpak/exports/bin/org.mozilla.firefox', FIREFOX_161)
        .canLoadUnpacked,
    ).toBe(true);
  });

  it('rejects a native build whose version could not be read', () => {
    expect(classifyFirefox('/usr/bin/firefox', null).canLoadUnpacked).toBe(false);
  });
});

describe('detectBrowsers', () => {
  it('prefers CHROME_PATH over the well-known locations', () => {
    const result = detectBrowsers({
      env: { CHROME_PATH: '/opt/custom/chrome' },
      isFile: fakeFs(['/opt/custom/chrome', '/usr/bin/google-chrome']),
      readVersion: fakeVersion(BRANDED_158),
      chromeCandidates: ['/usr/bin/google-chrome'],
      firefoxCandidates: [],
    });

    expect(result.chrome?.path).toBe('/opt/custom/chrome');
    expect(result.chrome?.major).toBe(158);
    expect(result.chrome?.channel).toBe('native');
  });

  it('prefers a usable Chrome for Testing over branded Chrome', () => {
    const files = ['/tmp/cft/chrome', '/usr/bin/google-chrome'];
    const result = detectBrowsers({
      env: {},
      isFile: fakeFs(files),
      readVersion: (path) => (path === '/tmp/cft/chrome' ? CFT_158 : BRANDED_158),
      chromeCandidates: files,
      firefoxCandidates: [],
    });

    expect(result.chrome?.path).toBe('/tmp/cft/chrome');
    expect(result.chrome?.canLoadUnpacked).toBe(true);
    expect(webExtConfig(result).disabled).toBeUndefined();
  });

  it('warns when only branded Chrome is installed', () => {
    const result = detectBrowsers({
      env: {},
      isFile: fakeFs(['/usr/bin/google-chrome']),
      readVersion: fakeVersion(BRANDED_158),
      chromeCandidates: ['/usr/bin/google-chrome'],
      firefoxCandidates: [],
    });

    expect(result.chrome).toMatchObject({
      path: '/usr/bin/google-chrome',
      major: 158,
      flavor: 'branded-chrome',
      canLoadUnpacked: false,
    });
    expect(result.notes.map((note) => note.message).join(' ')).toContain(
      'Chrome 137+ removed --load-extension',
    );
    expect(webExtConfig(result).disabled).toBe(true);
  });

  it('warns when chrome resolves to a snap build', () => {
    const result = detectBrowsers({
      env: {},
      isFile: fakeFs(['/snap/bin/chromium']),
      readVersion: fakeVersion(CHROMIUM_140),
      chromeCandidates: ['/snap/bin/chromium'],
      firefoxCandidates: [],
    });

    expect(result.chrome?.channel).toBe('snap');
    expect(result.chrome?.canLoadUnpacked).toBe(false);
    expect(result.notes.map((note) => note.message).join(' ')).toMatch(/snap build/);
  });

  it('reports both browsers missing without throwing', () => {
    const result = detectBrowsers({
      env: {},
      isFile: () => false,
      readVersion: fakeVersion(''),
      chromeCandidates: [],
      firefoxCandidates: [],
    });

    expect(result.chrome).toBeNull();
    expect(result.firefox).toBeNull();
    expect(result.notes).toHaveLength(2);
    expect(result.notes.map((note) => note.message).join(' ')).toContain('No chrome binary found');
    const config = webExtConfig(result);
    expect(config.disabled).toBe(true);
    expect(config.binaries).toBeUndefined();
  });
});

describe('webExtConfig', () => {
  const chrome = {
    path: '/tmp/cft/chrome',
    version: CFT_158,
    major: 158,
    channel: 'native' as const,
    flavor: 'chrome-for-testing' as const,
    canLoadUnpacked: true,
  };
  const branded = {
    path: '/usr/bin/google-chrome',
    version: BRANDED_158,
    major: 158,
    channel: 'native' as const,
    flavor: 'branded-chrome' as const,
    canLoadUnpacked: false,
  };
  const firefox = {
    path: '/usr/bin/firefox',
    version: FIREFOX_161,
    major: 161,
    channel: 'native' as const,
    flavor: 'firefox' as const,
    canLoadUnpacked: true,
  };

  it('selects only the chrome binary for a Chrome run', () => {
    expect(webExtConfig({ chrome, firefox, notes: [] })).toEqual({
      keepProfileChanges: true,
      binaries: { chrome: '/tmp/cft/chrome' },
      chromiumProfile: '.dev/chrome-profile',
    });
  });

  it('selects only the firefox binary for a Firefox run', () => {
    expect(webExtConfig({ chrome, firefox, notes: [] }, { target: 'firefox' })).toEqual({
      keepProfileChanges: true,
      binaries: { firefox: '/usr/bin/firefox' },
      firefoxProfile: '.dev/firefox-profile',
    });
  });

  it('does not launch Chrome when only Firefox is available', () => {
    expect(webExtConfig({ chrome: null, firefox, notes: [] }).disabled).toBe(true);
    expect(
      webExtConfig({ chrome: null, firefox, notes: [] }, { target: 'firefox' }).binaries,
    ).toEqual({ firefox: '/usr/bin/firefox' });
  });

  it('does not launch a browser when only branded Chrome is installed', () => {
    expect(webExtConfig({ chrome: branded, firefox: null, notes: [] }).disabled).toBe(true);
  });

  it('does not launch a browser when there is no display', () => {
    expect(webExtConfig({ chrome, firefox, notes: [] }, { display: false })).toEqual({
      disabled: true,
    });
    expect(
      webExtConfig({ chrome, firefox, notes: [] }, { display: false, target: 'firefox' }),
    ).toEqual({ disabled: true });
  });

  it('accepts a snap Firefox for Firefox runs', () => {
    const snapFirefox = {
      path: '/snap/bin/firefox',
      version: FIREFOX_161,
      major: 161,
      channel: 'snap' as const,
      flavor: 'firefox' as const,
      canLoadUnpacked: true,
    };
    const config = webExtConfig(
      { chrome: null, firefox: snapFirefox, notes: [] },
      { target: 'firefox' },
    );
    expect(config.disabled).toBeUndefined();
    expect(config.binaries).toEqual({ firefox: '/snap/bin/firefox' });
  });

  it('points at the documented install command', () => {
    expect(BROWSER_INSTALL_HINT).toBe('npx @puppeteer/browsers install chrome@stable');
  });
});

describe('targetBrowser', () => {
  it('defaults to chrome', () => {
    expect(targetBrowser(['dev'])).toBe('chrome');
    expect(targetBrowser(['-b', 'chrome'])).toBe('chrome');
  });

  it('reads both -b and --browser forms', () => {
    expect(targetBrowser(['-b', 'firefox'])).toBe('firefox');
    expect(targetBrowser(['--browser', 'firefox'])).toBe('firefox');
    expect(targetBrowser(['--browser=firefox'])).toBe('firefox');
  });
});

describe('hasDisplay', () => {
  it('detects X11 and Wayland sessions', () => {
    expect(hasDisplay({ DISPLAY: ':0' }, 'linux')).toBe(true);
    expect(hasDisplay({ WAYLAND_DISPLAY: 'wayland-0' }, 'linux')).toBe(true);
  });

  it('reports no display for a headless agent shell', () => {
    expect(hasDisplay({}, 'linux')).toBe(false);
  });

  it('always allows a browser window on desktop platforms', () => {
    expect(hasDisplay({}, 'darwin')).toBe(true);
    expect(hasDisplay({}, 'win32')).toBe(true);
  });
});
