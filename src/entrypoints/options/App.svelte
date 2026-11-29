<script lang="ts">
import { i18n } from '#i18n';
import { browser } from '#imports';
import Button from '@/ui/components/Button.svelte';
import Logo from '@/ui/components/Logo.svelte';
import Switch from '@/ui/components/Switch.svelte';
import ThemeToggle from '@/ui/components/ThemeToggle.svelte';

type SectionId = 'general' | 'appearance' | 'translation' | 'sites' | 'shortcuts' | 'about';

const sections: { id: SectionId; label: string }[] = [
  { id: 'general', label: i18n.t('options.general') },
  { id: 'appearance', label: i18n.t('options.appearance') },
  { id: 'translation', label: i18n.t('options.translation') },
  { id: 'sites', label: i18n.t('options.sites') },
  { id: 'shortcuts', label: i18n.t('options.shortcuts') },
  { id: 'about', label: i18n.t('options.about') },
];

let active = $state<SectionId>('appearance');
let demoSwitch = $state(true);

const activeLabel = $derived(sections.find((section) => section.id === active)?.label ?? '');
const version = browser.runtime.getManifest().version;
</script>

<div class="shell">
  <aside class="sidebar">
    <div class="brand">
      <Logo size={44} />
      <div>
        <strong>{i18n.t('appName')}</strong>
        <span>{i18n.t('tagline')}</span>
      </div>
    </div>

    <nav aria-label={i18n.t('options.title')}>
      {#each sections as section}
        <button
          type="button"
          class:active={active === section.id}
          onclick={() => (active = section.id)}
        >
          {section.label}
        </button>
      {/each}
    </nav>

    <p class="version">v{version}</p>
  </aside>

  <main class="content">
    <header class="page-header">
      <p class="eyebrow">{i18n.t('options.title')}</p>
      <h1>{activeLabel}</h1>
    </header>

    {#if active === 'appearance'}
      <section class="panel">
        <h2>{i18n.t('options.theme')}</h2>
        <p class="muted">
          Choose how LingoLens looks across the popup, options, and in-page UI.
        </p>
        <ThemeToggle />
      </section>

      <section class="panel">
        <h2>{i18n.t('options.designPreview')}</h2>
        <p class="muted">{i18n.t('options.designPreviewBody')}</p>

        <div class="preview-grid">
          <div class="preview-block">
            <h3>{i18n.t('options.buttons')}</h3>
            <div class="row">
              <Button variant="primary">{i18n.t('options.primary')}</Button>
              <Button variant="secondary">{i18n.t('options.secondary')}</Button>
              <Button variant="ghost">{i18n.t('options.ghost')}</Button>
              <Button variant="danger">{i18n.t('options.danger')}</Button>
            </div>
          </div>

          <div class="preview-block">
            <Switch
              bind:checked={demoSwitch}
              label={i18n.t('options.switchExample')}
              description={i18n.t('options.switchDescription')}
            />
          </div>
        </div>
      </section>
    {:else}
      <section class="panel empty">
        <h2>{activeLabel}</h2>
        <p class="muted">{i18n.t('options.comingSoon')}</p>
      </section>
    {/if}
  </main>
</div>

<style>
  .shell {
    display: grid;
    grid-template-columns: 248px minmax(0, 1fr);
    min-height: 100vh;
    background: var(--ll-bg);
    color: var(--ll-text);
  }

  .sidebar {
    display: flex;
    flex-direction: column;
    gap: var(--ll-space-6);
    padding: var(--ll-space-6) var(--ll-space-4);
    background: var(--ll-surface);
    border-right: 1px solid var(--ll-border);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: var(--ll-space-3);
  }

  .brand div {
    display: grid;
    gap: 0.125rem;
  }

  .brand strong {
    font-size: var(--ll-text-md);
    line-height: var(--ll-leading-tight);
  }

  .brand span {
    color: var(--ll-text-muted);
    font-size: var(--ll-text-xs);
  }

  nav {
    display: grid;
    gap: var(--ll-space-1);
  }

  nav button {
    width: 100%;
    padding: var(--ll-space-2) var(--ll-space-3);
    border: 0;
    border-radius: var(--ll-radius-md);
    background: transparent;
    color: var(--ll-text-muted);
    font-size: var(--ll-text-sm);
    font-weight: 600;
    text-align: left;
    transition:
      background var(--ll-duration-fast) var(--ll-ease-out),
      color var(--ll-duration-fast) var(--ll-ease-out);
  }

  nav button:hover {
    background: var(--ll-surface-sunken);
    color: var(--ll-text);
  }

  nav button.active {
    background: var(--ll-surface-sunken);
    color: var(--ll-text);
  }

  .version {
    margin: auto 0 0;
    color: var(--ll-text-subtle);
    font-size: var(--ll-text-xs);
  }

  .content {
    width: 100%;
    max-width: 880px;
    padding: var(--ll-space-10) var(--ll-space-8);
  }

  .page-header {
    margin-bottom: var(--ll-space-6);
  }

  .eyebrow {
    margin: 0 0 var(--ll-space-1);
    color: var(--ll-text-subtle);
    font-size: var(--ll-text-xs);
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  h1 {
    margin: 0;
    font-size: var(--ll-text-2xl);
    line-height: var(--ll-leading-tight);
    letter-spacing: -0.02em;
  }

  .panel {
    margin-bottom: var(--ll-space-4);
    padding: var(--ll-space-5);
    background: var(--ll-surface);
    border: 1px solid var(--ll-border);
    border-radius: var(--ll-radius-lg);
    box-shadow: var(--ll-shadow-1);
  }

  .panel h2 {
    margin: 0;
    font-size: var(--ll-text-lg);
  }

  .panel h3 {
    margin: 0 0 var(--ll-space-3);
    color: var(--ll-text-muted);
    font-size: var(--ll-text-xs);
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .muted {
    margin: var(--ll-space-2) 0 0;
    color: var(--ll-text-muted);
    font-size: var(--ll-text-sm);
  }

  .preview-grid {
    display: grid;
    gap: var(--ll-space-5);
    margin-top: var(--ll-space-5);
  }

  .preview-block {
    padding: var(--ll-space-4);
    background: var(--ll-surface-sunken);
    border-radius: var(--ll-radius-md);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ll-space-2);
  }

  .empty {
    min-height: 220px;
    display: grid;
    align-content: center;
  }

  @media (max-width: 760px) {
    .shell {
      grid-template-columns: 1fr;
    }

    .sidebar {
      border-right: 0;
      border-bottom: 1px solid var(--ll-border);
    }

    .content {
      padding: var(--ll-space-6) var(--ll-space-4);
    }
  }
</style>
