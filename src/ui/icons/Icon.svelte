<script lang="ts">
import { type IconName, iconPaths } from './paths';

const filledIcons = new Set<IconName>(['brandGoogle', 'brandBing', 'brandYandex']);

let {
  name,
  size = 16,
  filled = false,
}: {
  name: IconName;
  size?: number;
  filled?: boolean;
} = $props();

const isFilled = $derived(filled || filledIcons.has(name));
</script>

<svg
  viewBox="0 0 24 24"
  width={size}
  height={size}
  fill={isFilled ? 'currentColor' : 'none'}
  stroke={isFilled ? 'none' : 'currentColor'}
  stroke-width="1.75"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
>
  {#each iconPaths[name] as d (d)}
    <path {d} />
  {/each}
</svg>
