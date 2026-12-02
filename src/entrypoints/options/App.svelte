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
} from '@/core/settings/schema';
import { languageOptions } from '@/core/translation/languages';
import { normalizeSitePattern, SitePatternError } from '@/features/site-rules/normalize';
import Button from '@/ui/components/Button.svelte';
import Field from '@/ui/components/Field.svelte';
import Logo from '@/ui/components/Logo.svelte';
import Select from '@/ui/components/Select.svelte';
import Switch from '@/ui/components/Switch.svelte';
import ThemeToggle from '@/ui/components/ThemeToggle.svelte';
import { i18n } from '@/ui/i18n.svelte';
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

const sections: { id: Section; label: () => string }[] = [
  { id: 'general', label: () => i18n.t('options.general') },
  { id: 'appearance', label: () => i18n.t('options.appearance') },
  { id: 'translation', label: () => i18n.t('options.translation') },
  { id: 'sites', label: () => i18n.t('options.sites') },
  { id: 'shortcuts', label: () => i18n.t('options.shortcuts') },
  { id: 'about', label: () => i18n.t('options.about') },
];

const manifest = browser.runtime.getManifest();

const sourceLanguageOptions = $derived([
  { value: 'auto', label: i18n.t('options.autoDetect') },
  ...languageOptions(),
]);

const targetLanguageOptions = $derived(languageOptions());

const engineOptions = $derived(
  engineIds.map((id) => ({
    value: id,
    label: i18n.t(`options.engineNames.${id}` as never),
  })),
);

const themeOptions = $derived([
  { value: 'system', label: i18n.t('options.themeSystem') },
  { value: 'light', label: i18n.t('options.themeLight') },
  { value: 'dark', label: i18n.t('options.themeDark') },
]);

async function refreshPermissions(rules: SiteRule[]): Promise<void> {
  const origins = rules.filter((r) => r.mode === 'always').map((r) => r.pattern);
  const unique = [...new Set(origins)];
  if (unique.length === 0) {
    permissionState = {};
    return;
  }
  const entries = await Promise.all(
    unique.map(
      async (origin) =>
        [origin, await browser.permissions.contains({ origins: [origin] })] as const,
    ),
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
    pattern = normalizeSitePattern(sitePattern);
  } catch (error) {
    if (error instanceof SitePatternError) {
      siteError = i18n.t('options.invalidPattern');
    } else {
      siteError = i18n.t('options.invalidPattern');
    }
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
  await patch({ siteRules: nextRules });
  sitePattern = '';
  if (siteMode === 'always') {
    await browser.permissions.request({ origins: [pattern] });
    await refreshPermissions(nextRules);
  }
}

async function removeSiteRule(rule: SiteRule): Promise<void> {
  const nextRules = settings.siteRules.filter(
    (r) => !(r.pattern === rule.pattern && r.mode === rule.mode),
  );
  await patch({ siteRules: nextRules });
  await refreshPermissions(nextRules);
}

async function requestPermission(pattern: string): Promise<void> {
  await browser.permissions.request({ origins: [pattern] });
  await refreshPermissions(settings.siteRules);
}

async function revokePermission(pattern: string): Promise<void> {
  await browser.permissions.remove({ origins: [pattern] });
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
  try {
    await browser.tabs.create({ url: 'chrome://extensions/shortcuts' });
  } catch {
    // Not all browsers support this URL; commands are still listed below.
  }
}

onMount(() => {
  const unsub = settingsStore.subscribe((value) => {
    settings = value;
    void refreshPermissions(value.siteRules);
  });

  void settingsStore.init().then(() => {
    ready = true;
  });

  void browser.commands.getAll().then((result) => {
    commands = result;
  });

  return unsub;
});
</script>

<svelte:head>
  <title>{i18n.t('options.title')} – {i18n.t('appName')}</title>
</svelte:head>

<div class="options">
  <aside class="sidebar">
    <div class="sidebar-brand">
      <Logo size={22} />
      <span>{i18n.t('appName')}</span>
    </div>
    <nav class="nav" aria-label={i18n.t('options.title')}>
      {#each sections as section}
        <button
          type="button"
          class="nav-item"
          class:active={activeSection === section.id}
          aria-current={activeSection === section.id ? 'page' : undefined}
          onclick={() => (activeSection = section.id)}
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
      <p class="muted">{i18n.t('common.loading')}</p>
    {:else if activeSection === 'general'}
      <section class="section">
        <header class="section-header">
          <div>
            <h1>{i18n.t('options.general')}</h1>
            <p class="muted">{i18n.t('options.languagePreferences')}</p>
          </div>
        </header>
        <div class="card stack">
          <Select
            label={i18n.t('options.sourceLanguage')}
            options={sourceLanguageOptions}
            value={settings.sourceLanguage}
            onchange={(value) => patch({ sourceLanguage: value })}
          />
          <Select
            label={i18n.t('options.targetLanguage')}
            options={targetLanguageOptions}
            value={settings.targetLanguage}
            onchange={(value) => patch({ targetLanguage: value })}
          />
          <Select
            label={i18n.t('options.engine')}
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
            <h1>{i18n.t('options.appearance')}</h1>
            <p class="muted">{i18n.t('options.themeDescription')}</p>
          </div>
        </header>
        <div class="card stack">
          <Select
            label={i18n.t('options.theme')}
            options={themeOptions}
            value={settings.theme}
            onchange={(value) => patch({ theme: value as Settings['theme'] })}
          />
        </div>
      </section>

    {:else if activeSection === 'translation'}
      <section class="section">
        <header class="section-header">
          <div>
            <h1>{i18n.t('options.translation')}</h1>
            <p class="muted">{i18n.t('options.translationDescription')}</p>
          </div>
        </header>
        <div class="card stack">
          <Switch
            checked={settings.selectionTranslation}
            label={i18n.t('options.selectionTranslation')}
            description={i18n.t('options.selectionTranslationDescription')}
            onchange={(checked) => patch({ selectionTranslation: checked })}
          />
          <div class="divider"></div>
          <Switch
            checked={settings.autoTranslate}
            label={i18n.t('options.autoTranslate')}
            description={i18n.t('options.autoTranslateDescription')}
            onchange={(checked) => patch({ autoTranslate: checked })}
          />
          <div class="divider"></div>
          <div class="row">
            <div class="row-text">
              <span class="row-label">{i18n.t('options.clearCache')}</span>
              <span class="muted">{i18n.t('options.clearCacheDescription')}</span>
            </div>
            <Button variant="secondary" disabled={clearingCache} onclick={clearCache}>
              {clearingCache ? i18n.t('common.loading') : i18n.t('options.clearCacheAction')}
            </Button>
          </div>
        </div>
      </section>

    {:else if activeSection === 'sites'}
      <section class="section">
        <header class="section-header">
          <div>
            <h1>{i18n.t('options.sites')}</h1>
            <p class="muted">{i18n.t('options.sitesDescription')}</p>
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
            <Field label={i18n.t('options.sitePattern')}>
              <input
                class="text-input"
                type="text"
                placeholder={i18n.t('options.sitePatternPlaceholder')}
                bind:value={sitePattern}
              />
            </Field>
            <Field label={i18n.t('options.ruleBehavior')}>
              <select class="text-input" bind:value={siteMode}>
                <option value="always">{i18n.t('options.alwaysTranslate')}</option>
                <option value="never">{i18n.t('options.neverTranslate')}</option>
              </select>
            </Field>
            <div class="add-rule-action">
              <Button type="submit" variant="primary">{i18n.t('options.addSiteRule')}</Button>
            </div>
          </form>
          {#if siteError}
            <p class="error" role="status">{siteError}</p>
          {/if}
        </div>

        <div class="card">
          {#if settings.siteRules.length === 0}
            <p class="muted">{i18n.t('options.noSiteRules')}</p>
          {:else}
            <ul class="rule-list">
              {#each settings.siteRules as rule (rule.pattern + ':' + rule.mode)}
                <li class="rule-item">
                  <div class="rule-main">
                    <span class="rule-pattern">{rule.pattern}</span>
                    <span class="rule-mode">
                      {rule.mode === 'always'
                        ? i18n.t('options.alwaysTranslate')
                        : i18n.t('options.neverTranslate')}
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
                          {i18n.t('options.revokePermission')}
                        </Button>
                      {:else}
                        <Button
                          variant="secondary"
                          size="sm"
                          onclick={() => requestPermission(rule.pattern)}
                        >
                          {i18n.t('options.grantPermission')}
                        </Button>
                      {/if}
                    {/if}
                    <Button variant="ghost" size="sm" onclick={() => removeSiteRule(rule)}>
                      {i18n.t('options.removeSiteRule')}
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
            <h1>{i18n.t('options.shortcuts')}</h1>
            <p class="muted">{i18n.t('options.shortcutsDescription')}</p>
          </div>
          <Button variant="secondary" onclick={openShortcuts}>
            {i18n.t('options.manageShortcuts')}
          </Button>
        </header>

        <div class="card">
          {#if commands.length === 0}
            <p class="muted">{i18n.t('options.noShortcuts')}</p>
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
            <h1>{i18n.t('options.about')}</h1>
            <p class="muted">{i18n.t('options.aboutDescription')}</p>
          </div>
        </header>
        <div class="card stack">
          <div class="row">
            <span class="row-label">{i18n.t('options.version')}</span>
            <span class="muted mono">{manifest.version}</span>
          </div>
          <div class="divider"></div>
          <div class="row">
            <span class="row-label">{i18n.t('options.homepage')}</span>
            <a class="link" href="https://github.com/lingolens/lingolens" target="_blank" rel="noreferrer">
              GitHub
            </a>
          </div>
          <div class="divider"></div>
          <div class="row">
            <span class="row-label">{i18n.t('options.privacy')}</span>
            <a
              class="link"
              href="https://github.com/lingolens/lingolens/blob/main/PRIVACY.md"
              target="_blank"
              rel="noreferrer"
            >
              PRIVACY.md
            </a>
          </div>
          <div class="divider"></div>
          <div class="row">
            <span class="row-label">{i18n.t('options.reportIssue')}</span>
            <a
              class="link"
              href="https://github.com/lingolens/lingolens/issues/new/choose"
              target="_blank"
              rel="noreferrer"
            >
              GitHub Issues
            </a>
          </div>
          <div class="divider"></div>
          <div class="row">
            <span class="row-label">{i18n.t('options.improveTranslation')}</span>
            <a
              class="link"
              href="https://github.com/lingolens/lingolens/blob/main/CONTRIBUTING.md#improve-translations"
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
    border-right: 1px solid var(--ll-border-subtle);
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
    line-height: var(--ll-line-height-normal);
  }

  .card {
    background: var(--ll-surface-raised);
    border: 1px solid var(--ll-border-subtle);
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
    background: var(--ll-border-subtle);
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
    border-bottom: 1px solid var(--ll-border-subtle);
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
      border-bottom: 1px solid var(--ll-border-subtle);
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

