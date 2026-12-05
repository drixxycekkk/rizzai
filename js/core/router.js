// Navigace jako v iOS: zásobník obrazovek, push zprava, modální zespodu, prolínání.
// Tlačítko Zpět v prohlížeči / na Androidu funguje přes jeden „hlídací“ záznam v history.
import { el, animate, reduced } from './dom.js';
import { activate as activateChromik } from '../ui/chromik.js';

const registry = new Map();
const stack = []; // { id, params, node, mod, cleanup, mode }
const changeFns = new Set();
let host = null;
let tabbar = null;
let locked = false;
let sheetCounter = () => 0;
let closeTopSheet = () => {};

const DUR = 500;
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';

export function register(...mods) {
  mods.forEach((m) => registry.set(m.id, m));
}

export function init({ screensEl, tabbarEl }) {
  host = screensEl;
  tabbar = tabbarEl;
  history.replaceState({ cp: 'root' }, '');
  window.addEventListener('popstate', () => {
    if (sheetCounter() > 0) closeTopSheet();
    else if (stack.length > 1) back();
    setTimeout(syncHistory, 0);
  });
  tabbar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    const id = b.dataset.tab;
    if (top()?.id === id) {
      top().node.querySelector('.scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    root(id);
  });
}

/** Napojení na sheety (aby Zpět zavřel nejdřív sheet). */
export function bindSheets({ count, closeTop }) {
  sheetCounter = count;
  closeTopSheet = closeTop;
}

export function syncHistory() {
  const canBack = stack.length > 1 || sheetCounter() > 0;
  if (canBack && history.state?.cp !== 'top') history.pushState({ cp: 'top' }, '');
}

export const top = () => stack[stack.length - 1];
export const depth = () => stack.length;
export const has = (id) => stack.some((e) => e.id === id);
export function onChange(fn) { changeFns.add(fn); return () => changeFns.delete(fn); }

function build(id, params) {
  const mod = registry.get(id);
  if (!mod) throw new Error(`Neznámá obrazovka: ${id}`);
  const node = el(mod.render(params || {}));
  node.dataset.screen = id;
  node.prepend(el('<div class="grain" aria-hidden="true"></div>'));
  return { id, params: params || {}, node, mod, cleanup: null, mode: 'push' };
}

/** Obsah se musí dát doscrollovat nad spodní lištu, ať má jedno nebo dvě tlačítka. */
function watchDock(node) {
  const dock = node.querySelector(':scope > .dock');
  if (!dock || !('ResizeObserver' in window)) return () => {};
  const set = () => node.style.setProperty('--dock-pad', `${Math.ceil(dock.offsetHeight) + 8}px`);
  const ro = new ResizeObserver(set);
  ro.observe(dock);
  set();
  return () => ro.disconnect();
}

function mount(entry) {
  let c1 = null;
  try { c1 = entry.mod.mount?.(entry.node, entry.params) || null; } catch (err) { console.error(err); }
  const c2 = activateChromik(entry.node);
  const c3 = watchDock(entry.node);
  entry.cleanup = () => {
    try { c1?.(); } catch (err) { console.error(err); }
    c2();
    c3();
  };
}

function unmount(entry) {
  entry.cleanup?.();
  entry.node.remove();
}

function cover(entry, on) {
  entry.node.classList.toggle('is-under', on);
  entry.node.inert = on;
  if (on) entry.node.setAttribute('aria-hidden', 'true');
  else entry.node.removeAttribute('aria-hidden');
  if (!on) entry.mod.resume?.(entry.node, entry.params);
}

function updateChrome() {
  const t = top();
  const tab = t?.mod.tab;
  tabbar.hidden = false;
  tabbar.classList.toggle('away', !tab);
  tabbar.inert = !tab;
  if (tab) {
    const idx = ['home', 'history', 'account'].indexOf(tab);
    tabbar.querySelector('.tabbar-thumb').style.transform = `translateX(${idx * 100}%)`;
    tabbar.querySelectorAll('[data-tab]').forEach((b) => {
      if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
  }
  document.body.dataset.screen = t?.id || '';
  changeFns.forEach((fn) => fn(t));
}

async function run(fn) {
  if (locked) return false;
  locked = true;
  try { await fn(); } finally { locked = false; }
  updateChrome();
  syncHistory();
  return true;
}

const slide = (node, from, to, extra = {}) => animate(node, [{ transform: from, ...extra.from }, { transform: to, ...extra.to }], { duration: DUR, easing: EASE });

/** Nová obrazovka nahoru. opts.mode: 'push' | 'modal' | 'fade' */
export function push(id, params = {}, opts = {}) {
  return run(async () => {
    const entry = build(id, params);
    entry.mode = opts.mode || entry.mod.presentation || 'push';
    const prev = top();
    stack.push(entry);
    host.append(entry.node);
    mount(entry);
    if (!prev) return;
    if (!reduced()) {
      if (entry.mode === 'modal') {
        await Promise.all([
          slide(entry.node, 'translate3d(0,100%,0)', 'none'),
          animate(prev.node, [{ filter: 'brightness(1)' }, { filter: 'brightness(0.9)' }], { duration: DUR, easing: EASE }),
        ]);
      } else if (entry.mode === 'fade') {
        await Promise.all([
          animate(entry.node, [{ opacity: 0, transform: 'scale(1.03)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'ease-out' }),
          animate(prev.node, [{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: 'ease-out' }),
        ]);
      } else {
        await Promise.all([
          slide(entry.node, 'translate3d(100%,0,0)', 'none'),
          slide(prev.node, 'none', 'translate3d(-28%,0,0)', { from: { filter: 'brightness(1)' }, to: { filter: 'brightness(0.92)' } }),
        ]);
      }
    }
    prev.node.getAnimations().forEach((a) => a.cancel());
    entry.node.getAnimations().forEach((a) => a.cancel());
    cover(prev, true);
  });
}

/** Zpět o jednu obrazovku. */
export function back() {
  if (stack.length < 2) return Promise.resolve(false);
  return run(async () => {
    const leaving = stack.pop();
    const showing = top();
    cover(showing, false);
    if (!reduced()) {
      if (leaving.mode === 'modal') {
        await Promise.all([
          slide(leaving.node, 'none', 'translate3d(0,100%,0)'),
          animate(showing.node, [{ filter: 'brightness(0.9)' }, { filter: 'brightness(1)' }], { duration: DUR, easing: EASE }),
        ]);
      } else if (leaving.mode === 'fade') {
        await Promise.all([
          animate(leaving.node, [{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: 'ease-out' }),
          animate(showing.node, [{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' }),
        ]);
      } else {
        await Promise.all([
          slide(leaving.node, 'none', 'translate3d(100%,0,0)'),
          slide(showing.node, 'translate3d(-28%,0,0)', 'none', { from: { filter: 'brightness(0.92)' }, to: { filter: 'brightness(1)' } }),
        ]);
      }
    }
    showing.node.getAnimations().forEach((a) => a.cancel());
    unmount(leaving);
  });
}

/** Vymění horní obrazovku (třeba zpracování → výsledek). */
export function replace(id, params = {}, opts = {}) {
  return run(async () => {
    const old = stack.pop();
    const entry = build(id, params);
    entry.mode = opts.mode || old?.mode || 'push';
    stack.push(entry);
    host.append(entry.node);
    mount(entry);
    if (old && !reduced()) {
      await Promise.all([
        animate(entry.node, [{ opacity: 0, transform: 'scale(1.02)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }),
        animate(old.node, [{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'ease-out' }),
      ]);
    }
    entry.node.getAnimations().forEach((a) => a.cancel());
    if (old) unmount(old);
  });
}

/** Zpět až na obrazovku id (bez ní se nevrací nic). */
export function popTo(id) {
  const idx = stack.map((e) => e.id).lastIndexOf(id);
  if (idx < 0 || idx === stack.length - 1) return Promise.resolve(false);
  // mezilehlé obrazovky odstraníme bez animace, poslední odjede
  while (stack.length - 2 > idx) {
    const mid = stack.splice(stack.length - 2, 1)[0];
    unmount(mid);
  }
  return back();
}

/** Nový kořen (záložky, reset po onboardingu). */
export function root(id, params = {}) {
  return run(async () => {
    const entry = build(id, params);
    const old = [...stack];
    stack.length = 0;
    stack.push(entry);
    host.append(entry.node);
    mount(entry);
    const visible = old.filter((e) => !e.node.classList.contains('is-under'));
    if (visible.length && !reduced()) {
      await Promise.all([
        animate(entry.node, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' }),
        ...visible.map((e) => animate(e.node, [{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-out' })),
      ]);
    }
    entry.node.getAnimations().forEach((a) => a.cancel());
    old.forEach(unmount);
  });
}

/** Tiše odstraní zakryté obrazovky s daným id (třeba nahrání pod hotovým výsledkem). */
export function remove(id) {
  for (let i = stack.length - 2; i >= 0; i--) {
    if (stack[i].id === id) {
      const [e] = stack.splice(i, 1);
      unmount(e);
    }
  }
}

/** Najde obrazovku v zásobníku (kvůli obnovení po návratu). */
export const find = (id) => stack.slice().reverse().find((e) => e.id === id) || null;

export const nav = { push, back, replace, popTo, root, top, depth, has, remove, find };
