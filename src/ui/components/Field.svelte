<script lang="ts">
import type { Snippet } from 'svelte';

let {
  label,
  description,
  children,
  for: htmlFor,
}: {
  label: string;
  description?: string;
  children?: Snippet;
  /** Id of the control inside the field, so the label is programmatically linked. */
  for?: string;
} = $props();
</script>

<div class="field">
 <div class="text">
 <label class="label" for={htmlFor}>{label}</label>
 {#if description}<p class="description">{description}</p>{/if}
 </div>
  <div class="control">{@render children?.()}</div>
</div>

<style>
  .field {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--ll-space-3) var(--ll-space-4);
  }

  .text {
    display: grid;
    gap: 0.125rem;
    min-width: 0;
    flex: 1 1 220px;
  }

  .label {
    color: var(--ll-text);
    font-size: var(--ll-text-sm);
    font-weight: 600;
  }

  .description {
    margin: 0;
    color: var(--ll-text-muted);
    font-size: var(--ll-text-xs);
  }

  .control {
    min-width: 0;
    max-width: 100%;
  }
</style>
