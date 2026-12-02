import { describe, expect, it } from 'vitest';
import {
  chromiumSwitches,
  detectBrowsers,
  detectChannel,
  hasDisplay,
  LOAD_UNPACKED_SWITCH,
  parseVersionMajor,
  webExtConfig,
} from '../../scripts/dev/browser.ts';

const fakeFs = (present: string[]) => (path: string) => present.includes(path);

describe('parseVersionMajor', () => {
  it('reads the major from each vendor format', () => {
    expect(parseVersionMajor('Google Chrome 158.0.8127.107')).toBe(158);
    expect(parseVersionMajor('Chromium 137.0.7151.6')).toBe(137);
    expect(parseVersionMajor('Mozilla Firefox 142.0.1')).toBe(142);
  });

  it('returns null instead of guessing when the output is odd', () => {
    expect(parseVersionMajor('')).toBeNull();
    expect(parseVersionMajor('not a version')).toBeNull();
    expect(parseVersionMajor(null)).toBeNull();
  });
});

describe('detectChannel', () => {
  it('flags sandboxed distributions', () => {
    expect(detectChannel('/snap/bin/chromium')).toBe('snap');
    expect(detectChannel('/var/lib/flatpak/exports/bin/com.google.Chrome')).toBe('flatpak');
    expect(detectChannel('/usr/bin/google-chrome')).toBe('native');
  });
});

describe('chromiumSwitches', () => {
  it('adds the load-unpacked escape hatch for Chrome 137 and newer', () => {
    expect(chromiumSwitches(158)).toEqual([LOAD_UNPACKED_SWITCH]);
    expect(chromiumSwitches(137)).toEqual([LOAD_UNPACKED_SWITCH]);
  });

  it('leaves older Chrome alone', () => {
    expect(chromiumSwitches(130)).toEqual([]);
  });

  it('keeps the switch when the version could not be read', () => {
    expect(chromiumSwitches(null)).toEqual([LOAD_UNPACKED_SWITCH]);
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

describe('detectBrowsers', () => {
  const version = (value: string) => () => value;

  it('prefers CHROME_PATH over the well-known locations', () => {
    const result = detectBrowsers({
      env: { CHROME_PATH: '/opt/custom/chrome' },
      isFile: fakeFs(['/opt/custom/chrome', '/usr/bin/google-chrome']),
      readVersion: version('Google Chrome 158.0.1.2'),
    });

    expect(result.chrome?.path).toBe('/opt/custom/chrome');
    expect(result.chrome?.major).toBe(158);
    expect(result.chrome?.channel).toBe('native');
  });

  it('warns when chrome resolves to a snap build', () => {
    const result = detectBrowsers({
      env: {},
      isFile: fakeFs(['/snap/bin/chromium']),
      readVersion: version('Chromium 140.0.1.2'),
    });

    expect(result.chrome?.channel).toBe('snap');
    expect(result.notes.map((note: { message: string }) => note.message).join()).toMatch(
      /snap build/,
    );
  });

  it('reports both browsers missing without throwing', () => {
    const result = detectBrowsers({ env: {}, isFile: () => false, readVersion: version('') });

    expect(result.chrome).toBeNull();
    expect(result.firefox).toBeNull();
    expect(result.notes).toHaveLength(2);
    expect(webExtConfig(result).binaries).toBeUndefined();
  });
});

describe('webExtConfig', () => {
  it('passes the detected chrome binary and switches to web-ext', () => {
    const config = webExtConfig({
      chrome: { path: '/usr/bin/google-chrome', version: 'x', major: 158, channel: 'native' },
      firefox: null,
      notes: [],
    });

    expect(config.binaries).toEqual({ chrome: '/usr/bin/google-chrome' });
    expect(config.chromiumArgs).toEqual([LOAD_UNPACKED_SWITCH]);
    expect(config.chromiumProfile).toBe('.dev/chrome-profile');
  });

  it('adds the firefox binary only when firefox exists', () => {
    const config = webExtConfig({
      chrome: null,
      firefox: { path: '/usr/bin/firefox', version: 'x', major: 142, channel: 'native' },
      notes: [],
    });

    expect(config.binaries).toEqual({ firefox: '/usr/bin/firefox' });
    expect(config.chromiumArgs).toBeUndefined();
    expect(config.firefoxProfile).toBe('.dev/firefox-profile');
  });

  it('does not launch a browser when there is no display', () => {
    const config = webExtConfig(
      {
        chrome: { path: '/usr/bin/google-chrome', version: 'x', major: 158, channel: 'native' },
        firefox: null,
        notes: [],
      },
      { display: false },
    );

    expect(config).toEqual({ disabled: true });
  });
});
