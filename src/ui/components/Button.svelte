<script lang="ts">
import type { Snippet } from 'svelte';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md';

let {
  variant = 'secondary',
  size = 'md',
  type = 'button',
  disabled = false,
  children,
  onclick,
}: {
  variant?: Variant;
  size?: Size;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  children?: Snippet;
  onclick?: (event: MouseEvent) => void;
} = $props();
</script>

<button {type} {disabled} {onclick} class="button {variant} {size}">
  {@render children?.()}
</button>

<style>
  .button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--ll-space-2);
    border: 1px solid transparent;
    border-radius: var(--ll-radius-md);
    font-weight: 600;
    line-height: 1;
    text-decoration: none;
    transition:
      background var(--ll-duration-fast) var(--ll-ease-out),
      border-color var(--ll-duration-fast) var(--ll-ease-out),
      color var(--ll-duration-fast) var(--ll-ease-out),
      transform var(--ll-duration-fast) var(--ll-ease-out);
  }

  .button:active:not(:disabled) {
    transform: translateY(1px);
  }

  .button:disabled {
    opacity: 0.55;
  }

  .sm {
    min-height: 2rem;
    padding: 0 var(--ll-space-3);
    font-size: var(--ll-text-xs);
  }

  .md {
    min-height: 2.5rem;
    padding: 0 var(--ll-space-4);
    font-size: var(--ll-text-sm);
  }

  .primary {
    background: var(--ll-accent);
    color: var(--ll-accent-contrast);
  }

  .primary:hover:not(:disabled) {
    background: var(--ll-accent-hover);
  }

  .secondary {
    background: var(--ll-surface);
    border-color: var(--ll-border);
    color: var(--ll-text);
  }

  .secondary:hover:not(:disabled) {
    border-color: var(--ll-border-strong);
    background: var(--ll-surface-raised);
  }

  .ghost {
    background: transparent;
    color: var(--ll-text-muted);
  }

  .ghost:hover:not(:disabled) {
    background: var(--ll-surface-sunken);
    color: var(--ll-text);
  }

  .danger {
    background: var(--ll-danger);
    color: var(--ll-accent-contrast);
  }

  .danger:hover:not(:disabled) {
    filter: brightness(1.06);
  }
</style>
