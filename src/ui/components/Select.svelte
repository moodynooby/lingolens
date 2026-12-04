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
  id,
  disabled = false,
  onchange,
}: {
  value: string;
  options: SelectOption[];
  label: string;
  id?: string;
  disabled?: boolean;
  onchange?: (value: string) => void;
} = $props();
</script>

<select
  {id}
  bind:value
  {disabled}
  aria-label={label}
  onchange={() => onchange?.(value)}
>
  {#each options as option (option.value)}
    <option value={option.value} disabled={option.disabled}>
      {option.label}
    </option>
  {/each}
</select>

<style>
  select {
    width: 100%;
    min-width: 0;
    max-width: 100%;
    padding: 0.5625rem 2.25rem 0.5625rem 0.75rem;
    border: 1px solid var(--ll-border);
    border-radius: var(--ll-radius-md);
    background-color: var(--ll-surface-raised);
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%236b7280' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 0.625rem center;
    background-size: 16px;
    color: var(--ll-text);
    font-size: var(--ll-text-sm);
    line-height: var(--ll-leading-normal);
    appearance: none;
    cursor: pointer;
    box-shadow: var(--ll-shadow-1);
    transition:
      border-color var(--ll-duration-fast) var(--ll-ease-out),
      box-shadow var(--ll-duration-fast) var(--ll-ease-out),
      background-color var(--ll-duration-fast) var(--ll-ease-out);
  }

  select:hover:not(:disabled) {
    border-color: var(--ll-border-strong);
    background-color: var(--ll-surface);
  }

  select:focus-visible {
    border-color: var(--ll-accent);
  }

  select:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
</style>
