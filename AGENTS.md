# AGENTS.md

Guidance for coding agents working in this repo. Keep it true: if you change a command, a rule, or a gotcha, update this file in the same change. Product overview and roadmap are in `README.md`. Progress is in `git log`, not in docs.

## Commands

Use pnpm (`packageManager` is `pnpm@12.21.0`). CI runs Node 24.

```bash
pnpm install # postinstall runs `wxt prepare`
pnpm dev # Chrome dev build, extension loaded into `.dev/chrome-profile`
pnpm dev:firefox # Firefox dev build
pnpm lint # biome check . (also checks Markdown and CSS)
pnpm format # biome check --write .
pnpm typecheck # wxt prepare + svelte-check
pnpm test # vitest run
pnpm test:coverage # vitest run --coverage
pnpm build # .output/chrome-mv3
pnpm build:firefox # .output/firefox-mv3
pnpm check:manifest # asserts both built manifests (permissions, hosts, version)
pnpm verify # every gate above, in CI order
```

Before you ask for a merge, `pnpm verify` must pass: it runs lint, typecheck, test, both builds, and the manifest check. Do not disable lint rules to get a pass.

## Dev loop

`pnpm dev`/`pnpm dev:firefox` resolve a binary for their own target (`scripts/dev/browser.ts`): `CHROME_PATH`/`FIREFOX_PATH` first, then well-known installs. A Chrome run never launches Firefox, and vice versa. Chrome search order is Chrome for Testing under `.cache/chrome-for-testing` or `~/.cache/puppeteer`, system Chromium, then branded Chrome. Firefox uses the system install or snap/Flatpak: web-ext installs the temporary add-on over remote debugging, so sandboxed Firefox works (verified with snap Firefox 161). Profiles live in `.dev/` and survive restarts, so logins and settings stick between runs. Chrome 137+ branded builds cannot load an unpacked extension from the command line; when only those are installed, `pnpm dev` builds and watches without launching a browser and prints the unpacked path to load manually. Install a usable Chrome with `npx @puppeteer/browsers install chrome@stable`.

Without a display (`DISPLAY`/`WAYLAND_DISPLAY` unset, as in an agent shell), the browser is not started: `pnpm dev` builds, watches, and prints the unpacked path to load manually. Agents cannot smoke-test UI that way — verify logic with `pnpm test`, and leave window-level checks to a human with a graphical session.

## Workflow

1. List the files you will create or change. Identify pure logic that can be tested without a browser, and browser behavior that needs a manual smoke test.
2. Write tests for pure logic first or alongside the code: schema validation and migrations, settings serialization, batch queue behavior, cache keys and hashes, site-rule matching, text and selection heuristics, error mapping.
3. Implement in small steps. Keep the gates green after each step.
4. Do not start a feature until the feature it depends on is merged and passing the gates.

## Architecture rules

- `src/core/`: no Svelte, no DOM traversal, no `window`/`document`. Storage and IndexedDB are fine.
- `src/features/`: DOM and browser behavior.
- `src/entrypoints/`: only wires browser APIs to features.
- `src/ui/`: never imports `browser.*` and never calls a provider.
- Provider HTTP calls live only in `src/core/translation/engines/*`, reached through the background. Nothing else calls `fetch` to a provider.
- Content scripts and UI talk to the background only through typed messages in `src/core/messaging/contracts.ts`, using the single messenger in `messenger.ts`. Never use raw message-name strings outside the protocol map.
- Recoverable failures return `{ ok: false, error }`. Do not throw across the messaging boundary. `@webext-core/messaging` does not keep custom error classes, so serialize errors.
- Cancel translation with a `context` ID, never by matching text.

## Conventions

- Svelte 5 only, with runes (`$state`, `$props`). No CSS framework, React, or Vue.
- Reuse `src/ui/components/` (`Button`, `Switch`, `ThemeToggle`, `Logo`) before adding a component.
- Style with semantic `--ll-*` tokens from `src/ui/theme/`. Raw color values belong in `tokens.css`.
- All user-facing strings go in `src/locales/*.yml` and are read with `t('key')` from `@/core/i18n` (or `@/ui/i18n.svelte` inside components). Every locale defines every `en.yml` key.
- Modules are kebab-case. Svelte components are PascalCase.
- Message names are `domain.action` (for example `translation.batch`, `page.getStatus`).
- Error codes are lowercase snake_case (for example `rate_limited`).
- No `console.log` in `src/`. Gate any debug output on `import.meta.env.DEV`.
- Render provider output as text, never with `{@html}`.

## Gotchas (verified in this repo)

**Worktrees.** `node_modules`, `.output`, and `.wxt` are ignored and not shared. Run `pnpm install` in every new worktree. Worktrees branch from commits, so commit first; uncommitted files are not in a new worktree. For parallel work, use one worktree per agent and branch: two agents must never edit the same worktree or branch. Treat `main` as integration-only while parallel work is active. Give each worktree a distinct dev-server port when browsers run concurrently; `.dev` profiles are already per-worktree. Remove a worktree with `git worktree remove <path>` once its branch is merged (or patch-equivalent in `main`), then delete the branch.

**Biome checks Markdown.** `pnpm lint` fails on Markdown tables that are not formatted. Run `pnpm format` on any `.md` you edit.

**Bing has no SDK adapter.** `anylang` v4 has no Bing translator. `src/core/translation/engines/bing.ts` calls the keyless web endpoint directly. Do not add an Azure key path. The Bing endpoint is unofficial and can break.

**Yandex import path.** Import `anylang/esm/translators/unstable/YandexTranslator` directly. The `unstable/index` re-export does not include it.

**Yandex limits.** Each batch is capped at 15 s, then Yandex fails fast for 60 s. Timeouts and 429s map to `rate_limited`. `Invalid SID` maps to `engine_unavailable`. Keep these numbers in sync with `yandex.ts`.

**Use the anylang scheduler once.** `Scheduler.translate` already batches. Do not batch again in the background.

**Cache keys include the engine.** `SchedulerWithCache`'s cache key does not include the engine, so the cache instance must. Always include engine, source language, and target language.

**Editing locale YAML.** `src/locales/*.yml` is parsed at build time by `scripts/vite-plugin-locales.mjs` and emitted as a JSON module, so no YAML parser reaches the bundle. Malformed YAML, list values, and non-string scalars (YAML reads bare `yes`/`no`/`1.2` as booleans/numbers) fail the build. Edit these files with the `yaml` package's Document API — `parseDocument` → `setIn`/`deleteIn` → `toString({ indent: 2 })` — or a patch that copies the existing indentation exactly; never re-indent a block by hand. Nesting is two spaces per level. Every locale must define every `en.yml` key: `tests/unit/i18n.test.ts` parses the files the same way the build does and fails on a missing key, a key `t()` is called with, or a key `en.yml` does not have. Placeholders are `$1` (positional) and `$name` (named, for example `$targetLanguage`).

**Biome and Svelte.** `biome.json` disables `noUnusedImports`/`noUnusedVariables` for `**/*.svelte`. That is deliberate: Biome flags props and imports used only in markup (verified on `Field.svelte`, `Logo.svelte`, `Popover.svelte`), so enabling the rules produces false positives. `svelte-check` is the authority for component code.

**Coverage.** `pnpm test:coverage` counts every `src/**` file, including ones no test imports, and enforces the thresholds in `vitest.config.ts`. Raise them as tests land; do not lower them to pass.

**Dev browser.** Chrome 137+ branded builds refuse `--load-extension`, and the old `--disable-features=DisableLoadExtensionCommandLineSwitch` escape hatch is gone in current stable (158 here). Only Chromium or Chrome for Testing can launch the unpacked Chrome build; never re-add the feature flag: it does nothing and hides a dead dev loop. Firefox is different: web-ext installs the add-on over remote debugging, so `pnpm dev:firefox` works with snap and Flatpak Firefox (verified with snap Firefox 161) and `scripts/dev/browser.ts` allows them. Chrome snap/Flatpak builds still cannot load unpacked extensions. The launcher is target-aware: when only Firefox is usable, `pnpm dev` refuses to launch instead of opening a Chrome with no extension, while `pnpm dev:firefox` still works.

**Manifest.** Firefox minimum is 140 (`strict_min_version`), and `data_collection_permissions` with `websiteContent` is required because page text is sent to providers. Host permissions are the exact provider hosts only. Do not add `<all_urls>`. Adding a host is a manifest change and a store review. `pnpm check:manifest` asserts both built manifests; expected permissions are `storage`, `activeTab`, `scripting`, plus `contextMenus` on Chrome or `menus` on Firefox. Update the checker in the same change as any intentional permission change.

**Background listeners.** Register `browser.runtime`/messaging listeners synchronously at module top level. Do not register them after an `await` or inside `onInstalled`. Do not keep translation state only in module variables, because the MV3 worker can restart. The worker can stop after about 30 seconds idle.

**Content script receiver errors.** Content scripts may not be injected yet, so "no receiver" errors are normal. Handle them.

**Permissions and restricted pages.**

- `activeTab` is a transient grant from a user gesture (action click, context menu, command). It is lost on navigation and when the tab closes. Re-check and re-inject on each user action.
- `optional_host_permissions` are not granted automatically. Request them from a user gesture with `browser.permissions.request({ origins: [...] })`. Never on page load.
- Content-script `fetch` obeys page CORS rules, so provider calls stay in the background.
- `chrome://`, `edge://`, `about:`, `view-source:`, the Chrome Web Store, and Firefox add-on pages cannot be scripted. Return `restricted_page` with a friendly message.
- `file://` and PDF viewer pages need the user's explicit "Allow access to file URLs" setting. Do not assume injection works.
- Firefox uses the `menus` API and Chrome uses `contextMenus`. Feature-detect (`browser.menus ?? browser.contextMenus`) and test both builds.

**IndexedDB cache.** It persists across MV3 worker restarts, so it is the right place for the translation cache. It can fail in private browsing or when quota is exceeded: catch and continue without cache. Cache values must be structured-cloneable. Store translated text only, not HTML. Store a TTL and delete expired entries on read. `localStorage` is not available in the service worker.

**Tests.** `vitest.config.ts` uses `WxtVitest()`, and `tests/setup.ts` calls `fakeBrowser.reset()` before each test. Put DOM tests under `// @vitest-environment happy-dom`. Inject a fake fetcher or fake engine. Never hit real providers from tests. Tests mirror `src/` under `tests/unit/`. `happy-dom` returns zero rects from `getBoundingClientRect`, so stub rects in selection tests. `IntersectionObserver` and `MutationObserver` callbacks are async, so use `vi.waitFor`. `fakeBrowser` does not implement every API; stub the missing ones.

**Privacy.** Do not log translated page text in production. Do not use `storage.sync` for secrets. Do not bundle API keys. Do not add analytics or remote logging.

## Git

Do not commit, push, or create branches unless the user asks. Do not add planning, status, or report documents to the repo; put durable rules here and facts in `README.md`.
