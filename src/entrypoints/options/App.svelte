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
import { removeSiteRule, upsertSiteRule } from '@/features/site-rules/rules';
import Button from '@/ui/components/Button.svelte';
import Field from '@/ui/components/Field.svelte';
import Logo from '@/ui/components/Logo.svelte';
import Select from '@/ui/components/Select.svelte';
import Switch from '@/ui/components/Switch.svelte';
import { applyDocumentLanguage, getResolvedLocale, supportedUiLocales, t } from '@/ui/i18n.svelte';
import Icon from '@/ui/icons/Icon.svelte';
import type { IconName } from '@/ui/icons/paths';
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

const sections: { id: Section; label: () => string; icon: IconName }[] = [
  { id: 'general', label: () => t('options.general'), icon: 'settings' },
  { id: 'appearance', label: () => t('options.appearance'), icon: 'monitor' },
  { id: 'translation', label: () => t('options.translation'), icon: 'translate' },
  { id: 'sites', label: () => t('options.sites'), icon: 'globe' },
  { id: 'shortcuts', label: () => t('options.shortcuts'), icon: 'keyboard' },
  { id: 'about', label: () => t('options.about'), icon: 'info' },
];

const manifest = browser.runtime.getManifest();

/** Chrome and Firefox keep extension shortcuts on different built-in pages. */
const shortcutsUrl = browser.runtime.getURL('').startsWith('moz-extension:')
  ? 'about:addons'
  : 'chrome://extensions/shortcuts';

const sourceLanguageOptions = $derived([
  { value: 'auto', label: t('options.autoDetect') },
  ...languageOptions(),
]);

const targetLanguageOptions = $derived(languageOptions());

const engineOptions = $derived(
  engineIds.map((id) => ({
    value: id,
    label: t(`engine.${id}`),
  })),
);

const siteModeOptions = $derived([
  { value: 'always', label: t('options.modeAlways') },
  { value: 'never', label: t('options.modeNever') },
]);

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
  const nextRules = upsertSiteRule(settings.siteRules, pattern, siteMode, crypto.randomUUID());
  // Ask while the click gesture is still active, then persist either way: a
  // denied grant leaves the rule visible with a "Grant permission" button.
  if (siteMode === 'always') await requestOriginPermission(pattern);
  await patch({ siteRules: nextRules });
  sitePattern = '';
  await refreshPermissions(nextRules);
}

async function deleteRule(rule: SiteRule): Promise<void> {
  const nextRules = removeSiteRule(settings.siteRules, rule.pattern);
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
    await browser.tabs.create({ url: shortcutsUrl });
  } catch {
    // Firefox rejects this URL; the list below stays the source of truth.
    shortcutNotice = t('options.shortcutsUnavailable');
  }
}

onMount(() => {
  const unsub = settingsStore.subscribe((value) => {
    settings = value;
    ready = true;
    applyDocumentLanguage(value.uiLanguage);
    void refreshPermissions(value.siteRules);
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

{#snippet sectionHeader(title: string, description: string)}
  <header class="section-header">
    <p class="section-eyebrow">{t('options.title')}</p>
    <h1>{title}</h1>
    <p class="section-desc">{description}</p>
  </header>
{/snippet}

<div class="layout">
  <aside class="sidebar">
    <div class="sidebar-brand">
      <div class="brand-mark" aria-hidden="true">
        <Icon name="translate" size={16} />
      </div>
      <div class="brand-text">
        <span class="brand-name">{t('appName')}</span>
        <span class="brand-sub">{t('options.title')}</span>
      </div>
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
          <span class="nav-icon"><Icon name={section.icon} size={16} /></span>
          <span class="nav-label">{section.label}</span>
        </button>
      {/each}
    </nav>
  </aside>

  <main class="content">
    {#if activeSection === 'general'}
      <section class="section">
        {@render sectionHeader(t('options.general'), t('options.generalDescription'))}

        <div class="card">
          <div class="setting-row">
            <Field label={t('options.sourceLanguage')} for="source-language">
              <Select
                id="source-language"
                value={settings.sourceLanguage}
                options={sourceLanguageOptions}
                label={t('options.sourceLanguage')}
                onchange={(value) => void patch({ sourceLanguage: value })}
              />
            </Field>
          </div>
          <div class="setting-row">
            <Field label={t('options.targetLanguage')} for="target-language">
              <Select
                id="target-language"
                value={settings.targetLanguage}
                options={targetLanguageOptions}
                label={t('options.targetLanguage')}
                onchange={(value) => void patch({ targetLanguage: value })}
              />
            </Field>
          </div>
          <div class="setting-row">
            <Field label={t('options.defaultEngine')} for="default-engine">
              <Select
                id="default-engine"
                value={settings.engine}
                options={engineOptions}
                label={t('options.defaultEngine')}
                onchange={(value) => void patch({ engine: value as EngineId })}
              />
            </Field>
          </div>
        </div>
      </section>

    {:else if activeSection === 'appearance'}
      <section class="section">
        {@render sectionHeader(t('options.appearance'), t('options.themeDescription'))}

        <div class="card">
          <div class="setting-row">
            <Field label={t('options.theme')} for="theme">
              <Select
                id="theme"
                value={settings.theme}
                options={themeOptions}
                label={t('options.theme')}
                onchange={(value) => void patch({ theme: value as Settings['theme'] })}
              />
            </Field>
          </div>
          <div class="setting-row">
            <Field label={t('options.uiLanguage')} for="ui-language">
              <Select
                id="ui-language"
                value={settings.uiLanguage}
                options={uiLanguageOptions}
                label={t('options.uiLanguage')}
                onchange={(value) => void patch({ uiLanguage: value as UiLanguage })}
              />
            </Field>
          </div>
        </div>
      </section>

    {:else if activeSection === 'translation'}
      <section class="section">
        {@render sectionHeader(t('options.translation'), t('options.translationDescription'))}

        <div class="card">
          <div class="setting-row">
            <Switch
              checked={settings.selectionTranslation}
              label={t('options.selectionTranslation')}
              description={t('options.selectionTranslationDescription')}
              onchange={(checked) => void patch({ selectionTranslation: checked })}
            />
          </div>
          <div class="setting-row">
            <Switch
              checked={settings.autoTranslate}
              label={t('options.autoTranslate')}
              description={t('options.autoTranslateDescription')}
              onchange={(checked) => void patch({ autoTranslate: checked })}
            />
          </div>
          <div class="setting-row">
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
        {@render sectionHeader(t('options.sites'), t('options.sitesDescription'))}

        <div class="card">
          <form
            class="add-rule"
            onsubmit={(e) => {
              e.preventDefault();
              void addSiteRule();
            }}
          >
            <div class="add-rule-fields">
              <Field label={t('options.sitePattern')} for="site-pattern">
                <input
                  id="site-pattern"
                  class="text-input"
                  type="text"
                  bind:value={sitePattern}
                  placeholder={t('options.sitePatternPlaceholder')}
                  aria-label={t('options.sitePattern')}
                />
              </Field>
              <Field label={t('options.mode')} for="site-mode">
                <Select
                  id="site-mode"
                  value={siteMode}
                  options={siteModeOptions}
                  label={t('options.mode')}
                  onchange={(value) => {
                    siteMode = value === 'never' ? 'never' : 'always';
                  }}
                />
              </Field>
            </div>
            <div class="add-rule-action">
              <Button variant="primary" type="submit">{t('options.add')}</Button>
            </div>
          </form>
          {#if siteError}
            <p class="field-error" role="status">{siteError}</p>
          {/if}
        </div>

        <div class="card list-card">
          {#if settings.siteRules.length === 0}
            <div class="empty-state">
              <div class="empty-icon"><Icon name="globe" size={20} /></div>
              <p>{t('options.noSiteRules')}</p>
            </div>
          {:else}
            <ul class="rule-list">
              {#each settings.siteRules as rule (rule.pattern + ':' + rule.mode)}
                <li class="rule-item">
                  <div class="rule-main">
                    <span class="rule-pattern">{rule.pattern}</span>
                    <span class={`rule-mode ${rule.mode}`}>
                      {rule.mode === 'always'
                        ? t('options.modeAlways')
                        : t('options.modeNever')}
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onclick={() => void deleteRule(rule)}
                  >
                    {t('options.remove')}
                  </Button>
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      </section>

    {:else if activeSection === 'shortcuts'}
      <section class="section">
        {@render sectionHeader(t('options.shortcuts'), t('options.shortcutsDescription'))}

        <div class="card list-card">
          {#if commands.length === 0}
            <div class="empty-state">
              <div class="empty-icon"><Icon name="keyboard" size={20} /></div>
              <p>{t('options.noShortcuts')}</p>
            </div>
          {:else}
            <ul class="rule-list">
              {#each commands as command (command.name)}
                <li class="rule-item">
                  <div class="rule-main">
                    <span class="rule-pattern">{command.description ?? command.name}</span>
                    <span class="shortcut-key">{command.shortcut || t('options.notSet')}</span>
                  </div>
                </li>
              {/each}
            </ul>
          {/if}
          <div class="card-footer">
            <p class="muted-note">
              {t('options.shortcutsNote')}
              <code>{shortcutsUrl}</code>
            </p>
            <Button variant="secondary" onclick={openShortcuts}>
              {t('options.configureShortcuts')}
            </Button>
          </div>
        </div>
      </section>

    {:else if activeSection === 'about'}
      <section class="section">
        {@render sectionHeader(t('options.about'), t('options.aboutDescription'))}

        <div class="card">
          <div class="about-row">
            <span class="about-label">{t('options.version')}</span>
            <span class="about-value mono">{manifest.version}</span>
          </div>
          <div class="about-row">
            <span class="about-label">{t('options.description')}</span>
            <span class="about-value">{manifest.description ?? t('appName')}</span>
          </div>
        </div>
      </section>
    {/if}
  </main>
</div>

<style>
  .layout {
    display: grid;
    grid-template-columns: 240px minmax(0, 1fr);
    min-height: 100vh;
    background: var(--ll-bg-canvas, var(--ll-bg));
  }

  .sidebar {
    position: sticky;
    top: 0;
    height: 100vh;
    display: flex;
    flex-direction: column;
    padding: 20px 12px 16px;
    border-right: 1px solid var(--ll-border-muted);
    background: color-mix(in oklch, var(--ll-surface) 60%, transparent);
    backdrop-filter: blur(12px);
  }

  .sidebar-brand {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 8px 20px;
    margin-bottom: 4px;
    border-bottom: 1px solid var(--ll-border-muted);
  }

  .brand-mark {
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    border-radius: 9px;
    background: linear-gradient(145deg, var(--ll-accent) 0%, color-mix(in oklch, var(--ll-accent) 70%, var(--ll-accent-800)) 100%);
    color: var(--ll-accent-contrast);
    box-shadow: 0 4px 10px -2px color-mix(in oklch, var(--ll-accent) 40%, transparent);
    flex-shrink: 0;
  }

  .brand-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .brand-name {
    font-size: var(--ll-text-sm);
    font-weight: var(--ll-font-weight-bold);
    letter-spacing: -0.015em;
    color: var(--ll-text);
    line-height: 1.2;
  }

  .brand-sub {
    font-size: 11px;
    color: var(--ll-text-subtle);
    line-height: 1.2;
  }

  .nav {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 12px 0;
    flex: 1;
  }

  .nav-item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 9px 10px;
    border: none;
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

  .nav-icon {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    flex-shrink: 0;
    opacity: 0.85;
  }

  .nav-item.active .nav-icon {
    opacity: 1;
  }

  .nav-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .content {
    padding: 40px 48px 64px;
    max-width: 840px;
    width: 100%;
  }

  .section {
    display: flex;
    flex-direction: column;
    gap: 20px;
  }

  .section-header {
    padding-bottom: 4px;
  }

  .section-eyebrow {
    margin: 0 0 6px;
    font-size: 11px;
    font-weight: var(--ll-font-weight-semibold);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--ll-accent);
  }

  h1 {
    margin: 0;
    font-size: 1.75rem;
    font-weight: var(--ll-font-weight-bold);
    letter-spacing: -0.03em;
    line-height: 1.15;
    color: var(--ll-text);
  }

  .section-desc {
    margin: 8px 0 0;
    font-size: var(--ll-text-sm);
    color: var(--ll-text-muted);
    line-height: var(--ll-leading-normal);
    max-width: 60ch;
  }

  .card {
    background: var(--ll-surface);
    border: 1px solid var(--ll-border);
    border-radius: var(--ll-radius-lg);
    box-shadow: var(--ll-shadow-1);
    overflow: clip;
  }

  .setting-row {
    padding: 16px 20px;
  }

  .setting-row + .setting-row {
    border-top: 1px solid var(--ll-border-muted);
  }

  .setting-row :global(.field) {
    max-width: 380px;
  }

  .setting-row :global(.switch) {
    max-width: 560px;
  }

  .add-rule {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 12px;
    padding: 20px;
    align-items: end;
  }

  .add-rule-fields {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 160px;
    gap: 12px;
  }

  .add-rule-action {
    padding-bottom: 1px;
  }

  .text-input {
    width: 100%;
    padding: 0.5625rem 0.75rem;
    border: 1px solid var(--ll-border);
    border-radius: var(--ll-radius-md);
    background: var(--ll-surface-raised);
    color: var(--ll-text);
    font-size: var(--ll-text-sm);
    line-height: var(--ll-leading-normal);
    box-shadow: var(--ll-shadow-1);
    transition:
      border-color var(--ll-duration-fast) var(--ll-ease-out),
      box-shadow var(--ll-duration-fast) var(--ll-ease-out);
  }

  .text-input::placeholder {
    color: var(--ll-text-subtle);
  }

  .text-input:hover {
    border-color: var(--ll-border-strong);
  }

  .text-input:focus-visible {
    border-color: var(--ll-accent);
  }

  .field-error {
    margin: 0;
    padding: 0 20px 16px;
    font-size: var(--ll-text-xs);
    color: var(--ll-danger);
  }

  .list-card {
    padding: 0;
  }

  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 40px 20px;
    color: var(--ll-text-muted);
    font-size: var(--ll-text-sm);
  }

  .empty-state p {
    margin: 0;
  }

  .empty-icon {
    width: 44px;
    height: 44px;
    display: grid;
    place-items: center;
    border-radius: 12px;
    background: var(--ll-surface-sunken);
    color: var(--ll-text-subtle);
  }

  .rule-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .rule-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 14px 20px;
  }

  .rule-item + .rule-item {
    border-top: 1px solid var(--ll-border-muted);
  }

  .rule-main {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    flex-wrap: wrap;
  }

  .rule-pattern {
    font-size: var(--ll-text-sm);
    font-weight: var(--ll-font-weight-medium);
    color: var(--ll-text);
    word-break: break-word;
  }

  .rule-mode {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: var(--ll-radius-pill);
    font-size: 11px;
    font-weight: var(--ll-font-weight-medium);
    white-space: nowrap;
  }

  .rule-mode.always {
    color: var(--ll-success);
    background: var(--ll-success-subtle);
  }

  .rule-mode.never {
    color: var(--ll-warning);
    background: var(--ll-warning-subtle);
  }

  .shortcut-key {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: var(--ll-radius-sm);
    font-size: var(--ll-text-xs);
    font-family: var(--ll-font-mono);
    color: var(--ll-text-muted);
    background: var(--ll-surface-sunken);
    border: 1px solid var(--ll-border-muted);
  }

  .card-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 14px 20px;
    border-top: 1px solid var(--ll-border-muted);
    background: color-mix(in oklch, var(--ll-surface-sunken) 40%, transparent);
  }

  .muted-note {
    margin: 0;
    font-size: var(--ll-text-xs);
    color: var(--ll-text-muted);
    line-height: var(--ll-leading-normal);
  }

  .muted-note code {
    font-family: var(--ll-font-mono);
    font-size: 0.95em;
    padding: 1px 4px;
    border-radius: 4px;
    background: var(--ll-surface-sunken);
    border: 1px solid var(--ll-border-muted);
  }

  .about-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 16px;
    padding: 14px 20px;
  }

  .about-row + .about-row {
    border-top: 1px solid var(--ll-border-muted);
  }

  .about-label {
    font-size: var(--ll-text-sm);
    font-weight: var(--ll-font-weight-medium);
    color: var(--ll-text);
  }

  .about-value {
    font-size: var(--ll-text-sm);
    color: var(--ll-text-muted);
    text-align: right;
  }

  .mono {
    font-family: var(--ll-font-mono);
    font-size: var(--ll-text-xs);
  }

  @media (max-width: 760px) {
    .layout {
      grid-template-columns: 1fr;
    }

    .sidebar {
      position: static;
      height: auto;
      border-right: none;
      border-bottom: 1px solid var(--ll-border-muted);
      padding: 16px;
    }

    .sidebar-brand {
      padding-bottom: 16px;
    }

    .nav {
      flex-direction: row;
      flex-wrap: wrap;
      padding: 12px 0;
    }

    .nav-item {
      width: auto;
    }

    .content {
      padding: 24px 16px 48px;
    }

    .add-rule {
      grid-template-columns: 1fr;
    }

    .add-rule-fields {
      grid-template-columns: 1fr;
    }

    .add-rule-action {
      justify-self: start;
    }

    .rule-item {
      flex-direction: column;
      align-items: stretch;
    }

    .card-footer {
      flex-direction: column;
      align-items: stretch;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .nav-item,
    .text-input {
      transition: none;
    }
  }
</style>
