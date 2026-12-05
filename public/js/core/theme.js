// Světlý / tmavý motiv podle nastavení (nebo systému) + barva lišty prohlížeče.
import { store } from './store.js';

const mq = matchMedia('(prefers-color-scheme: dark)');

export function resolvedTheme() {
  const t = store.get().settings.theme;
  if (t === 'light' || t === 'dark') return t;
  return mq.matches ? 'dark' : 'light';
}

export function applyTheme() {
  const t = resolvedTheme();
  document.documentElement.dataset.theme = t;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = t === 'dark' ? '#16171A' : '#E4E7EB';
}

mq.addEventListener?.('change', () => { if (store.get().settings.theme === 'system') applyTheme(); });
