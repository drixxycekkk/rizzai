// Start appky: obrazovky, motiv, rámeček telefonu, engine, odkazy z pozvánek, PWA.
import { on } from './core/dom.js';
import { store } from './core/store.js';
import * as router from './core/router.js';
import { nav } from './core/router.js';
import { purgeHistory } from './core/model.js';
import { applyTheme } from './core/theme.js';
import { filesFrom, setHandoff } from './core/images.js';
import { initSheets, sheetCount } from './ui/sheet.js';
import { initToasts, toast } from './ui/toast.js';
import { initEngine } from './engine/index.js';

import { onboarding, install } from './screens/onboarding.js';
import { home } from './screens/home.js';
import { history as historyScreen } from './screens/history.js';
import { account, settings } from './screens/account.js';
import { composer } from './screens/composer.js';
import { processing, error } from './screens/processing.js';
import { results, edit, copied } from './screens/results.js';
import { analysis, story, thread } from './screens/analysis.js';
import { login, done } from './screens/paywall.js';
import { limit, invite, accepted, claimInvite } from './screens/limit.js';
import { openDev } from './screens/dev.js';
import { openDemoInfo } from './ui/demo.js';

const $ = (id) => document.getElementById(id);

// ---------- rámeček telefonu na počítači ----------
function fit() {
  const s = Math.min(1, (innerHeight - 40) / (844 + 26), (innerWidth - 40) / (390 + 26));
  document.documentElement.style.setProperty('--scale', String(Math.max(0.5, s)));
}

function clock() {
  const d = new Date();
  $('sb-time').textContent = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}

async function boot() {
  applyTheme();
  fit();
  addEventListener('resize', fit);
  clock();
  setInterval(clock, 10000);

  router.register(onboarding, install, home, historyScreen, account, settings, composer, processing, error,
    results, edit, copied, analysis, story, thread, login, done, limit, invite, accepted);
  router.init({ screensEl: $('screens'), tabbarEl: $('tabbar') });
  initSheets($('sheets'));
  initToasts($('toasts'));

  // globální „Zpět“ v horních lištách
  on($('screens'), 'click', '[data-act="back"]', () => nav.back());
  on($('screens'), 'click', '[data-demo]', () => openDemoInfo());

  // engine nesmí zdržet start: max 1,5 s
  await Promise.race([initEngine(), new Promise((r) => setTimeout(r, 1500))]);

  purgeHistory();

  // odkaz z pozvánky ?i=KOD&n=Jméno
  const url = new URL(location.href);
  let start = null;
  const code = (url.searchParams.get('i') || '').toUpperCase();
  if (code) {
    const p = claimInvite(code, (url.searchParams.get('n') || '').slice(0, 24));
    if (p) start = ['accepted', p];
  }
  if (url.search) history.replaceState(history.state, '', url.pathname + url.hash);

  if (!start) start = store.get().onboarded ? ['home', {}] : ['onboarding', {}];
  await nav.root(start[0], start[1]);

  setTimeout(() => $('boot').classList.add('out'), 350);
  setTimeout(() => $('boot').remove(), 1100);

  if (location.hash === '#dev') { history.replaceState(history.state, '', location.pathname); setTimeout(openDev, 600); }
}

// ---------- klávesy ----------
addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, textarea')) return;
  if (e.shiftKey && (e.key === 'D' || e.key === 'd')) { e.preventDefault(); openDev(); }
  if (e.key === 'Escape' && !sheetCount() && nav.depth() > 1) nav.back();
});

// ---------- vložení / přetažení obrázku kdekoli mimo nahrávání ----------
function takeFiles(files) {
  if (!files.length || !store.get().onboarded) return;
  const top = nav.top();
  if (!top || top.id === 'composer' || top.id === 'processing' || sheetCount()) return;
  setHandoff(files);
  nav.push('composer', { mode: 'replies' });
}
document.addEventListener('paste', (e) => {
  if (nav.top()?.id === 'composer') return;
  const files = filesFrom(e.clipboardData);
  if (files.length) { e.preventDefault(); takeFiles(files); }
});
addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
addEventListener('drop', (e) => {
  if (nav.top()?.id === 'composer') return;
  e.preventDefault();
  takeFiles(filesFrom(e.dataTransfer));
});

// ---------- PWA ----------
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__installPrompt = e; });
addEventListener('appinstalled', () => { window.__installPrompt = null; toast('codepsat je na ploše'); });
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
addEventListener('pagehide', () => store.flush());
document.addEventListener('visibilitychange', () => { if (document.hidden) store.flush(); });

boot().catch((err) => {
  console.error(err);
  $('boot')?.classList.add('out');
});
