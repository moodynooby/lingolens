<script lang="ts">
import { onMount } from 'svelte';
import type { ThemePreference } from '@/core/settings/schema';
import { settings } from '@/core/settings/store';
import { i18n } from '@/ui/i18n.svelte';

let { compact = false }: { compact?: boolean } = $props();

let theme = $state<ThemePreference>('system');

const options: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: i18n.t('options.themeSystem') },
  { value: 'light', label: i18n.t('options.themeLight') },
  { value: 'dark', label: i18n.t('options.themeDark') },
];

onMount(() => {
  let active = true;

  settings.getValue().then((value) => {
    if (active) theme = value.theme;
  });

  const unwatch = settings.watch((value) => {
    theme = value.theme;
  });

  return () => {
    active = false;
    unwatch();
  };
});

async function choose(next: ThemePreference) {
  theme = next;
  const current = await settings.getValue();
  await settings.setValue({ ...current, theme: next });
}
</script>

<div class="segmented" class:compact role="group" aria-label={i18n.t('options.theme')}>
  {#each options as option}
    <button
      type="button"
      class:active={theme === option.value}
      aria-pressed={theme === option.value}
      onclick={() => choose(option.value)}
    >
      {option.label}
    </button>
  {/each}
</div>

<style>
  .segmented {
    display: inline-flex;
    gap: 2px;
    padding: 3px;
    background: var(--ll-surface-sunken);
    border: 1px solid var(--ll-border);
    border-radius: var(--ll-radius-full);
  }

  button {
    border: 0;
    border-radius: var(--ll-radius-full);
    background: transparent;
    color: var(--ll-text-muted);
    padding: 0.375rem 0.75rem;
    font-size: var(--ll-text-xs);
    font-weight: 600;
    line-height: 1;
    transition:
      background var(--ll-duration-fast) var(--ll-ease-out),
      color var(--ll-duration-fast) var(--ll-ease-out);
  }

  button:hover {
    color: var(--ll-text);
  }

  button.active {
    background: var(--ll-surface);
    color: var(--ll-text);
    box-shadow: var(--ll-shadow-1);
  }

  .compact button {
    padding: 0.25rem 0.5rem;
    font-size: 0.6875rem;
  }
</style>
