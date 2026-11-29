import { defineContentScript } from '#imports';

/**
 * Registered at runtime instead of being injected into every page by the
 * manifest, so the scaffold does not require broad host permissions.
 *
 * The page-translation feature will register this script when the user asks
 * for it, or for sites with explicit host permission.
 */
export default defineContentScript({
  // No manifest match patterns: registration happens at runtime with
  // browser.scripting, so no broad host permissions are requested up front.
  matches: [],
  registration: 'runtime',
  runAt: 'document_idle',
  main() {
    // Page and selection translation will be wired here.
  },
});
