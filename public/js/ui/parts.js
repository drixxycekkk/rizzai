// Sdílené kousky obrazovek: horní lišta, segmenty, přepínače, metry, kopírování, sdílení.
import { html, on, haptic } from '../core/dom.js';
import { icon } from './icons.js';
import { chromik } from './chromik.js';

export function navBar({ left = 'back', title = '', right = '', backLabel = '' } = {}) {
  let l;
  if (left === 'back') l = html`<button type="button" class="nav-btn back" data-act="back" aria-label="Zpět">${icon.back()}${backLabel ? html`<span>${backLabel}</span>` : ''}</button>`;
  else if (left === 'close') l = html`<button type="button" class="nav-btn" data-act="back" aria-label="Zavřít">${icon.close()}</button>`;
  else l = left || html`<span></span>`;
  return html`<header class="nav">${l}<span class="nav-title">${title}</span>${right || html`<span></span>`}</header>`;
}

// ---------- Segmenty ----------
export function seg(name, options, value, { caps = false, slim = false, label = '', cls = '' } = {}) {
  return html`<div class="seg${caps ? ' caps' : ''}${slim ? ' slim' : ''} ${cls}" data-seg="${name}" role="group" aria-label="${label}">
    <span class="seg-thumb" aria-hidden="true"></span>
    ${options.map((o) => html`<button type="button" data-value="${o.value}" aria-pressed="${String(String(o.value) === String(value))}">${o.label}</button>`)}
  </div>`;
}

export function placeThumb(segEl, animated = true) {
  const b = segEl?.querySelector('[aria-pressed="true"]');
  const t = segEl?.querySelector('.seg-thumb');
  if (!b || !t || !b.offsetWidth) return;
  if (!animated) t.style.transition = 'none';
  t.style.width = `${b.offsetWidth}px`;
  t.style.transform = `translateX(${b.offsetLeft - 3}px)`;
  if (!animated) { void t.offsetWidth; t.style.transition = ''; }
}

export function setSeg(segEl, value, animated = true) {
  segEl.querySelectorAll('[data-value]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.value === String(value))));
  placeThumb(segEl, animated);
}

export function bindSegs(root, onChange) {
  const all = () => root.querySelectorAll('.seg').forEach((s) => placeThumb(s, false));
  all();
  requestAnimationFrame(all);
  document.fonts?.ready.then(all);
  const ro = new ResizeObserver(all);
  root.querySelectorAll('.seg').forEach((s) => ro.observe(s));
  const off = on(root, 'click', '.seg [data-value]', (e, b) => {
    const segEl = b.closest('.seg');
    if (b.getAttribute('aria-pressed') === 'true') return;
    setSeg(segEl, b.dataset.value);
    haptic(6);
    onChange?.(segEl.dataset.seg, b.dataset.value, segEl);
  });
  return () => { off(); ro.disconnect(); };
}

// ---------- Přepínače ----------
export const toggle = (name, value, label) => html`<button type="button" class="switch" role="switch" data-switch="${name}" aria-checked="${String(!!value)}" aria-label="${label}"></button>`;

export function bindSwitches(root, onChange) {
  const a = on(root, 'click', '[data-switch]', (e, b) => {
    const v = b.getAttribute('aria-checked') !== 'true';
    b.setAttribute('aria-checked', String(v));
    haptic(6);
    onChange?.(b.dataset.switch, v, b);
  });
  const b = on(root, 'click', '[data-row-switch]', (e, row) => {
    if (e.target.closest('.switch')) return;
    row.querySelector('.switch')?.click();
  });
  return () => { a(); b(); };
}

// ---------- Drobnosti ----------
export const meter = (value, cls = '') => html`<span class="meter ${cls}" role="img" aria-label="${value} %"><i style="--v:${value}%"></i></span>`;

export const lockedRows = (n = 2) => html`${Array.from({ length: n }, (_, i) => html`<div class="locked-row">
    ${icon.lock()}
    <span class="skel" style="width:${[78, 64, 70][i % 3]}%"></span>
    <span class="skel short" style="width:${[46, 38, 52][i % 3]}%"></span>
  </div>`)}`;

export const say = (mood, text, { size = 52, cls = '', bubbleCls = '' } = {}) => html`<div class="say ${cls}">
  ${chromik(mood, { size })}
  <div class="bubble ${bubbleCls}" data-say>${text}</div>
</div>`;

export const themAvatar = (label = 'ONA', size = 44) => html`<span class="them-ava" style="--s:${size}px" aria-hidden="true"><span>${label}</span></span>`;

// ---------- Schránka a sdílení ----------
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0;left:-9999px';
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

/** Sdílení přes systémový panel, jinak zkopírování odkazu. Vrací 'shared' | 'copied' | 'cancel'. */
export async function shareOrCopy({ title, text, url, files }) {
  const data = { title, text, url };
  if (files?.length && navigator.canShare?.({ files })) data.files = files;
  if (navigator.share && (!data.files || navigator.canShare?.(data))) {
    try {
      await navigator.share(data);
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancel';
    }
  }
  const ok = await copyText(url || text || '');
  return ok ? 'copied' : 'cancel';
}

/** Long-press (podržení prstu). Vrací úklid. */
export function onLongPress(root, selector, handler, ms = 480) {
  let timer = 0;
  let start = null;
  let fired = false;
  const down = (e) => {
    const t = e.target.closest(selector);
    if (!t || !root.contains(t)) return;
    fired = false;
    start = { x: e.clientX, y: e.clientY };
    clearTimeout(timer);
    timer = setTimeout(() => { fired = true; haptic(14); handler(e, t); }, ms);
  };
  const move = (e) => {
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) { clearTimeout(timer); start = null; }
  };
  const up = () => { clearTimeout(timer); start = null; };
  const click = (e) => { if (fired) { e.stopPropagation(); e.preventDefault(); fired = false; } };
  root.addEventListener('pointerdown', down);
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', up);
  root.addEventListener('pointercancel', up);
  root.addEventListener('click', click, true);
  root.addEventListener('contextmenu', (e) => { if (e.target.closest(selector)) e.preventDefault(); });
  return () => {
    clearTimeout(timer);
    root.removeEventListener('pointerdown', down);
    root.removeEventListener('pointermove', move);
    root.removeEventListener('pointerup', up);
    root.removeEventListener('pointercancel', up);
    root.removeEventListener('click', click, true);
  };
}

/** Pozdrav podle denní doby. */
export function daypart(d = new Date()) {
  const h = d.getHours();
  if (h >= 5 && h < 10) return 'morning';
  if (h >= 10 && h < 18) return 'day';
  if (h >= 18 && h < 23) return 'evening';
  return 'night';
}

/** Na počítači s myší dává smysl nápověda „vlož / přetáhni“. Na mobilu ne. */
export const desktopInput = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
export const pasteKey = () => (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘V' : 'Ctrl+V');
