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

<label class="switch">
  <span class="text">
    <span class="label">{label}</span>
    {#if description}
      <span class="description">{description}</span>
    {/if}
  </span>
  <input
    type="checkbox"
    bind:checked
    {disabled}
    onchange={() => onchange?.(checked)}
  />
  <span class="track" aria-hidden="true">
    <span class="thumb"></span>
  </span>
</label>

<style>
  .switch {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--ll-space-4);
    cursor: pointer;
  }

  .text {
    display: flex;
    flex-direction: column;
    gap: var(--ll-space-1);
  }

  .label {
    font-size: var(--ll-text-sm);
    font-weight: var(--ll-font-weight-medium);
    color: var(--ll-text);
  }

  .description {
    font-size: var(--ll-text-sm);
    color: var(--ll-text-muted);
    line-height: var(--ll-line-height-normal);
  }

  input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
    pointer-events: none;
  }

  .track {
    width: 2.5rem;
    height: 1.5rem;
    flex-shrink: 0;
    padding: 0.125rem;
    border-radius: var(--ll-radius-full);
    background: var(--ll-surface-pressed);
    transition: background-color var(--ll-duration-fast) var(--ll-ease-out);
  }

  .thumb {
    display: block;
    width: 1.25rem;
    height: 1.25rem;
    border-radius: var(--ll-radius-full);
    background: var(--ll-surface);
    box-shadow: var(--ll-shadow-xs);
    transition: transform var(--ll-duration-fast) var(--ll-ease-out);
  }

  input:checked + .track {
    background: var(--ll-accent);
  }

  input:checked + .track .thumb {
    background: var(--ll-accent-contrast);
    transform: translateX(1rem);
  }

  input:focus-visible + .track {
    outline: 2px solid var(--ll-focus-ring);
    outline-offset: 2px;
  }

  input:disabled + .track {
    opacity: 0.55;
  }
</style>
