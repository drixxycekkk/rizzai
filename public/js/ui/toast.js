// Upozornění ve stylu Dynamic Island: černá pilulka, která sjede shora. Volitelně s akcí (Vrátit).
import { el, html, animate, reduced, haptic } from '../core/dom.js';
import { icon } from './icons.js';

let layer = null;
let current = null;

export function initToasts(layerEl) { layer = layerEl; }

export async function toast(text, { kind = 'ok', ms, action } = {}) {
  if (!layer) return;
  if (current) { current.remove(); current = null; }
  const ico = kind === 'ok' ? icon.checkBold() : kind === 'error' ? html`<b class="ico-bang">!</b>` : kind === 'info' ? icon.sparkle() : '';
  const node = el(html`<div class="toast ${kind === 'plain' ? 'plain' : ''} ${kind === 'error' ? 'error' : ''} ${action ? 'has-action' : ''}" role="status">
    ${ico ? html`<span class="ico">${ico}</span>` : ''}<span class="toast-text">${text}</span>
    ${action ? html`<button type="button" class="toast-act">${action.label}</button>` : ''}
  </div>`);
  layer.append(node);
  current = node;
  haptic(kind === 'error' ? [10, 40, 10] : 10);
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    if (!reduced()) await animate(node, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(-14px) scale(0.6, 0.8)', opacity: 0 }], { duration: 280, easing: 'ease-in' });
    node.remove();
    if (current === node) current = null;
  };
  if (action) {
    node.querySelector('.toast-act').addEventListener('click', () => { action.onClick?.(); close(); });
  }
  if (!reduced()) {
    await animate(node, [
      { transform: 'translateY(-18px) scale(0.55, 0.7)', opacity: 0 },
      { transform: 'translateY(2px) scale(1.03, 1)', opacity: 1, offset: 0.6 },
      { transform: 'none', opacity: 1 },
    ], { duration: 480, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
  }
  await new Promise((r) => setTimeout(r, ms ?? (action ? 6000 : 1700)));
  if (current !== node) return;
  close();
}
