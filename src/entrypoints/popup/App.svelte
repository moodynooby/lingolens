<script lang="ts">
import { onMount } from 'svelte';
import { i18n } from '#i18n';
import { browser } from '#imports';
import type { PageState, PageStatus, TranslationErrorPayload } from '@/core/messaging/contracts';
import { messenger } from '@/core/messaging/messenger';
import Button from '@/ui/components/Button.svelte';
import Logo from '@/ui/components/Logo.svelte';
import ThemeToggle from '@/ui/components/ThemeToggle.svelte';

const version = browser.runtime.getManifest().version;
const POLL_INTERVAL_MS = 450;

let tabId = $state<number | null>(null);
let status = $state<PageStatus | null>(null);
let errorMessage = $state<string | null>(null);
let busy = $state(false);
let pollTimer: ReturnType<typeof setInterval> | null = null;

const pageState = $derived<PageState>(status?.state ?? 'idle');
const canTranslate = $derived(
  tabId !== null && !busy && (pageState === 'idle' || pageState === 'error'),
);
const canRestore = $derived(
  tabId !== null &&
    !busy &&
    (pageState === 'translating' ||
      pageState === 'translated' ||
      (pageState === 'error' && (status?.translatedCount ?? 0) > 0)),
);

const heading = $derived.by(() => {
  switch (pageState) {
    case 'translating':
      return i18n.t('popup.translating');
    case 'translated':
      return i18n.t('popup.translated');
    case 'error':
      return i18n.t('popup.error');
    default:
      return i18n.t('popup.readyTitle');
  }
});

const progressPercent = $derived(
  status && status.totalCount > 0
    ? Math.min(100, Math.round((status.translatedCount / status.totalCount) * 100))
    : 0,
);

const detail = $derived.by(() => {
  if (!status || pageState === 'idle') return i18n.t('popup.readyBody');
  if (pageState === 'error') {
    return status.error ? describeError(status.error) : i18n.t('popup.error');
  }
  if (pageState === 'translating' && status.totalCount === 0) {
    return i18n.t('popup.translating');
  }
  return `${i18n.t('popup.progress')}: ${status.translatedCount} / ${status.totalCount}`;
});

function describeError(error: TranslationErrorPayload): string {
  if (error.code === 'restricted_page') return i18n.t('popup.restricted');
  if (isContextInvalidated(error.message)) return i18n.t('popup.reloadPage');
  return error.message || i18n.t('popup.error');
}

function describeUnknown(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (isContextInvalidated(message)) return i18n.t('popup.reloadPage');
  return message || i18n.t('popup.error');
}

function isContextInvalidated(message: string): boolean {
  return /context invalidated|receiving end does not exist|message port closed/i.test(message);
}

function stopPolling(): void {
  if (pollTimer === null) return;
  clearInterval(pollTimer);
  pollTimer = null;
}

function startPolling(): void {
  if (pollTimer !== null || tabId === null) return;
  pollTimer = setInterval(() => {
    void refreshStatus();
  }, POLL_INTERVAL_MS);
}

async function refreshStatus(): Promise<void> {
  if (tabId === null) return;

  try {
    const next = await messenger.sendMessage('page.getStatus', undefined, tabId);
    status = next;
    if (next.state !== 'translating') stopPolling();
  } catch {
    stopPolling();
  }
}

async function loadCurrentPage(): Promise<void> {
  try {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    tabId = tab?.id ?? null;
  } catch {
    tabId = null;
  }

  if (tabId === null) return;

  try {
    // Do not inject on open: only show state if the controller is already there.
    await messenger.sendMessage('page.ping', undefined, tabId);
    const current = await messenger.sendMessage('page.getStatus', undefined, tabId);
    status = current;
    if (current.state === 'translating') startPolling();
  } catch {
    // No content script yet; the popup shows the idle state.
  }
}

async function translatePage(): Promise<void> {
  if (tabId === null || busy) return;

  busy = true;
  errorMessage = null;

  try {
    const result = await messenger.sendMessage('page.requestTranslate', { tabId });
    if (!result.ok) {
      errorMessage = describeError(result.error);
      return;
    }

    await refreshStatus();
    startPolling();
  } catch (error) {
    errorMessage = describeUnknown(error);
  } finally {
    busy = false;
  }
}

async function restorePage(): Promise<void> {
  if (tabId === null || busy) return;

  busy = true;
  errorMessage = null;

  try {
    const result = await messenger.sendMessage('page.requestRestore', { tabId });
    if (!result.ok) {
      errorMessage = describeError(result.error);
      return;
    }

    stopPolling();
    status = await messenger.sendMessage('page.getStatus', undefined, tabId);
  } catch (error) {
    errorMessage = describeUnknown(error);
  } finally {
    busy = false;
  }
}

onMount(() => {
  void loadCurrentPage();
  return () => stopPolling();
});
</script>

<main class="popup">
  <header class="header">
    <div class="brand">
      <Logo size={40} />
      <h1>{i18n.t('appName')}</h1>
    </div>
    <ThemeToggle compact />
  </header>
  <p class="tagline">{i18n.t('tagline')}</p>

  <section class="card" aria-live="polite">
    <p class="eyebrow">{i18n.t('popup.currentPage')}</p>
    <h2>{heading}</h2>
    <p class="muted">{detail}</p>

    {#if pageState === 'translating' || pageState === 'translated'}
      <div
        class="meter"
        role="progressbar"
        aria-valuemin="0"
        aria-valuemax={status?.totalCount ?? 0}
        aria-valuenow={status?.translatedCount ?? 0}
      >
        <span style:width="{progressPercent}%"></span>
      </div>
    {/if}

    {#if errorMessage}
      <p class="error">{errorMessage}</p>
    {:else if status?.error && pageState !== 'error'}
      <p class="warning">{status.error.message}</p>
    {/if}

    <div class="actions">
      <Button variant="primary" disabled={!canTranslate} onclick={translatePage}>
        {i18n.t('popup.translate')}
      </Button>
      <Button variant="ghost" disabled={!canRestore} onclick={restorePage}>
        {i18n.t('popup.restore')}
      </Button>
    </div>
  </section>

  <footer class="footer">
    <a href="options.html" target="_blank" rel="noreferrer">{i18n.t('popup.settings')}</a>
    <span>v{version}</span>
  </footer>
</main>

<style>
  .popup {
    display: grid;
    gap: var(--ll-space-4);
    width: 360px;
    padding: var(--ll-space-5);
    background: var(--ll-bg);
    color: var(--ll-text);
  }

  .header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--ll-space-3);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: var(--ll-space-3);
    min-width: 0;
  }

  h1 {
    margin: 0;
    font-size: var(--ll-text-lg);
    line-height: var(--ll-leading-tight);
    letter-spacing: -0.01em;
  }

  .tagline {
    margin: calc(var(--ll-space-3) * -1) 0 0;
    color: var(--ll-text-muted);
    font-size: var(--ll-text-xs);
  }

  .card {
    padding: var(--ll-space-4);
    background: var(--ll-surface);
    border: 1px solid var(--ll-border);
    border-radius: var(--ll-radius-lg);
    box-shadow: var(--ll-shadow-1);
  }

  .eyebrow {
    margin: 0 0 var(--ll-space-1);
    color: var(--ll-text-subtle);
    font-size: var(--ll-text-xs);
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  h2 {
    margin: 0;
    font-size: var(--ll-text-xl);
    line-height: var(--ll-leading-tight);
  }

  .muted {
    margin: var(--ll-space-2) 0 0;
    color: var(--ll-text-muted);
    font-size: var(--ll-text-sm);
  }

  .meter {
    overflow: hidden;
    height: 0.375rem;
    margin-top: var(--ll-space-3);
    background: var(--ll-surface-sunken);
    border-radius: var(--ll-radius-full, 999px);
  }

  .meter span {
    display: block;
    height: 100%;
    background: var(--ll-accent);
    transition: width var(--ll-duration-fast) var(--ll-ease-out);
  }

  .error,
  .warning {
    margin: var(--ll-space-2) 0 0;
    font-size: var(--ll-text-xs);
  }

  .error {
    color: var(--ll-danger);
  }

  .warning {
    color: var(--ll-text-muted);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ll-space-2);
    margin-top: var(--ll-space-4);
  }

  .footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: var(--ll-text-subtle);
    font-size: var(--ll-text-xs);
  }

  .footer a {
    color: var(--ll-text-muted);
    text-decoration: none;
  }

  .footer a:hover {
    color: var(--ll-text);
  }
</style>
