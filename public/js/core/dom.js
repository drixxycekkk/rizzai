// Malé DOM pomůcky + bezpečné šablony (všechno, co přijde od uživatele nebo z AI, se escapuje).

const RAW = Symbol('raw');

export const raw = (s) => ({ [RAW]: true, s: String(s ?? '') });

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

function fmt(v) {
  if (v == null || v === false || v === true) return '';
  if (Array.isArray(v)) return v.map(fmt).join('');
  if (typeof v === 'object' && v[RAW]) return v.s;
  return esc(v);
}

/** Tagovaná šablona: html`<b>${text}</b>` – hodnoty se escapují, raw()/html`` ne. */
export function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => {
    out += s;
    if (i < vals.length) out += fmt(vals[i]);
  });
  return raw(out);
}

/** Z šablony udělá element (první prvek). */
export function el(tpl) {
  const t = document.createElement('template');
  t.innerHTML = (typeof tpl === 'string' ? tpl : tpl.s).trim();
  return t.content.firstElementChild;
}

export function setHTML(node, tpl) {
  node.innerHTML = typeof tpl === 'string' ? tpl : tpl.s;
  return node;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Delegované události: on(root, 'click', '[data-act]', (e, target) => …) */
export function on(root, type, selector, handler, opts) {
  const fn = (e) => {
    const t = e.target.closest?.(selector);
    if (t && root.contains(t)) handler(e, t);
  };
  root.addEventListener(type, fn, opts);
  return () => root.removeEventListener(type, fn, opts);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Krátká vibrace (Android). iOS ji v prohlížeči nepodporuje, nevadí. */
export function haptic(ms = 8) {
  try { if (navigator.vibrate) navigator.vibrate(ms); } catch { /* nic */ }
}

/** Animace přes Web Animations API, vrací Promise. */
export function animate(node, frames, opts = {}) {
  if (!node || !node.animate) return Promise.resolve();
  const a = node.animate(frames, { fill: 'both', ...opts });
  if (document.hidden) a.finish();
  // pojistka: na pozadí prohlížeč animace pozastaví, navigace se ale nesmí zaseknout
  const ms = (Number(opts.duration) || 0) + (Number(opts.delay) || 0) + 200;
  return Promise.race([a.finished, new Promise((r) => setTimeout(r, ms))]).catch(() => {});
}

/** Přičítání čísla (třeba 0 → 74 %). */
export function countUp(node, to, { from = 0, duration = 1100, suffix = '' } = {}) {
  if (!node) return;
  if (reduced()) { node.textContent = `${to}${suffix}`; return; }
  const t0 = performance.now();
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  const tick = (now) => {
    const p = Math.min(1, (now - t0) / duration);
    node.textContent = `${Math.round(from + (to - from) * ease(p))}${suffix}`;
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Psací stroj do bubliny. Vrací funkci pro zrušení. */
export function typeText(node, text, { speed = 16, onDone } = {}) {
  if (!node) return () => {};
  if (reduced() || !text) { node.textContent = text || ''; onDone?.(); return () => {}; }
  let i = 0;
  let stop = false;
  node.textContent = '';
  const caret = document.createElement('span');
  caret.className = 'caret';
  const textNode = document.createTextNode('');
  node.append(textNode, caret);
  const step = () => {
    if (stop) return;
    i += text[i] === ' ' ? 2 : 1;
    textNode.data = text.slice(0, i);
    if (i < text.length) setTimeout(step, speed + Math.random() * 18);
    else { caret.remove(); onDone?.(); }
  };
  setTimeout(step, 120);
  return () => { stop = true; caret.remove(); textNode.data = text; };
}
