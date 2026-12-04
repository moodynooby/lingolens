<script lang="ts">
import type { ThemePreference } from '@/core/settings/schema';
import { t } from '@/ui/i18n.svelte';
import { settingsStore } from '@/ui/stores/settings';

let { compact = false }: { compact?: boolean } = $props();

const options: { value: ThemePreference; labelKey: string }[] = [
  { value: 'system', labelKey: 'theme.system' },
  { value: 'light', labelKey: 'theme.light' },
  { value: 'dark', labelKey: 'theme.dark' },
];

function set(value: ThemePreference): void {
  void settingsStore.patch({ theme: value });
}
</script>

<div class="toggle" class:compact role="radiogroup" aria-label={t('theme.label')}>
  {#each options as option}
    <button
      type="button"
      role="radio"
      aria-checked={$settingsStore.theme === option.value}
      class:active={$settingsStore.theme === option.value}
      onclick={() => set(option.value)}
    >
      {t(option.labelKey)}
    </button>
  {/each}
</div>

<style>
  .toggle {
    display: inline-flex;
    gap: 2px;
    padding: 3px;
    background: var(--ll-surface-sunken);
    border: 1px solid var(--ll-border-muted);
    border-radius: var(--ll-radius-md);
  }

  button {
    padding: 0.375rem 0.75rem;
    border: none;
    border-radius: calc(var(--ll-radius-md) - 3px);
    background: transparent;
    color: var(--ll-text-muted);
    font-size: var(--ll-text-xs);
    font-weight: var(--ll-font-weight-medium);
    line-height: 1;
    cursor: pointer;
    transition:
      background-color var(--ll-duration-fast) var(--ll-ease-out),
      color var(--ll-duration-fast) var(--ll-ease-out),
      box-shadow var(--ll-duration-fast) var(--ll-ease-out);
  }

  button:hover:not(.active) {
    color: var(--ll-text);
  }

  button.active {
    background: var(--ll-surface-raised);
    color: var(--ll-text);
    box-shadow: var(--ll-shadow-1);
  }

  .compact button {
    padding: 0.3125rem 0.625rem;
    font-size: var(--ll-text-2xs);
  }
</style>
