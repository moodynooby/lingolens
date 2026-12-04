<script lang="ts">
let { size = 40 }: { size?: number } = $props();
</script>

<div class="mark" style={`--logo-size: ${size}px`} aria-hidden="true">
  <svg viewBox="0 0 32 32" role="presentation">
    <circle cx="14" cy="14" r="7.5" fill="none" stroke="currentColor" stroke-width="2.5" />
    <path d="M19.5 19.5 26 26" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
    <path
      d="M24 5.5 24.8 7.7 27 8.5 24.8 9.3 24 11.5 23.2 9.3 21 8.5 23.2 7.7Z"
      fill="currentColor"
    />
  </svg>
</div>

<style>
  .mark {
    display: grid;
    flex: none;
    place-items: center;
    width: var(--logo-size);
    height: var(--logo-size);
    color: var(--ll-accent-contrast);
    background: linear-gradient(135deg, var(--ll-accent-600), var(--ll-accent-400));
    border-radius: var(--ll-radius-md);
    box-shadow: var(--ll-shadow-1);
  }

  .mark svg {
    width: 65%;
    height: 65%;
  }
</style>
