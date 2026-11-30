<script module lang="ts">
export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}
</script>

<script lang="ts">
let {
  value = $bindable(),
  options,
  label,
  disabled = false,
  onchange,
}: {
  value: string;
  options: SelectOption[];
  label?: string;
  disabled?: boolean;
  onchange?: (value: string) => void;
} = $props();
</script>

<label class="select">
  {#if label}<span class="label">{label}</span>{/if}
  <select {disabled} bind:value onchange={() => onchange?.(value)}>
    {#each options as option (option.value)}
      <option value={option.value} disabled={option.disabled}>{option.label}</option>
    {/each}
  </select>
</label>

<style>
  .select {
    display: inline-grid;
    gap: var(--ll-space-1);
    max-width: 100%;
  }

  .label {
    color: var(--ll-text-muted);
    font-size: var(--ll-text-xs);
    font-weight: 600;
  }

  select {
    min-height: 2.5rem;
    padding: 0 var(--ll-space-3);
    background: var(--ll-surface);
    border: 1px solid var(--ll-border);
    border-radius: var(--ll-radius-md);
    color: var(--ll-text);
    font: inherit;
    font-size: var(--ll-text-sm);
    transition: border-color var(--ll-duration-fast) var(--ll-ease-out);
  }

  select:hover:not(:disabled) {
    border-color: var(--ll-border-strong);
  }

  select:focus-visible {
    outline: 2px solid var(--ll-focus-ring);
    outline-offset: 2px;
  }

  select:disabled {
    opacity: 0.55;
  }
</style>
