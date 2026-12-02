<script lang="ts">
import type { Readable } from 'svelte/store';
import Button from '@/ui/components/Button.svelte';
import { i18n } from '@/ui/i18n.svelte';
import type { PopoverState } from './controller';

let {
  state: popover,
  onClose,
  onCopy,
  onRetry,
}: {
  state: Readable<PopoverState>;
  onClose: () => void;
  onCopy: () => void;
  onRetry: () => void;
} = $props();

const SOURCE_PREVIEW_LENGTH = 160;

const preview = $derived(
  $popover.original.length > SOURCE_PREVIEW_LENGTH
    ? `${$popover.original.slice(0, SOURCE_PREVIEW_LENGTH)}…`
    : $popover.original,
);
</script>

{#if $popover.visible}
  <div
    class="ll-popover"
    role="dialog"
    aria-live="polite"
    aria-label={i18n.t('selection.title')}
    style:left="{$popover.left}px"
    style:top="{$popover.top}px"
    data-placement={$popover.placement}
  >
    <header class="header">
      <span class="title">{i18n.t('selection.title')}</span>
      <button type="button" class="close" aria-label={i18n.t('selection.close')} onclick={onClose}>
        ×
      </button>
    </header>

    {#if preview}
      <p class="source">{preview}</p>
    {/if}

    {#if $popover.loading}
      <p class="status" aria-label={i18n.t('selection.loading')}>
        <span class="dot"></span>
        <span class="dot"></span>
        <span class="dot"></span>
      </p>
    {:else if $popover.error}
      <div class="error">
        <p class="error-message">{$popover.error}</p>
        <Button variant="secondary" size="sm" onclick={onRetry}>{i18n.t('selection.retry')}</Button>
      </div>
    {:else}
      <p class="translation">{$popover.translation}</p>
    {/if}

    {#if !$popover.loading && !$popover.error && $popover.translation}
      <footer class="footer">
        <Button variant="primary" size="sm" onclick={onCopy}>
          {$popover.copied ? i18n.t('selection.copied') : i18n.t('selection.copy')}
        </Button>
      </footer>
    {/if}
  </div>
{/if}

<style>
  .ll-popover {
    position: fixed;
    z-index: var(--ll-z-popover);
    width: min(360px, calc(100vw - 16px));
    max-height: calc(100vh - 16px);
    overflow-y: auto;
    pointer-events: auto;
    padding: var(--ll-space-4);
    border: 1px solid var(--ll-border);
    border-radius: var(--ll-radius-lg);
    background: var(--ll-surface-raised);
    color: var(--ll-text);
    box-shadow: var(--ll-shadow-2);
    font-family: var(--ll-font-sans);
    font-size: var(--ll-text-sm);
    line-height: var(--ll-leading-normal);
    animation: ll-popover-in var(--ll-duration-fast) var(--ll-ease-out);
  }

  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ll-space-2);
  }

  .title {
    font-size: var(--ll-text-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--ll-text-muted);
  }

  .close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.75rem;
    height: 1.75rem;
    padding: 0;
    border: 0;
    border-radius: var(--ll-radius-full);
    background: transparent;
    color: var(--ll-text-muted);
    font-size: var(--ll-text-lg);
    line-height: 1;
  }

  .close:hover {
    background: var(--ll-surface-sunken);
    color: var(--ll-text);
  }

  .source {
    display: -webkit-box;
    margin: var(--ll-space-2) 0 0;
    overflow: hidden;
    color: var(--ll-text-muted);
    font-size: var(--ll-text-xs);
    line-clamp: 2;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }

  .translation {
    margin: var(--ll-space-3) 0 0;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    user-select: text;
  }

  .status {
    display: flex;
    gap: var(--ll-space-1);
    margin: var(--ll-space-3) 0 0;
    padding: var(--ll-space-1) 0;
  }

  .dot {
    width: 0.4rem;
    height: 0.4rem;
    border-radius: var(--ll-radius-full);
    background: var(--ll-text-subtle);
    animation: ll-pulse 1s var(--ll-ease-out) infinite;
  }

  .dot:nth-child(2) {
    animation-delay: 120ms;
  }

  .dot:nth-child(3) {
    animation-delay: 240ms;
  }

  .error {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--ll-space-3);
    margin-top: var(--ll-space-3);
  }

  .error-message {
    margin: 0;
    color: var(--ll-danger);
  }

  .footer {
    display: flex;
    justify-content: flex-end;
    margin-top: var(--ll-space-3);
  }

  @keyframes ll-popover-in {
    from {
      opacity: 0;
      transform: translateY(2px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @keyframes ll-pulse {
    0%,
    100% {
      opacity: 0.3;
    }
    50% {
      opacity: 1;
    }
  }
</style>
