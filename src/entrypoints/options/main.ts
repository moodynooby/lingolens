import { mount } from 'svelte';
import '@/ui/theme/index.css';
import { initTheme } from '@/ui/theme/apply-theme';
import App from './App.svelte';

initTheme();

const target = document.getElementById('app');
if (!target) {
  throw new Error('Missing #app mount point');
}

const app = mount(App, { target });

export default app;
