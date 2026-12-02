<script lang="ts">
import { onMount } from 'svelte';
import { browser } from '#imports';
import { messenger } from '@/core/messaging/messenger';
import {
  defaultSettings,
  type EngineId,
  engineIds,
  type Settings,
  type SiteRule,
  type SiteRuleMode,
  type UiLanguage,
} from '@/core/settings/schema';
import { getLanguageLabel, languageOptions } from '@/core/translation/languages';
import { validateSitePattern } from '@/features/site-rules/normalize';
import {
  hasOriginPermission,
  removeOriginPermission,
  requestOriginPermission,
} from '@/features/site-rules/permissions';
import Button from '@/ui/components/Button.svelte';
import Field from '@/ui/components/Field.svelte';
import Logo from '@/ui/components/Logo.svelte';
import Select from '@/ui/components/Select.svelte';
import Switch from '@/ui/components/Switch.svelte';
import ThemeToggle from '@/ui/components/ThemeToggle.svelte';
import { applyDocumentLanguage, getResolvedLocale, supportedUiLocales, t } from '@/ui/i18n.svelte';
import { settingsStore } from '@/ui/stores/settings';

type Section = 'general' | 'appearance' | 'translation' | 'sites' | 'shortcuts' | 'about';

let activeSection = $state<Section>('general');
let settings = $state<Settings>(defaultSettings);
let ready = $state(false);
let permissionState = $state<Record<string, boolean>>({});
let sitePattern = $state('');
let siteMode = $state<SiteRuleMode>('always');
let siteError = $state('');
let commands = $state<{ name?: string; description?: string; shortcut?: string }[]>([]);
let clearingCache = $state(false);
let shortcutNotice = $state('');

const sections: { id: Section; label: () => string }[] = [
  { id: 'general', label: () => t('options.general') },
  { id: 'appearance', label: () => t('options.appearance') },
  { id: 'translation', label: () => t('options.translation') },
  { id: 'sites', label: () => t('options.sites') },
  { id: 'shortcuts', label: () => t('options.shortcuts') },
  { id: 'about', label: () => t('options.about') },
];

const manifest = browser.runtime.getManifest();

const sourceLanguageOptions = $derived([
  { value: 'auto', label: t('options.autoDetect') },
  ...languageOptions(),
]);

const targetLanguageOptions = $derived(languageOptions());

const engineOptions = $derived(
  engineIds.map((id) => ({
    value: id,
    label: t(`options.engineNames.${id}` as never),
  })),
);

const themeOptions = $derived([
  { value: 'system', label: t('options.themeSystem') },
  { value: 'light', label: t('options.themeLight') },
  { value: 'dark', label: t('options.themeDark') },
]);

const uiLanguageOptions = $derived([
  { value: 'browser', label: t('options.uiLanguageBrowser') },
  ...supportedUiLocales().map((code) => ({
    value: code,
    // Names follow the active interface language, not the browser's.
    label: getLanguageLabel(code.replace('_', '-'), getResolvedLocale().replace('_', '-')),
  })),
]);

/** `#sites` and friends deep-link from the popup's shortcuts fallback. */
function sectionFromHash(): Section | null {
  const id = location.hash.replace('#', '') as Section;
  return sections.some((section) => section.id === id) ? id : null;
}

function selectSection(id: Section): void {
  activeSection = id;
  history.replaceState(null, '', `#${id}`);
}

async function refreshPermissions(rules: SiteRule[]): Promise<void> {
  const origins = rules.filter((r) => r.mode === 'always').map((r) => r.pattern);
  const unique = [...new Set(origins)];
  if (unique.length === 0) {
    permissionState = {};
    return;
  }
  const entries = await Promise.all(
    unique.map(async (origin) => [origin, await hasOriginPermission(origin)] as const),
  );
  permissionState = Object.fromEntries(entries);
}

async function patch(partial: Partial<Settings>): Promise<void> {
  await settingsStore.patch(partial);
}

async function addSiteRule(): Promise<void> {
  siteError = '';
  let pattern: string;
  try {
    pattern = validateSitePattern(sitePattern);
  } catch {
    siteError = t('options.invalidPattern');
    return;
  }
  if (
    settings.siteRules.some(
      (existing) => existing.pattern === pattern && existing.mode === siteMode,
    )
  ) {
    sitePattern = '';
    return;
  }
  const nextRules: SiteRule[] = [
    ...settings.siteRules,
    { id: crypto.randomUUID(), pattern, mode: siteMode },
  ];
  // Ask while the click gesture is still active, then persist either way: a
  // denied grant leaves the rule visible with a "Grant permission" button.
  if (siteMode === 'always') await requestOriginPermission(pattern);
  await patch({ siteRules: nextRules });
  sitePattern = '';
  await refreshPermissions(nextRules);
}

async function removeSiteRule(rule: SiteRule): Promise<void> {
  const nextRules = settings.siteRules.filter(
    (r) => !(r.pattern === rule.pattern && r.mode === rule.mode),
  );
  await patch({ siteRules: nextRules });
  await refreshPermissions(nextRules);
}

async function requestPermission(pattern: string): Promise<void> {
  await requestOriginPermission(pattern);
  await refreshPermissions(settings.siteRules);
}

async function revokePermission(pattern: string): Promise<void> {
  await removeOriginPermission(pattern);
  await refreshPermissions(settings.siteRules);
}

async function clearCache(): Promise<void> {
  clearingCache = true;
  try {
    await messenger.sendMessage('cache.clear', {});
  } finally {
    clearingCache = false;
  }
}

async function openShortcuts(): Promise<void> {
  shortcutNotice = '';
  try {
    await browser.tabs.create({ url: 'chrome://extensions/shortcuts' });
  } catch {
    // Firefox rejects this URL; the list below stays the source of truth.
    shortcutNotice = t('options.shortcutsUnavailable');
  }
}

onMount(() => {
  const unsub = settingsStore.subscribe((value) => {
    settings = value;
    applyDocumentLanguage(value.uiLanguage);
    void refreshPermissions(value.siteRules);
  });

  void settingsStore.init().then(() => {
    ready = true;
  });

  const fromHash = sectionFromHash();
  if (fromHash) activeSection = fromHash;

  const onHashChange = () => {
    const next = sectionFromHash();
    if (next) activeSection = next;
  };
  window.addEventListener('hashchange', onHashChange);

  void browser.commands.getAll().then((result) => {
    commands = result;
  });

  return () => {
    window.removeEventListener('hashchange', onHashChange);
    unsub();
  };
});
</script>

<svelte:head>
  <title>{t('options.title')} – {t('appName')}</title>
</svelte:head>

<div class="options">
  <aside class="sidebar">
    <div class="sidebar-brand">
      <Logo size={22} />
      <span>{t('appName')}</span>
    </div>
    <nav class="nav" aria-label={t('options.title')}>
      {#each sections as section}
        <button
          type="button"
          class="nav-item"
          class:active={activeSection === section.id}
          aria-current={activeSection === section.id ? 'page' : undefined}
          onclick={() => selectSection(section.id)}
        >
          {section.label()}
        </button>
      {/each}
    </nav>
    <div class="sidebar-footer">
      <ThemeToggle />
    </div>
  </aside>

  <main class="main">
    {#if !ready}
      <p class="muted">{t('common.loading')}</p>
    {:else if activeSection === 'general'}
      <section class="section">
        <header class="section-header">
          <div>
            <h1>{t('options.general')}</h1>
            <p class="muted">{t('options.languagePreferences')}</p>
          </div>
        </header>
        <div class="card stack">
          <Select
            label={t('options.sourceLanguage')}
            options={sourceLanguageOptions}
            value={settings.sourceLanguage}
            onchange={(value) => patch({ sourceLanguage: value })}
          />
          <Select
            label={t('options.targetLanguage')}
            options={targetLanguageOptions}
            value={settings.targetLanguage}
            onchange={(value) => patch({ targetLanguage: value })}
          />
          <Select
            label={t('options.engine')}
            options={engineOptions}
            value={settings.engine}
            onchange={(value) => patch({ engine: value as EngineId })}
          />
        </div>
      </section>

    {:else if activeSection === 'appearance'}
      <section class="section">
        <header class="section-header">
          <div>
            <h1>{t('options.appearance')}</h1>
            <p class="muted">{t('options.themeDescription')}</p>
          </div>
        </header>
        <div class="card stack">
        <Select
        label={t('options.theme')}
        options={themeOptions}
        value={settings.theme}
        onchange={(value) => patch({ theme: value as Settings['theme'] })}
        />
        <Select
        label={t('options.uiLanguage')}
        options={uiLanguageOptions}
        value={settings.uiLanguage}
        onchange={(value) => patch({ uiLanguage: value as UiLanguage })}
        />
        </div>
        </section>

    {:else if activeSection === 'translation'}
      <section class="section">
        <header class="section-header">
          <div>
            <h1>{t('options.translation')}</h1>
            <p class="muted">{t('options.translationDescription')}</p>
          </div>
        </header>
        <div class="card stack">
          <Switch
            checked={settings.selectionTranslation}
            label={t('options.selectionTranslation')}
            description={t('options.selectionTranslationDescription')}
            onchange={(checked) => patch({ selectionTranslation: checked })}
          />
          <div class="divider"></div>
          <Switch
            checked={settings.autoTranslate}
            label={t('options.autoTranslate')}
            description={t('options.autoTranslateDescription')}
            onchange={(checked) => patch({ autoTranslate: checked })}
          />
          <div class="divider"></div>
          <div class="row">
            <div class="row-text">
              <span class="row-label">{t('options.clearCache')}</span>
              <span class="muted">{t('options.clearCacheDescription')}</span>
            </div>
            <Button variant="secondary" disabled={clearingCache} onclick={clearCache}>
              {clearingCache ? t('common.loading') : t('options.clearCacheAction')}
            </Button>
          </div>
        </div>
      </section>

    {:else if activeSection === 'sites'}
      <section class="section">
        <header class="section-header">
          <div>
            <h1>{t('options.sites')}</h1>
            <p class="muted">{t('options.sitesDescription')}</p>
          </div>
        </header>

        <div class="card stack">
          <form
            class="add-rule"
            onsubmit={(e) => {
              e.preventDefault();
              void addSiteRule();
            }}
          >
            <Field label={t('options.sitePattern')} for="site-pattern">
            <input
            id="site-pattern"
            class="text-input"
            type="text"
            placeholder={t('options.sitePatternPlaceholder')}
            bind:value={sitePattern}
            />
            </Field>
            <Field label={t('options.ruleBehavior')} for="site-mode">
            <select id="site-mode" class="text-input" bind:value={siteMode}>
                <option value="always">{t('options.alwaysTranslate')}</option>
                <option value="never">{t('options.neverTranslate')}</option>
              </select>
            </Field>
            <div class="add-rule-action">
              <Button type="submit" variant="primary">{t('options.addSiteRule')}</Button>
            </div>
          </form>
          {#if siteError}
            <p class="error" role="status">{siteError}</p>
          {/if}
        </div>

        <div class="card">
          {#if settings.siteRules.length === 0}
            <p class="muted">{t('options.noSiteRules')}</p>
          {:else}
            <ul class="rule-list">
              {#each settings.siteRules as rule (rule.pattern + ':' + rule.mode)}
                <li class="rule-item">
                  <div class="rule-main">
                    <span class="rule-pattern">{rule.pattern}</span>
                    <span class="rule-mode">
                      {rule.mode === 'always'
                        ? t('options.alwaysTranslate')
                        : t('options.neverTranslate')}
                    </span>
                  </div>
                  <div class="rule-actions">
                    {#if rule.mode === 'always'}
                      {#if permissionState[rule.pattern]}
                        <Button
                          variant="ghost"
                          size="sm"
                          onclick={() => revokePermission(rule.pattern)}
                        >
                          {t('options.revokePermission')}
                        </Button>
                      {:else}
                        <Button
                          variant="secondary"
                          size="sm"
                          onclick={() => requestPermission(rule.pattern)}
                        >
                          {t('options.grantPermission')}
                        </Button>
                      {/if}
                    {/if}
                    <Button variant="ghost" size="sm" onclick={() => removeSiteRule(rule)}>
                      {t('options.removeSiteRule')}
                    </Button>
                  </div>
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      </section>

    {:else if activeSection === 'shortcuts'}
      <section class="section">
        <header class="section-header">
          <div>
            <h1>{t('options.shortcuts')}</h1>
            <p class="muted">{t('options.shortcutsDescription')}</p>
          </div>
          <Button variant="secondary" onclick={openShortcuts}>
            {t('options.manageShortcuts')}
          </Button>
        </header>

        <div class="card">
        {#if shortcutNotice}
        <p class="muted" role="status">{shortcutNotice}</p>
        {/if}
        {#if commands.length === 0}
            <p class="muted">{t('options.noShortcuts')}</p>
          {:else}
            <ul class="shortcut-list">
              {#each commands as command (command.name)}
                <li class="shortcut-item">
                  <div>
                    <span class="row-label">{command.description || command.name}</span>
                    {#if command.description}
                      <p class="muted mono">{command.name}</p>
                    {/if}
                  </div>
                  <kbd class="kbd">{command.shortcut || '—'}</kbd>
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      </section>

    {:else if activeSection === 'about'}
      <section class="section">
        <header class="section-header">
          <div>
            <h1>{t('options.about')}</h1>
            <p class="muted">{t('options.aboutDescription')}</p>
          </div>
        </header>
        <div class="card stack">
          <div class="row">
            <span class="row-label">{t('options.version')}</span>
            <span class="muted mono">{manifest.version}</span>
          </div>
          <div class="divider"></div>
          <div class="row">
            <span class="row-label">{t('options.homepage')}</span>
            <a class="link" href="https://github.com/moodynooby/lingolens" target="_blank" rel="noreferrer">
              GitHub
            </a>
          </div>
          <div class="divider"></div>
          <div class="row">
            <span class="row-label">{t('options.privacy')}</span>
            <a
              class="link"
              href="https://github.com/moodynooby/lingolens/blob/main/PRIVACY.md"
              target="_blank"
              rel="noreferrer"
            >
              PRIVACY.md
            </a>
          </div>
          <div class="divider"></div>
          <div class="row">
            <span class="row-label">{t('options.reportIssue')}</span>
            <a
              class="link"
              href="https://github.com/moodynooby/lingolens/issues/new/choose"
              target="_blank"
              rel="noreferrer"
            >
              GitHub Issues
            </a>
          </div>
          <div class="divider"></div>
          <div class="row">
            <span class="row-label">{t('options.improveTranslation')}</span>
            <a
              class="link"
              href="https://github.com/moodynooby/lingolens/blob/main/CONTRIBUTING.md#improve-translations"
              target="_blank"
              rel="noreferrer"
            >
              CONTRIBUTING.md
            </a>
          </div>
        </div>
      </section>
    {/if}
  </main>
</div>

<style>
  .options {
    display: grid;
    grid-template-columns: 15rem minmax(0, 1fr);
    min-height: 100vh;
  }

  .sidebar {
    display: flex;
    flex-direction: column;
    gap: var(--ll-space-4);
    padding: var(--ll-space-6) var(--ll-space-4);
    border-right: 1px solid var(--ll-border);
    background: var(--ll-surface-raised);
  }

  .sidebar-brand {
    display: flex;
    align-items: center;
    gap: var(--ll-space-2);
    padding: 0 var(--ll-space-3);
    font-weight: var(--ll-font-weight-semibold);
    font-size: var(--ll-text-md);
  }

  .nav {
    display: flex;
    flex-direction: column;
    gap: var(--ll-space-1);
    flex: 1;
  }

  .nav-item {
    display: flex;
    align-items: center;
    width: 100%;
    padding: var(--ll-space-2) var(--ll-space-3);
    border: 0;
    border-radius: var(--ll-radius-md);
    background: transparent;
    color: var(--ll-text-muted);
    font-size: var(--ll-text-sm);
    font-weight: var(--ll-font-weight-medium);
    text-align: left;
    cursor: pointer;
    transition:
      background-color var(--ll-duration-fast) var(--ll-ease-out),
      color var(--ll-duration-fast) var(--ll-ease-out);
  }

  .nav-item:hover {
    background: var(--ll-surface-sunken);
    color: var(--ll-text);
  }

  .nav-item.active {
    background: var(--ll-accent-subtle);
    color: var(--ll-accent);
  }

  .sidebar-footer {
    padding: 0 var(--ll-space-2);
  }

  .main {
    padding: var(--ll-space-8) var(--ll-space-10);
    max-width: 52rem;
  }

  .section {
    display: flex;
    flex-direction: column;
    gap: var(--ll-space-5);
  }

  .section-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--ll-space-4);
  }

  .section-header h1 {
    margin: 0;
    font-size: var(--ll-text-xl);
    font-weight: var(--ll-font-weight-semibold);
    letter-spacing: -0.01em;
  }

  .muted {
    margin: 0;
    color: var(--ll-text-muted);
    font-size: var(--ll-text-sm);
    line-height: var(--ll-leading-normal);
  }

  .card {
    background: var(--ll-surface-raised);
    border: 1px solid var(--ll-border);
    border-radius: var(--ll-radius-lg);
    padding: var(--ll-space-5);
  }

  .stack {
    display: flex;
    flex-direction: column;
    gap: var(--ll-space-5);
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ll-space-4);
  }

  .row-text {
    display: flex;
    flex-direction: column;
    gap: var(--ll-space-1);
  }

  .row-label {
    font-size: var(--ll-text-sm);
    font-weight: var(--ll-font-weight-medium);
    color: var(--ll-text);
  }

  .divider {
    height: 1px;
    background: var(--ll-border);
  }

  .text-input {
    width: 100%;
    padding: var(--ll-space-2) var(--ll-space-3);
    border: 1px solid var(--ll-border);
    border-radius: var(--ll-radius-md);
    background: var(--ll-surface);
    color: var(--ll-text);
    font: inherit;
    font-size: var(--ll-text-sm);
  }

  .text-input:focus-visible {
    outline: 2px solid var(--ll-focus-ring);
    outline-offset: 2px;
  }

  .add-rule {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 12rem auto;
    gap: var(--ll-space-4);
    align-items: end;
  }

  .add-rule-action {
    padding-bottom: 0.125rem;
  }

  .error {
    margin: 0;
    color: var(--ll-danger);
    font-size: var(--ll-text-sm);
  }

  .rule-list,
  .shortcut-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }

  .rule-item,
  .shortcut-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ll-space-4);
    padding: var(--ll-space-4) 0;
    border-bottom: 1px solid var(--ll-border);
  }

  .rule-item:last-child,
  .shortcut-item:last-child {
    padding-bottom: 0;
    border-bottom: 0;
  }

  .rule-item:first-child,
  .shortcut-item:first-child {
    padding-top: 0;
  }

  .rule-main {
    display: flex;
    flex-direction: column;
    gap: var(--ll-space-1);
    min-width: 0;
  }

  .rule-pattern {
    font-family: var(--ll-font-mono);
    font-size: var(--ll-text-sm);
    word-break: break-all;
  }

  .rule-mode {
    font-size: var(--ll-text-xs);
    color: var(--ll-text-muted);
  }

  .rule-actions {
    display: flex;
    align-items: center;
    gap: var(--ll-space-2);
    flex-shrink: 0;
  }

  .kbd {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 2rem;
    padding: var(--ll-space-1) var(--ll-space-2);
    border: 1px solid var(--ll-border);
    border-bottom-width: 2px;
    border-radius: var(--ll-radius-sm);
    background: var(--ll-surface-sunken);
    font-family: var(--ll-font-mono);
    font-size: var(--ll-text-xs);
    color: var(--ll-text-muted);
  }

  .mono {
    font-family: var(--ll-font-mono);
  }

  .link {
    color: var(--ll-accent);
    font-size: var(--ll-text-sm);
    text-decoration: none;
  }

  .link:hover {
    text-decoration: underline;
  }

  @media (max-width: 52rem) {
    .options {
      grid-template-columns: 1fr;
    }

    .sidebar {
      border-right: 0;
      border-bottom: 1px solid var(--ll-border);
    }

    .nav {
      flex-direction: row;
      flex-wrap: wrap;
    }

    .nav-item {
      width: auto;
    }

    .main {
      padding: var(--ll-space-6);
    }

    .add-rule {
      grid-template-columns: 1fr;
    }

    .rule-item,
    .shortcut-item {
      flex-direction: column;
      align-items: stretch;
    }

    .rule-actions {
      justify-content: flex-end;
    }
  }
</style>

