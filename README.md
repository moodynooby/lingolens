# LingoLens

**Smart Translate Web Pages**

LingoLens is a modern, cross-browser translation extension built from scratch. It is designed around a small, explicit codebase: typed settings, a single background service worker, isolated content-script UI, and a centralized design-token theme system.

## Why a rewrite

The old extension used Manifest V2, gulp, Babel, core-js polyfills, a persistent background page, and a large CSS framework. None of that is carried over here.

This repo uses:

- **Manifest V3** for Chrome and Firefox
- **WXT** for entrypoints, manifest generation, HMR, and cross-browser builds
- **TypeScript** with strict settings
- **Svelte 5** for popup, options, and in-page UI
- **Plain CSS + design tokens** instead of a CSS framework
- **pnpm** for deterministic installs
- **Biome** for linting and formatting
- **Vitest** for unit tests

## Getting started

```bash
pnpm install
pnpm dev:doctor # confirm the browser `pnpm dev` will use
pnpm dev # Chrome dev build
pnpm dev:firefox # Firefox dev build
```

`pnpm dev` and `pnpm dev:firefox` resolve a browser for their own target and use a development profile under `.dev/`. Chrome prefers Chromium or Chrome for Testing: branded builds 137+ refuse `--load-extension`, so with only those installed, or with no graphical session, the dev server builds and watches and prints the unpacked path to load manually. Firefox works with snap/Flatpak installs too, because web-ext installs the temporary add-on over remote debugging. `pnpm dev:doctor` prints both targets' resolved binaries and reasons. `pnpm verify` runs every gate the CI runs.

Contributors and coding agents: read [`AGENTS.md`](AGENTS.md) for commands, architecture rules, and known gotchas.

Production builds:

```bash
pnpm build
pnpm build:firefox
pnpm zip
pnpm zip:firefox
```

Quality checks:

```bash
pnpm lint
pnpm typecheck
pnpm test
```

## Project structure

```text
src/
├─ entrypoints/          # Thin browser entrypoints
│  ├─ background.ts      # Service worker / Firefox event page
│  ├─ content.ts         # Runtime-registered no-op page/selection bootstrap
│  ├─ popup/             # Popup Svelte app
│  └─ options/           # Options Svelte app
├─ core/                 # Framework-agnostic domain logic
│  ├─ messaging/         # Typed message contracts
│  ├─ settings/          # Settings schema + typed storage
│  └─ translation/       # Engine interface, Google/Bing/Yandex adapters, cache
├─ features/             # DOM/browser features (page and selection translation)
├─ ui/
│  ├─ components/        # Shared Svelte primitives
│  └─ theme/             # Design tokens, themes, base styles
├─ shared/               # Cross-cutting types and helpers
├─ assets/               # Source assets (icon source)
└─ locales/              # Typed i18n messages
```

The boundaries matter:

- `entrypoints/` only connects browser APIs to features.
- `core/` has no DOM or Svelte dependency and is easy to test.
- `features/` owns page translation, selection translation, and site rules.
- `ui/` owns the design system and shared components; it never calls `browser.*`.
- The background owns translation network calls and caching. Content scripts never call providers directly.

The content-script entrypoint uses `registration: 'runtime'` with no manifest match patterns, so it is not injected anywhere by default and no broad host permissions are requested up front. Page translation injects it on demand with `browser.scripting.executeScript` from a user gesture.

## Theming

The theme is centralized in `src/ui/theme/`:

- `tokens.css` — primitive values: colors, spacing, radii, typography, motion, layers.
- `themes.css` — semantic tokens such as `--ll-bg`, `--ll-surface`, `--ll-text`, `--ll-accent`, and `--ll-border`.
- `base.css` — reset, focus styles, selection, reduced-motion handling.
- `apply-theme.ts` — applies the stored `system | light | dark` preference.

All tokens use the `--ll-` prefix so injected UI cannot collide with a host page. Semantic colors use CSS `light-dark()` with `color-scheme`, which means the system theme follows the OS without JavaScript and there is no wrong-theme flash.

Components must consume semantic tokens only. Raw values belong in `tokens.css`.

In-page UI (the selection popover) uses WXT's `createShadowRootUi` with `cssInjectionMode: 'ui'`. The theme stylesheet is injected into the shadow root and `data-theme` is set on the shadow host, so the same design system works inside hostile page styles.

## AI-ready translation architecture

Every provider implements one interface:

```ts
interface TranslationEngine {
  readonly id: string;
  readonly label: string;
  translate(request: TranslationRequest): Promise<TranslationResult>;
}
```

The background service worker owns the registry, batching, retries, and cache. Adding an AI provider later means adding one adapter under `src/core/translation/engines/` and registering it — no popup, options, or content-script rewrite.

## Roadmap

1. Settings schema, typed storage, and i18n foundation
2. Translation engine interface, Google/Bing/Yandex adapters, and cache (all keyless)
3. Page translation: DOM walking, batching, restore, mutation observer
4. Selection translation: shadow-root popover and context-menu/hotkey triggers
5. Site rules, auto-translate permissions, and shortcuts
6. AI translation providers
7. Optional: PDF translation and text-to-speech

## License

Mozilla Public License 2.0. See [LICENSE](LICENSE).
