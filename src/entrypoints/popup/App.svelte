<script lang="ts">
import { i18n } from '#i18n';
import { browser } from '#imports';
import Button from '@/ui/components/Button.svelte';
import Logo from '@/ui/components/Logo.svelte';
import ThemeToggle from '@/ui/components/ThemeToggle.svelte';

const version = browser.runtime.getManifest().version;
</script>

<main class="popup">
  <header class="header">
    <div class="brand">
      <Logo size={40} />
      <h1>{i18n.t('appName')}</h1>
    </div>
    <ThemeToggle compact />
  </header>
  <p class="tagline">{i18n.t('tagline')}</p>

  <section class="card">
    <p class="eyebrow">{i18n.t('popup.currentPage')}</p>
    <h2>{i18n.t('popup.readyTitle')}</h2>
    <p class="muted">{i18n.t('popup.readyBody')}</p>
    <div class="actions">
      <Button variant="primary" disabled>{i18n.t('popup.translatePage')}</Button>
      <Button variant="ghost" disabled>{i18n.t('popup.restoreOriginal')}</Button>
    </div>
  </section>

  <footer class="footer">
    <a href="options.html" target="_blank" rel="noreferrer">{i18n.t('popup.settings')}</a>
    <span>v{version}</span>
  </footer>
</main>

<style>
  .popup {
    display: grid;
    gap: var(--ll-space-4);
    width: 360px;
    padding: var(--ll-space-5);
    background: var(--ll-bg);
    color: var(--ll-text);
  }

  .header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--ll-space-3);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: var(--ll-space-3);
    min-width: 0;
  }

  h1 {
    margin: 0;
    font-size: var(--ll-text-lg);
    line-height: var(--ll-leading-tight);
    letter-spacing: -0.01em;
  }

  .tagline {
    margin: calc(var(--ll-space-3) * -1) 0 0;
    color: var(--ll-text-muted);
    font-size: var(--ll-text-xs);
  }

  .card {
    padding: var(--ll-space-4);
    background: var(--ll-surface);
    border: 1px solid var(--ll-border);
    border-radius: var(--ll-radius-lg);
    box-shadow: var(--ll-shadow-1);
  }

  .eyebrow {
    margin: 0 0 var(--ll-space-1);
    color: var(--ll-text-subtle);
    font-size: var(--ll-text-xs);
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  h2 {
    margin: 0;
    font-size: var(--ll-text-xl);
    line-height: var(--ll-leading-tight);
  }

  .muted {
    margin: var(--ll-space-2) 0 0;
    color: var(--ll-text-muted);
    font-size: var(--ll-text-sm);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ll-space-2);
    margin-top: var(--ll-space-4);
  }

  .footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: var(--ll-text-subtle);
    font-size: var(--ll-text-xs);
  }

  .footer a {
    color: var(--ll-text-muted);
    text-decoration: none;
  }

  .footer a:hover {
    color: var(--ll-text);
  }
</style>
