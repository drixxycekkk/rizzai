// Vysouvací panely zespodu (sheet), akční listy a potvrzovací dialogy. Táhnutím dolů se zavřou.
import { el, html, animate, reduced, haptic } from '../core/dom.js';
import { bindSheets, syncHistory } from '../core/router.js';
import { icon } from './icons.js';
import { activate as activateChromik } from './chromik.js';

const open = []; // { wrap, sheet, resolve, cleanup, dismissible }
let layer = null;

export function initSheets(layerEl) {
  layer = layerEl;
  bindSheets({ count: () => open.length, closeTop: () => closeSheet(undefined) });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open.length) { e.preventDefault(); closeSheet(undefined); }
  });
}

export const sheetCount = () => open.length;

/**
 * Otevře sheet. content: raw šablona. mount(sheetEl, close) → úklid.
 * Vrací Promise s hodnotou, se kterou se zavřel.
 */
export function openSheet({ content, mount, full = false, dismissible = true, cls = '', label = 'Panel' }) {
  return new Promise((resolve) => {
    const wrap = el(html`<div class="sheet-wrap ${cls}" role="dialog" aria-modal="true" aria-label="${label}">
      <div class="scrim"></div>
      <div class="sheet${full ? ' full' : ''}">
        <div class="grabber" aria-hidden="true"></div>
        ${content}
      </div>
    </div>`);
    const sheet = wrap.querySelector('.sheet');
    const scrim = wrap.querySelector('.scrim');
    layer.append(wrap);
    const rec = { wrap, sheet, scrim, resolve, cleanup: null, dismissible };
    open.push(rec);

    const close = (value) => closeSheet(value, rec);
    const c1 = mount?.(sheet, close);
    const c2 = activateChromik(sheet);
    rec.cleanup = () => { try { c1?.(); } catch (e) { console.error(e); } c2(); };

    if (dismissible) scrim.addEventListener('click', () => close(undefined));
    sheet.addEventListener('click', (e) => {
      const b = e.target.closest('[data-close]');
      if (b) close(b.dataset.close === '' ? undefined : b.dataset.close);
    });
    if (dismissible) dragToDismiss(rec, close);

    // ostatní obsah pod sheetem je neaktivní
    document.getElementById('screens').inert = true;
    document.getElementById('tabbar').inert = true;

    if (reduced()) { scrim.style.opacity = 1; }
    else {
      animate(scrim, [{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
      animate(sheet, [{ transform: 'translate3d(0,100%,0)' }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' })
        .then(() => sheet.getAnimations().forEach((a) => a.cancel()));
      scrim.style.opacity = 1;
    }
    syncHistory();
    setTimeout(() => sheet.querySelector('[autofocus]')?.focus({ preventScroll: true }), 380);
  });
}

export async function closeSheet(value, rec = open[open.length - 1]) {
  if (!rec || rec.closing) return;
  rec.closing = true;
  const idx = open.indexOf(rec);
  if (idx >= 0) open.splice(idx, 1);
  if (!open.length) {
    document.getElementById('screens').inert = false;
    document.getElementById('tabbar').inert = false;
  }
  rec.cleanup?.();
  if (!reduced()) {
    const cur = getComputedStyle(rec.sheet).transform;
    await Promise.all([
      animate(rec.scrim, [{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-out' }),
      animate(rec.sheet, [{ transform: cur === 'none' ? 'none' : cur }, { transform: 'translate3d(0,100%,0)' }], { duration: 340, easing: 'cubic-bezier(0.4, 0, 1, 1)' }),
    ]);
  }
  rec.wrap.remove();
  rec.resolve(value);
}

function dragToDismiss(rec, close) {
  const { sheet, scrim } = rec;
  let y0 = 0;
  let dy = 0;
  let t0 = 0;
  let dragging = false;
  const body = () => sheet.querySelector('.sheet-body');
  sheet.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('input, textarea, button, a, [role="switch"]')) return;
    const b = body();
    if (b && b.contains(e.target) && b.scrollTop > 0) return;
    dragging = true;
    y0 = e.clientY;
    dy = 0;
    t0 = performance.now();
    sheet.setPointerCapture(e.pointerId);
  });
  sheet.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const scale = sheet.getBoundingClientRect().height / sheet.offsetHeight || 1;
    dy = Math.max(0, (e.clientY - y0) / scale);
    sheet.style.transform = `translate3d(0, ${dy}px, 0)`;
    scrim.style.opacity = String(Math.max(0, 1 - dy / 400));
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    const v = dy / Math.max(1, performance.now() - t0);
    if (dy > 140 || (v > 0.6 && dy > 40)) { close(undefined); return; }
    sheet.style.transition = 'transform 0.35s cubic-bezier(0.32, 0.72, 0, 1)';
    scrim.style.transition = 'opacity 0.35s';
    sheet.style.transform = '';
    scrim.style.opacity = '1';
    setTimeout(() => { sheet.style.transition = ''; scrim.style.transition = ''; }, 360);
  };
  sheet.addEventListener('pointerup', end);
  sheet.addEventListener('pointercancel', end);
}

/** Akční list s možnostmi. Vrací hodnotu vybrané možnosti (nebo undefined). */
export function choose({ title, options, current }) {
  return openSheet({
    label: title,
    content: html`<div class="sheet-head"><span class="sheet-title">${title}</span><button type="button" class="nav-btn" data-close aria-label="Zavřít">${icon.close()}</button></div>
      <div class="actions">
        <div class="card list">
          ${options.map((o) => html`<button type="button" class="row${o.danger ? ' danger' : ''}" data-close="${o.value}">
            <span class="grow">${o.label}${o.sub ? html`<span class="sub">${o.sub}</span>` : ''}</span>
            ${String(o.value) === String(current) ? html`<span class="check">${icon.check()}</span>` : ''}
          </button>`)}
        </div>
      </div>`,
    mount: (sheet) => { haptic(6); return null; },
  });
}

/** Potvrzení. Vrací true/false. */
export async function confirm({ title, text, ok = 'Potvrdit', cancel = 'Zrušit', danger = false }) {
  const v = await openSheet({
    label: title,
    content: html`<div class="dialog-text">
        <h3 class="display h-xs">${title}</h3>
        ${text ? html`<p class="lead">${text}</p>` : ''}
      </div>
      <div class="actions">
        <button type="button" class="btn${danger ? ' danger-solid' : ''}" data-close="ok">${ok}</button>
        <button type="button" class="btn glass" data-close="">${cancel}</button>
      </div>`,
  });
  return v === 'ok';
}
