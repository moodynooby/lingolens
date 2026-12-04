<script lang="ts">
let {
  checked = $bindable(false),
  label,
  description,
  disabled = false,
  onchange,
}: {
  checked?: boolean;
  label: string;
  description?: string;
  disabled?: boolean;
  onchange?: (checked: boolean) => void;
} = $props();
</script>

<label class="switch" class:disabled>
  <div class="copy">
    <span class="label">{label}</span>
    {#if description}
      <span class="description">{description}</span>
    {/if}
  </div>
  <input
    type="checkbox"
    role="switch"
    bind:checked
    {disabled}
    aria-label={label}
    onchange={() => onchange?.(checked)}
  />
  <span class="track" aria-hidden="true">
    <span class="thumb"></span>
  </span>
</label>

<style>
  .switch {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ll-space-4);
    cursor: pointer;
  }

  .switch.disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .label {
    font-size: var(--ll-text-sm);
    font-weight: var(--ll-font-weight-medium);
    color: var(--ll-text);
  }

  .description {
    font-size: var(--ll-text-xs);
    color: var(--ll-text-muted);
    line-height: var(--ll-leading-normal);
  }

  input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
    pointer-events: none;
  }

  .track {
    position: relative;
    flex-shrink: 0;
    width: 40px;
    height: 24px;
    border-radius: var(--ll-radius-pill);
    background: var(--ll-neutral-300);
    border: 1px solid transparent;
    transition:
      background-color var(--ll-duration-normal) var(--ll-ease-out),
      border-color var(--ll-duration-normal) var(--ll-ease-out);
  }

  :global([data-theme='dark']) .track,
  :global(:root:not([data-theme='light'])) .track {
    background: var(--ll-neutral-600);
  }

  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme='light'])) .track {
      background: var(--ll-neutral-600);
    }
  }

  .thumb {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: white;
    box-shadow: 0 1px 3px oklch(0% 0 0 / 0.2), 0 1px 1px oklch(0% 0 0 / 0.1);
    transition: transform var(--ll-duration-normal) var(--ll-ease-spring);
  }

  input:checked + .track {
    background: var(--ll-accent);
  }

  input:checked + .track .thumb {
    transform: translateX(16px);
  }

  input:focus-visible + .track {
    outline: 2px solid var(--ll-accent);
    outline-offset: 2px;
    box-shadow: 0 0 0 4px var(--ll-focus-ring);
  }

  input:disabled + .track {
    opacity: 0.6;
  }
</style>
