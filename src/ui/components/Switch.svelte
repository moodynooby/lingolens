<script lang="ts">
let {
  checked = $bindable(false),
  label,
  description,
  disabled = false,
}: {
  checked?: boolean;
  label: string;
  description?: string;
  disabled?: boolean;
} = $props();
</script>

<label class="switch">
  <span class="copy">
    <span class="label">{label}</span>
    {#if description}
      <span class="description">{description}</span>
    {/if}
  </span>
  <input type="checkbox" bind:checked {disabled} />
  <span class="track" aria-hidden="true"><span class="thumb"></span></span>
</label>

<style>
  .switch {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ll-space-4);
    cursor: pointer;
  }

  .copy {
    display: grid;
    gap: 0.125rem;
  }

  .label {
    color: var(--ll-text);
    font-size: var(--ll-text-sm);
    font-weight: 600;
  }

  .description {
    color: var(--ll-text-muted);
    font-size: var(--ll-text-xs);
  }

  input {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }

  .track {
    position: relative;
    flex: none;
    width: 2.5rem;
    height: 1.5rem;
    background: var(--ll-surface-sunken);
    border: 1px solid var(--ll-border);
    border-radius: var(--ll-radius-full);
    transition:
      background var(--ll-duration-fast) var(--ll-ease-out),
      border-color var(--ll-duration-fast) var(--ll-ease-out);
  }

  .thumb {
    position: absolute;
    top: 0.1875rem;
    left: 0.1875rem;
    width: 1rem;
    height: 1rem;
    background: var(--ll-text-muted);
    border-radius: 50%;
    transition:
      transform var(--ll-duration-fast) var(--ll-ease-out),
      background var(--ll-duration-fast) var(--ll-ease-out);
  }

  input:checked + .track {
    background: var(--ll-accent);
    border-color: var(--ll-accent);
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
