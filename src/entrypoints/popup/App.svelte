<script lang="ts">
import { onMount } from 'svelte';
import { browser } from '#imports';
import type { PageStatus, TranslationErrorPayload } from '@/core/messaging/contracts';
import { messenger } from '@/core/messaging/messenger';
import { defaultSettings, normalizeSettings, type Settings } from '@/core/settings/schema';
import { settings, updateSettings } from '@/core/settings/store';
import { getLanguageLabel, languageOptions } from '@/core/translation/languages';
import Select from '@/ui/components/Select.svelte';
import { ERROR_MESSAGE_KEYS } from '@/ui/error-messages';
import { applyDocumentLanguage, getResolvedLocale, t } from '@/ui/i18n.svelte';

type UiPageState = PageStatus['state'] | 'restricted';

interface UiStatus {
  state: UiPageState;
  error?: TranslationErrorPayload;
  translatedCount: number;
  pendingCount: number;
  totalCount: number;
}

let currentSettings = $state<Settings>(defaultSettings);
let pageState = $state<UiStatus>({
  state: 'idle',
  translatedCount: 0,
  pendingCount: 0,
  totalCount: 0,
});
let busy = $state(false);
let actionError = $state<TranslationErrorPayload | null>(null);
let tabId = $state<number | undefined>(undefined);

const status = $derived(pageState.state);
const targetLanguage = $derived(currentSettings.targetLanguage);
const targetLanguageLabel = $derived(getLanguageLabel(targetLanguage, getResolvedLocale()));
const isRestricted = $derived(status === 'restricted');
const isTranslating = $derived(status === 'translating');
const isTranslated = $derived(status === 'translated');
const progress = $derived.by(() => {
  const total = pageState.totalCount;
  if (total <= 0) return 0;
  return Math.round((pageState.translatedCount / total) * 100);
});

const targetOptions = $derived(languageOptions());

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
    // Only the translating state changes on its own; polling an idle page just
    // sends messages to a tab that may not have a content script.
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
    // Content script may not be injected yet; keep current state unless we
    // have never loaded anything useful.
    if (pageState.state === 'idle') {
      // Leave as idle - page just hasn't been translated yet.
    }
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
  try {
    const result = await messenger.sendMessage('page.requestTranslate', { tabId });
    if (!result.ok) {
      actionError = result.error;
    }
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
    if (!result.ok) {
      actionError = result.error;
    }
  } catch (error) {
    actionError = toErrorPayload(error);
  } finally {
    busy = false;
    await refreshStatus();
  }
}

async function retry(): Promise<void> {
  if (status === 'translated' || status === 'error') {
    await restore();
  }
  await translate();
}

function openOptions(): void {
  void browser.runtime.openOptionsPage();
}

async function openShortcuts(): Promise<void> {
  try {
    await browser.tabs.create({ url: 'chrome://extensions/shortcuts' });
  } catch {
    await browser.tabs.create({ url: browser.runtime.getURL('/options.html#shortcuts') });
  }
}

function statusLabel(current: UiPageState): string {
  if (current === 'translating') return t('popup.translating');
  if (current === 'translated')
    return t('popup.translated', { targetLanguage: targetLanguageLabel });
  if (current === 'error') return t('popup.error');
  if (current === 'restricted') return t('popup.restricted');
  return t('popup.readyTitle');
}

function statusTone(current: UiPageState): string {
  if (current === 'translated') return 'tone-success';
  if (current === 'error') return 'tone-error';
  if (current === 'translating') return 'tone-pending';
  return 'tone-muted';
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
</script>

<main class="popup">
  <header class="hero">
    <div>
      <p class="eyebrow">{t('appName')}</p>
      <h1>{statusLabel(status)}</h1>
      <p class="lede">
        {#if isRestricted}
          {t('popup.restricted')}
        {:else if isTranslated}
          {t('popup.translated', { targetLanguage: targetLanguageLabel })}
          {:else if isTranslating}
          {t('popup.progress', String(progress))}
          {:else}
          {t('popup.readyBody', { targetLanguage: targetLanguageLabel })}
        {/if}
      </p>
    </div>
    <span class={`status-pill ${statusTone(status)}`}>{statusLabel(status)}</span>
  </header>

  <section class="card action-card">
    <div class="action-row">
      {#if isTranslated}
        <button class="button secondary" disabled={busy || isRestricted} onclick={restore}>
          {t('popup.restore')}
        </button>
        <button class="button primary" disabled={busy || isRestricted} onclick={retry}>
        {t('popup.retry')}
        </button>
      {:else}
        <button class="button primary" disabled={busy || isRestricted || isTranslating} onclick={translate}>
          {isTranslating ? t('popup.translating') : t('popup.translate')}
        </button>
        {#if status === 'error'}
          <button class="button secondary" disabled={busy || isRestricted} onclick={retry}>
            {t('popup.retry')}
          </button>
        {/if}
      {/if}
    </div>

    {#if displayError}
    <p class="message error" role="status">{displayError}</p>
    {/if}
    </section>

  <section class="card">
    <Select
      label={t('options.targetLanguage')}
      options={targetOptions}
      value={targetLanguage}
      disabled={busy}
      onchange={(value) => patchSetting({ targetLanguage: value })}
    />
  </section>

  <footer class="footer">
    <button class="link-button" onclick={openOptions}>{t('popup.settings')}</button>
    <button class="link-button" onclick={openShortcuts}>{t('options.shortcuts')}</button>
  </footer>
</main>

<style>
  :global(body) {
    margin: 0;
    min-width: 360px;
    background: var(--ll-bg);
    color: var(--ll-text);
    font-family: var(--ll-font-sans);
  }

  .popup {
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .hero {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    padding: 4px 2px;
  }

  .eyebrow {
    margin: 0 0 4px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--ll-accent);
  }

  h1 {
    margin: 0;
    font-size: 20px;
    line-height: 1.2;
    font-weight: 700;
    letter-spacing: -0.02em;
  }

  .lede {
    margin: 6px 0 0;
    font-size: 13px;
    line-height: 1.45;
    color: var(--ll-text-muted);
  }

  .status-pill {
    flex-shrink: 0;
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
    border: 1px solid var(--ll-border);
    background: var(--ll-surface-raised);
    color: var(--ll-text-muted);
    max-width: 140px;
    text-align: center;
  }
  .tone-success {
  color: var(--ll-success);
  background: var(--ll-success-surface);
  border-color: var(--ll-success-border);
  }
  .tone-error {
  color: var(--ll-danger);
  background: var(--ll-danger-surface);
  border-color: var(--ll-danger-border);
  }
  .tone-pending {
  color: var(--ll-warning);
  background: var(--ll-warning-surface);
  border-color: var(--ll-warning-border);
  }

  .card {
    background: var(--ll-surface);
    border: 1px solid var(--ll-border);
    border-radius: 14px;
    padding: 14px;
    box-shadow: var(--ll-shadow-1);
  }

  .action-row {
    display: flex;
    gap: 8px;
  }

  .button {
    appearance: none;
    border: 1px solid transparent;
    border-radius: 10px;
    padding: 10px 14px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    transition: background .15s, border-color .15s, transform .05s;
    font-family: inherit;
  }
  .button:disabled { opacity: .55; cursor: not-allowed; }
  .button:not(:disabled):active { transform: translateY(1px); }
  .button.primary {
    flex: 1;
    background: var(--ll-accent);
    color: var(--ll-accent-contrast);
  }
  .button.primary:not(:disabled):hover { background: var(--ll-accent-hover); }
  .button.secondary {
    flex: 1;
    background: var(--ll-surface-raised);
    color: var(--ll-text);
    border-color: var(--ll-border);
  }
  .button.secondary:not(:disabled):hover { background: var(--ll-surface-sunken); }

  .message {
    margin: 10px 0 0;
    font-size: 12px;
    line-height: 1.45;
  }
  .message.error { color: var(--ll-danger); }
  .message.muted { color: var(--ll-text-muted); }

  .field { display: flex; flex-direction: column; gap: 6px; }
  .field-label {
    font-size: 12px;
    font-weight: 600;
    color: var(--ll-text-muted);
  }
  .select {
    width: 100%;
    padding: 9px 12px;
    border-radius: 10px;
    border: 1px solid var(--ll-border);
    background: var(--ll-bg);
    color: var(--ll-text);
    font-size: 13px;
    font-family: inherit;
  }
  .select:focus {
    outline: 2px solid var(--ll-focus-ring);
    outline-offset: 1px;
    border-color: var(--ll-accent);
  }

  .meta-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid var(--ll-border);
    font-size: 12px;
  }
  .meta-label { color: var(--ll-text-muted); }
  .meta-value { color: var(--ll-text); font-weight: 500; }

  .footer {
    display: flex;
    justify-content: space-between;
    padding: 0 4px;
  }
  .link-button {
    appearance: none;
    background: none;
    border: none;
    padding: 4px 0;
    font-size: 12px;
    color: var(--ll-text-muted);
    cursor: pointer;
    font-family: inherit;
  }
  .link-button:hover { color: var(--ll-accent); text-decoration: underline; }
</style>
