<script lang="ts">
import { onMount } from 'svelte';
import { browser } from '#imports';
import type { PageStatus, TranslationErrorPayload } from '@/core/messaging/contracts';
import { messenger } from '@/core/messaging/messenger';
import {
  defaultSettings,
  engineIds,
  normalizeSettings,
  type Settings,
} from '@/core/settings/schema';
import { settings, updateSettings } from '@/core/settings/store';
import { canSwapLanguages, swapLanguages } from '@/core/translation/language-pair';
import { getLanguageLabel, languageOptions } from '@/core/translation/languages';
import { sitePatternForUrl, siteRuleModeForPattern } from '@/features/site-rules/for-url';
import { requestOriginPermission } from '@/features/site-rules/permissions';
import Button from '@/ui/components/Button.svelte';
import Logo from '@/ui/components/Logo.svelte';
import { ERROR_MESSAGE_KEYS } from '@/ui/error-messages';
import { applyDocumentLanguage, getResolvedLocale, t } from '@/ui/i18n.svelte';
import Icon from '@/ui/icons/Icon.svelte';
import type { IconName } from '@/ui/icons/paths';

type UiPageState = PageStatus['state'] | 'restricted';

interface UiStatus {
  state: UiPageState;
  error?: TranslationErrorPayload;
  translatedCount: number;
  pendingCount: number;
  totalCount: number;
}

const themeOrder = ['system', 'light', 'dark'] as const;

const engineIcons = {
  google: 'brandGoogle',
  bing: 'brandBing',
  yandex: 'brandYandex',
} as const satisfies Record<Settings['engine'], IconName>;

let currentSettings = $state<Settings>(defaultSettings);
let pageState = $state<UiStatus>({
  state: 'idle',
  translatedCount: 0,
  pendingCount: 0,
  totalCount: 0,
});
let busy = $state(false);
let actionError = $state<TranslationErrorPayload | null>(null);
let noticeKey = $state<string | null>(null);
let tabId = $state<number | undefined>(undefined);
let tabUrl = $state('');

const status = $derived(pageState.state);
const isRestricted = $derived(status === 'restricted');
const isTranslating = $derived(status === 'translating');
const isTranslated = $derived(status === 'translated');
const canTranslate = $derived(Boolean(tabId) && !busy && !isRestricted && !isTranslating);
const progress = $derived.by(() => {
  const total = pageState.totalCount;
  if (total <= 0) return 0;
  return Math.round((pageState.translatedCount / total) * 100);
});

const sourceOptions = $derived([
  { value: 'auto', label: t('options.autoDetect') },
  ...languageOptions(),
]);
const targetOptions = $derived(languageOptions());

const targetLanguageLabel = $derived(
  getLanguageLabel(currentSettings.targetLanguage, getResolvedLocale()),
);

const swapEnabled = $derived(canSwapLanguages(currentSettings.sourceLanguage) && !busy);

const sitePattern = $derived(sitePatternForUrl(tabUrl));
const siteMode = $derived(
  sitePattern ? siteRuleModeForPattern(currentSettings, sitePattern) : null,
);
const autoSiteOn = $derived(siteMode === 'always');
const autoSiteBlocked = $derived(siteMode === 'never');

const themeKey = $derived(
  currentSettings.theme === 'light'
    ? 'options.themeLight'
    : currentSettings.theme === 'dark'
      ? 'options.themeDark'
      : 'options.themeSystem',
);
const themeLabel = $derived(`${t('options.theme')}: ${t(themeKey)}`);
const themeIcon = $derived<IconName>(
  currentSettings.theme === 'light' ? 'sun' : currentSettings.theme === 'dark' ? 'moon' : 'monitor',
);

const primaryLabel = $derived(
  isTranslating
    ? t('popup.translating')
    : status === 'error'
      ? t('popup.retry')
      : t('popup.translate'),
);

onMount(() => {
  let unwatchSettings: (() => void) | undefined;
  let pollTimer: ReturnType<typeof setInterval> | undefined;

  void (async () => {
    await hydrate();
    unwatchSettings = settings.watch((next) => {
      currentSettings = normalizeSettings(next ?? defaultSettings);
      applyDocumentLanguage(currentSettings.uiLanguage);
    });
  })();

  pollTimer = setInterval(() => {
    if (!tabId || isRestricted || (!isTranslating && !busy)) return;
    void refreshStatus();
  }, 800);

  return () => {
    unwatchSettings?.();
    if (pollTimer) clearInterval(pollTimer);
  };
});

async function hydrate(): Promise<void> {
  currentSettings = normalizeSettings(await settings.getValue());
  applyDocumentLanguage(currentSettings.uiLanguage);
  const tab = await getActiveTab();
  tabId = tab?.id;
  tabUrl = tab?.url ?? '';
  if (!tab || !tabId || !isInjectableTab(tab)) {
    pageState = { state: 'restricted', translatedCount: 0, pendingCount: 0, totalCount: 0 };
    return;
  }
  await refreshStatus();
}

async function getActiveTab() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function isInjectableTab(tab: { url?: string }): boolean {
  const url = tab.url ?? '';
  return url.startsWith('http://') || url.startsWith('https://') || url.startsWith('file://');
}

async function refreshStatus(): Promise<void> {
  if (!tabId) return;
  try {
    const next = await messenger.sendMessage('page.getStatus', undefined, tabId);
    pageState = {
      state: next.state,
      error: next.error,
      translatedCount: next.translatedCount,
      pendingCount: next.pendingCount,
      totalCount: next.totalCount,
    };
    if (next.state !== 'error') actionError = null;
  } catch {
    // The content script may not be injected yet; keep the last known state.
  }
}

async function patchSetting(patch: Partial<Settings>): Promise<void> {
  currentSettings = await updateSettings(patch);
  applyDocumentLanguage(currentSettings.uiLanguage);
}

function toErrorPayload(error: unknown): TranslationErrorPayload {
  const message = error instanceof Error ? error.message : String(error);
  return { code: isContextInvalidated(message) ? 'not_injected' : 'unknown', message };
}

async function translate(): Promise<void> {
  if (!tabId || isRestricted) return;
  busy = true;
  actionError = null;
  noticeKey = null;
  try {
    const result = await messenger.sendMessage('page.requestTranslate', { tabId });
    if (!result.ok) actionError = result.error;
  } catch (error) {
    actionError = toErrorPayload(error);
  } finally {
    busy = false;
    await refreshStatus();
  }
}

async function restore(): Promise<void> {
  if (!tabId) return;
  busy = true;
  actionError = null;
  try {
    const result = await messenger.sendMessage('page.requestRestore', { tabId });
    if (!result.ok) actionError = result.error;
  } catch (error) {
    actionError = toErrorPayload(error);
  } finally {
    busy = false;
    await refreshStatus();
  }
}

async function retry(): Promise<void> {
  if (status === 'translated' || status === 'error') await restore();
  await translate();
}

async function swapLangs(): Promise<void> {
  if (!swapEnabled) return;
  await patchSetting(swapLanguages(currentSettings));
}

async function cycleTheme(): Promise<void> {
  const index = themeOrder.indexOf(currentSettings.theme);
  const next = themeOrder[(index + 1) % themeOrder.length] ?? 'system';
  await patchSetting({ theme: next });
}

async function toggleAutoSite(): Promise<void> {
  if (!sitePattern || autoSiteBlocked || busy) return;

  if (autoSiteOn) {
    await patchSetting({
      siteRules: currentSettings.siteRules.filter(
        (rule) => !(rule.pattern === sitePattern && rule.mode === 'always'),
      ),
    });
    return;
  }

  // Must be the first await in this handler: the permission prompt needs the
  // click's user gesture.
  const granted = await requestOriginPermission(sitePattern);
  if (!granted) {
    noticeKey = 'popup.permissionNeeded';
    return;
  }

  noticeKey = null;
  await patchSetting({
    autoTranslate: true,
    siteRules: [
      ...currentSettings.siteRules.filter(
        (rule) => !(rule.pattern === sitePattern && rule.mode === 'always'),
      ),
      { id: crypto.randomUUID(), pattern: sitePattern, mode: 'always' },
    ],
  });
}

function openOptions(): void {
  void browser.runtime.openOptionsPage();
}

function statusLabel(current: UiPageState): string {
  if (current === 'translating') return t('popup.translating');
  if (current === 'translated')
    return t('popup.translated', { targetLanguage: targetLanguageLabel });
  if (current === 'error') return t('popup.error');
  if (current === 'restricted') return t('popup.restricted');
  return t('popup.readyTitle');
}

function isContextInvalidated(message: string): boolean {
  return /context invalidated|receiving end does not exist|message port closed/i.test(message);
}

function errorMessage(error: TranslationErrorPayload | null | undefined): string | null {
  if (!error) return null;
  if (isContextInvalidated(error.message)) return t('popup.reloadPage');
  return t(ERROR_MESSAGE_KEYS[error.code] ?? 'errors.generic');
}

const displayError = $derived(errorMessage(actionError ?? pageState.error));
const hint = $derived.by((): { text: string; tone: 'error' | 'muted'; icon: IconName } | null => {
  if (displayError) return { text: displayError, tone: 'error', icon: 'alert' };
  if (noticeKey) return { text: t(noticeKey), tone: 'muted', icon: 'alert' };
  if (isRestricted) return { text: t('popup.restricted'), tone: 'muted', icon: 'lock' };
  return null;
});
</script>
<main class="popup">
  <header class="hero">
    <div class="hero-top">
      <div class="brand">
        <div class="brand-mark" aria-hidden="true">
          <Icon name="translate" size={18} />
        </div>
        <div class="brand-copy">
          <p class="eyebrow">{t('popup.browserExtension')}</p>
          <h1>{t('appName')}</h1>
        </div>
      </div>
      <div class="hero-actions">
        <ThemeToggle compact />
        <button
          class="icon-btn"
          type="button"
          aria-label={t('popup.settings')}
          onclick={openOptions}
        >
          <Icon name="settings" size={16} />
        </button>
      </div>
    </div>
    <div class="status-row" aria-live="polite">
      <span class={`status-dot ${status}`}></span>
      <span class="status-text">{statusLabel(status)}</span>
      {#if siteRule}
        <span class="site-rule-badge">{siteRule.mode === 'never' ? t('popup.neverTranslateSite') : t('popup.alwaysTranslateSite')}</span>
      {/if}
    </div>
  </header>

  <section class="panel route-panel" aria-label={t('popup.targetLanguage')}>
    <div class="route">
      <label class="lang-chip">
        <span class="lang-label">{t('popup.sourceLanguage')}</span>
        <select
          value={sourceLanguage}
          aria-label={t('popup.sourceLanguage')}
          onchange={(e) => { sourceLanguage = (e.currentTarget as HTMLSelectElement).value; void saveRoute(); }}
        >
          {#each sourceOptions as option (option.value)}
            <option value={option.value}>{option.label}</option>
          {/each}
        </select>
      </label>
      <div class="route-arrow" aria-hidden="true">
        <Icon name="arrowRight" size={14} />
      </div>
      <label class="lang-chip">
        <span class="lang-label">{t('popup.targetLanguage')}</span>
        <select
          value={targetLanguage}
          aria-label={t('popup.targetLanguage')}
          onchange={(e) => { targetLanguage = (e.currentTarget as HTMLSelectElement).value; void saveRoute(); }}
        >
          {#each targetOptions as option (option.value)}
            <option value={option.value}>{option.label}</option>
          {/each}
        </select>
      </label>
    </div>
  </section>

  {#if status === 'error'}
    <p class="error-banner" role="status">
      <Icon name="warning" size={14} />
      <span>{errorMessage}</span>
    </p>
  {/if}

  <div class="action-area">
    {#if status === 'translated'}
      <div class="split-actions">
        <Button variant="secondary" onclick={showOriginal} disabled={busy}>
          {t('popup.showOriginal')}
        </Button>
        <Button variant="primary" onclick={retranslate} disabled={busy}>
          <Icon name="refresh" size={15} />
          {t('popup.retranslate')}
        </Button>
      </div>
    {:else}
      <Button
        variant="primary"
        size="md"
        disabled={!canTranslate}
        onclick={status === 'error' ? retry : translate}
      >
        <Icon name={status === 'error' ? 'refresh' : 'translate'} size={15} />
        {primaryLabel}
      </Button>
    {/if}
  </div>

  <div
    class="progress"
    role="progressbar"
    aria-label={t('popup.translating')}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={status === 'translating' ? progressPercent : 0}
    aria-hidden={status !== 'translating'}
  >
    <span style={`width: ${status === 'translating' ? progressPercent : 0}%`}></span>
  </div>

  <footer class="footer-bar">
    <button
      class="site-action"
      type="button"
      onclick={() => void toggleSiteRule('never')}
      disabled={!sitePattern}
      aria-pressed={siteRule?.mode === 'never'}
    >
      <Icon name="block" size={14} />
      <span>{siteRule?.mode === 'never' ? t('popup.neverTranslateSiteActive') : t('popup.neverTranslateSite')}</span>
    </button>
    <button
      class="site-action"
      type="button"
      onclick={() => void toggleSiteRule('always')}
      disabled={!sitePattern}
      aria-pressed={siteRule?.mode === 'always'}
    >
      <Icon name="check" size={14} />
      <span>{siteRule?.mode === 'always' ? t('popup.alwaysTranslateSiteActive') : t('popup.alwaysTranslateSite')}</span>
    </button>
  </footer>
</main>

<style>
  .popup {
    width: 360px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    background: var(--ll-bg-canvas, var(--ll-bg));
    color: var(--ll-text);
  }

  /* Hero */
  .hero {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .hero-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .brand-mark {
    width: 36px;
    height: 36px;
    display: grid;
    place-items: center;
    border-radius: 10px;
    background: linear-gradient(145deg, var(--ll-accent) 0%, color-mix(in oklch, var(--ll-accent) 70%, var(--ll-accent-800)) 100%);
    color: var(--ll-accent-contrast);
    box-shadow:
      0 4px 12px -2px color-mix(in oklch, var(--ll-accent) 45%, transparent),
      inset 0 1px 0 color-mix(in oklch, white 20%, transparent);
    flex-shrink: 0;
  }

  .brand-copy {
    min-width: 0;
  }

  .eyebrow {
    margin: 0;
    font-size: 10px;
    font-weight: var(--ll-font-weight-semibold);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--ll-text-subtle);
  }

  h1 {
    margin: 1px 0 0;
    font-size: 1.25rem;
    font-weight: var(--ll-font-weight-bold);
    letter-spacing: -0.025em;
    line-height: 1.1;
    color: var(--ll-text);
  }

  .hero-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .icon-btn {
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    border: 1px solid var(--ll-border);
    border-radius: var(--ll-radius-sm);
    background: var(--ll-surface-raised);
    color: var(--ll-text-muted);
    cursor: pointer;
    box-shadow: var(--ll-shadow-1);
    transition:
      color var(--ll-duration-fast) var(--ll-ease-out),
      border-color var(--ll-duration-fast) var(--ll-ease-out),
      background-color var(--ll-duration-fast) var(--ll-ease-out);
  }

  .icon-btn:hover {
    color: var(--ll-text);
    border-color: var(--ll-border-strong);
    background: var(--ll-surface-sunken);
  }

  .status-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 20px;
  }

  .status-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--ll-text-subtle);
    flex-shrink: 0;
    transition: background-color var(--ll-duration-normal) var(--ll-ease-out);
  }

  .status-dot.idle {
    background: var(--ll-neutral-400);
  }

  .status-dot.translating {
    background: var(--ll-accent);
    box-shadow: 0 0 0 3px color-mix(in oklch, var(--ll-accent) 20%, transparent);
    animation: pulse 1.6s ease-in-out infinite;
  }

  .status-dot.translated {
    background: var(--ll-success);
    box-shadow: 0 0 0 3px color-mix(in oklch, var(--ll-success) 18%, transparent);
  }

  .status-dot.error {
    background: var(--ll-danger);
    box-shadow: 0 0 0 3px color-mix(in oklch, var(--ll-danger) 18%, transparent);
  }

  @keyframes pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.55; transform: scale(0.85); }
  }

  .status-text {
    font-size: var(--ll-text-xs);
    color: var(--ll-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .site-rule-badge {
    margin-left: auto;
    font-size: 10px;
    font-weight: var(--ll-font-weight-medium);
    color: var(--ll-accent);
    background: var(--ll-accent-subtle);
    padding: 2px 8px;
    border-radius: var(--ll-radius-pill);
    white-space: nowrap;
  }

  /* Route panel */
  .panel {
    background: var(--ll-surface);
    border: 1px solid var(--ll-border);
    border-radius: var(--ll-radius-lg);
    box-shadow: var(--ll-shadow-1);
  }

  .route-panel {
    padding: 4px;
  }

  .route {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 28px minmax(0, 1fr);
    align-items: stretch;
    gap: 2px;
  }

  .lang-chip {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px;
    border-radius: calc(var(--ll-radius-lg) - 4px);
    min-width: 0;
    transition: background-color var(--ll-duration-fast) var(--ll-ease-out);
  }

  .lang-chip:hover {
    background: var(--ll-surface-sunken);
  }

  .lang-chip:focus-within {
    background: var(--ll-accent-subtle);
  }

  .lang-label {
    font-size: 10px;
    font-weight: var(--ll-font-weight-semibold);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--ll-text-subtle);
  }

  .lang-chip select {
    width: 100%;
    min-width: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--ll-text);
    font-size: var(--ll-text-sm);
    font-weight: var(--ll-font-weight-medium);
    line-height: 1.3;
    cursor: pointer;
    appearance: none;
    text-overflow: ellipsis;
  }

  .lang-chip select:focus {
    outline: none;
  }

  .route-arrow {
    display: grid;
    place-items: center;
    color: var(--ll-text-subtle);
  }

  /* Error */
  .error-banner {
    margin: 0;
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 10px 12px;
    border-radius: var(--ll-radius-md);
    background: var(--ll-danger-subtle);
    color: var(--ll-danger);
    font-size: var(--ll-text-xs);
    line-height: var(--ll-leading-normal);
    border: 1px solid color-mix(in oklch, var(--ll-danger) 15%, transparent);
  }

  .error-banner > :global(svg) {
    flex-shrink: 0;
    margin-top: 1px;
  }

  /* Action */
  .action-area {
    display: flex;
  }

  .action-area > :global(.btn) {
    width: 100%;
  }

  .split-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    width: 100%;
  }

  .split-actions > :global(.btn) {
    width: 100%;
  }

  /* Progress */
  .progress {
    height: 2px;
    background: transparent;
    border-radius: var(--ll-radius-pill);
    overflow: hidden;
    margin: -4px 0;
  }

  .progress span {
    display: block;
    height: 100%;
    width: 0;
    background: linear-gradient(90deg, var(--ll-accent), color-mix(in oklch, var(--ll-accent) 70%, var(--ll-accent-300)));
    border-radius: var(--ll-radius-pill);
    transition: width var(--ll-duration-normal) var(--ll-ease-out);
  }

  .progress[aria-hidden='true'] {
    visibility: hidden;
  }

  /* Footer */
  .footer-bar {
    display: flex;
    gap: 2px;
    padding-top: 12px;
    border-top: 1px solid var(--ll-border-muted);
  }

  .site-action {
    flex: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 7px 8px;
    border: none;
    border-radius: var(--ll-radius-sm);
    background: transparent;
    color: var(--ll-text-muted);
    font-size: 11px;
    font-weight: var(--ll-font-weight-medium);
    cursor: pointer;
    white-space: nowrap;
    transition:
      color var(--ll-duration-fast) var(--ll-ease-out),
      background-color var(--ll-duration-fast) var(--ll-ease-out);
  }

  .site-action:hover:not(:disabled) {
    color: var(--ll-text);
    background: var(--ll-surface-sunken);
  }

  .site-action[aria-pressed='true'] {
    color: var(--ll-accent);
    background: var(--ll-accent-subtle);
  }

  .site-action:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .site-action :global(svg) {
    flex-shrink: 0;
  }

  @media (prefers-reduced-motion: reduce) {
    .progress span,
    .status-dot {
      transition: none;
      animation: none;
    }
  }
</style>
