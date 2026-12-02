import { browser } from '#imports';

/** Whether the optional host grant for `pattern` is already active. */
export async function hasOriginPermission(pattern: string): Promise<boolean> {
  try {
    return await browser.permissions.contains({ origins: [pattern] });
  } catch {
    return false;
  }
}

/**
 * Ask the user for the optional host grant for `pattern`.
 *
 * Must run inside a user gesture (a click handler). Denial or an API failure
 * resolves to false; the caller keeps the rule and shows "Permission needed".
 */
export async function requestOriginPermission(pattern: string): Promise<boolean> {
  try {
    return await browser.permissions.request({ origins: [pattern] });
  } catch {
    return false;
  }
}

/** Drop a previously granted host permission. Resolves false if none was held. */
export async function removeOriginPermission(pattern: string): Promise<boolean> {
  try {
    return await browser.permissions.remove({ origins: [pattern] });
  } catch {
    return false;
  }
}
