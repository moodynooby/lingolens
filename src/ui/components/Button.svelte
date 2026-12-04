<script lang="ts">
import type { Snippet } from 'svelte';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md';

let {
  variant = 'secondary',
  size = 'md',
  type = 'button',
  disabled = false,
  onclick,
  children,
}: {
  variant?: Variant;
  size?: Size;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  onclick?: (e: MouseEvent) => void;
  children?: Snippet;
} = $props();
</script>

<button class={`btn ${variant} ${size}`} {type} {disabled} {onclick}>
  {@render children?.()}
</button>

<style>
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--ll-space-2);
    border: 1px solid transparent;
    border-radius: var(--ll-radius-md);
    font-weight: var(--ll-font-weight-medium);
    line-height: 1;
    letter-spacing: -0.005em;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color var(--ll-duration-fast) var(--ll-ease-out),
      border-color var(--ll-duration-fast) var(--ll-ease-out),
      color var(--ll-duration-fast) var(--ll-ease-out),
      box-shadow var(--ll-duration-fast) var(--ll-ease-out),
      transform var(--ll-duration-fast) var(--ll-ease-out);
  }

  .btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .btn:not(:disabled):active {
    transform: translateY(0.5px) scale(0.995);
  }

  .sm {
    padding: 0.4375rem 0.75rem;
    font-size: var(--ll-text-xs);
    border-radius: var(--ll-radius-sm);
  }

  .md {
    padding: 0.5625rem 1rem;
    font-size: var(--ll-text-sm);
  }

  .primary {
    background: linear-gradient(180deg, color-mix(in oklch, var(--ll-accent) 92%, white 8%), var(--ll-accent));
    color: var(--ll-accent-contrast);
    border-color: color-mix(in oklch, var(--ll-accent) 85%, black 15%);
    box-shadow:
      0 1px 2px color-mix(in oklch, var(--ll-accent) 30%, transparent),
      inset 0 1px 0 color-mix(in oklch, white 18%, transparent);
  }

  .primary:hover:not(:disabled) {
    background: linear-gradient(180deg, color-mix(in oklch, var(--ll-accent-hover) 90%, white 10%), var(--ll-accent-hover));
    box-shadow:
      0 4px 12px -2px color-mix(in oklch, var(--ll-accent) 40%, transparent),
      inset 0 1px 0 color-mix(in oklch, white 20%, transparent);
  }

  .secondary {
    background: var(--ll-surface-raised);
    color: var(--ll-text);
    border-color: var(--ll-border);
    box-shadow: var(--ll-shadow-1);
  }

  .secondary:hover:not(:disabled) {
    background: var(--ll-surface-sunken);
    border-color: var(--ll-border-strong);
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
    background: var(--ll-danger-subtle);
    color: var(--ll-danger);
    border-color: color-mix(in oklch, var(--ll-danger) 20%, transparent);
  }

  .danger:hover:not(:disabled) {
    background: color-mix(in oklch, var(--ll-danger) 14%, var(--ll-surface-raised));
    border-color: color-mix(in oklch, var(--ll-danger) 30%, transparent);
  }
</style>
