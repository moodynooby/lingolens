#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');

const BASE_PERMISSIONS = ['storage', 'activeTab', 'scripting'];
const EXPECTED_HOST_PERMISSIONS = [
  'https://translate.googleapis.com/*',
  'https://translate.google.com/*',
  'https://www.bing.com/*',
  'https://translate.yandex.net/*',
  'https://translate.yandex.ru/*',
];
const EXPECTED_OPTIONAL_HOST_PERMISSIONS = ['*://*/*'];
const EXPECTED_FIREFOX_MIN_VERSION = '140.0';
const REQUIRED_DATA_COLLECTION = 'websiteContent';

const MANIFESTS = [
  // Chrome exposes the menu API as contextMenus; Firefox calls it menus.
  { label: 'Chrome', path: '.output/chrome-mv3/manifest.json', menuPermission: 'contextMenus' },
  { label: 'Firefox', path: '.output/firefox-mv3/manifest.json', menuPermission: 'menus' },
];

const problems = [];

function quote(value) {
  return JSON.stringify(value) ?? String(value);
}

function sameItems(actual, expected) {
  if (!Array.isArray(actual) || actual.length !== expected.length) return false;
  const actualSorted = [...actual].sort();
  const expectedSorted = [...expected].sort();
  return actualSorted.every((item, index) => item === expectedSorted[index]);
}

function expectItems(where, label, actual, expected) {
  if (sameItems(actual, expected)) return;
  problems.push(
    `${where}: ${label} must be exactly ${quote(expected)} (order-insensitive), got ${quote(actual)}.`,
  );
}

function expectValue(where, label, actual, expected) {
  if (actual === expected) return;
  problems.push(`${where}: ${label} must be ${quote(expected)}, got ${quote(actual)}.`);
}

async function readManifest(target) {
  const absolutePath = resolve(ROOT, target.path);
  let text;
  try {
    text = await readFile(absolutePath, 'utf8');
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    problems.push(`${target.label}: cannot read ${target.path}: ${reason}. Run the build first.`);
    return null;
  }

  try {
    return { manifest: JSON.parse(text), text };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    problems.push(`${target.label}: ${target.path} is not valid JSON: ${reason}`);
    return null;
  }
}

function checkFirefoxSettings(where, manifest) {
  const gecko = manifest.browser_specific_settings?.gecko;
  if (!gecko || typeof gecko !== 'object') {
    problems.push(`${where}: missing browser_specific_settings.gecko.`);
    return;
  }

  expectValue(
    where,
    'browser_specific_settings.gecko.strict_min_version',
    gecko.strict_min_version,
    EXPECTED_FIREFOX_MIN_VERSION,
  );

  const required = gecko.data_collection_permissions?.required;
  if (!Array.isArray(required) || !required.includes(REQUIRED_DATA_COLLECTION)) {
    problems.push(
      `${where}: browser_specific_settings.gecko.data_collection_permissions.required ` +
        `must contain ${quote(REQUIRED_DATA_COLLECTION)}, got ${quote(required)}.`,
    );
  }
}

const packageJson = JSON.parse(await readFile(resolve(ROOT, 'package.json'), 'utf8'));

for (const target of MANIFESTS) {
  const loaded = await readManifest(target);
  if (!loaded) continue;

  const { manifest, text } = loaded;
  const where = `${target.label} (${target.path})`;

  expectItems(where, 'permissions', manifest.permissions, [
    ...BASE_PERMISSIONS,
    target.menuPermission,
  ]);
  expectItems(where, 'host_permissions', manifest.host_permissions, EXPECTED_HOST_PERMISSIONS);
  expectItems(
    where,
    'optional_host_permissions',
    manifest.optional_host_permissions,
    EXPECTED_OPTIONAL_HOST_PERMISSIONS,
  );
  expectValue(where, 'version', manifest.version, packageJson.version);

  if (text.includes('<all_urls>')) {
    problems.push(`${where}: manifest contains the forbidden '<all_urls>' string.`);
  }

  if (target.label === 'Firefox') {
    checkFirefoxSettings(where, manifest);
  }
}

if (problems.length > 0) {
  console.error(`Manifest check failed with ${problems.length} problem(s):`);
  for (const problem of problems) {
    console.error(`  - ${problem}`);
  }
  process.exit(1);
}

console.log(
  `Manifest check passed for ${MANIFESTS.map((target) => target.path).join(', ')} ` +
    `(version ${packageJson.version}).`,
);
