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
  /** Id of the control inside this field, used for label association. */
  for?: string;
} = $props();
</script>

<div class="field">
  <div class="copy">
    <label for={htmlFor}>{label}</label>
    {#if description}
      <p class="description">{description}</p>
    {/if}
  </div>
  <div class="control">
    {@render children?.()}
  </div>
</div>

<style>
  .field {
    display: flex;
    flex-direction: column;
    gap: var(--ll-space-2);
  }

  .copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  label {
    font-size: var(--ll-text-sm);
    font-weight: var(--ll-font-weight-medium);
    color: var(--ll-text);
    letter-spacing: -0.005em;
  }

  .description {
    margin: 0;
    color: var(--ll-text-muted);
    font-size: var(--ll-text-xs);
    line-height: var(--ll-leading-normal);
  }

  .control {
    min-width: 0;
    max-width: 100%;
  }
</style>
