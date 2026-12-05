// Chromík: chromová koule s výrazem. Mrká, sleduje prst/kurzor, mluví, mění náladu.
import { raw, animate, reduced } from '../core/dom.js';

export const MOODS = ['klid', 'sibal', 'sok', 'premysli', 'smich'];
export const MOOD_LABEL = { klid: 'v klidu', sibal: 'jako šibal', sok: 'v šoku', premysli: 'přemýšlí', smich: 'se směje' };

const INK = '#0B0C0E';
const FACES = {
  klid: `<g class="eye"><rect x="42" y="44" width="10" height="22" rx="5"/></g><g class="eye"><rect x="68" y="44" width="10" height="22" rx="5"/></g><path class="mouth" d="M50 80 q10 7 20 0" fill="none" stroke="${INK}" stroke-width="4"/>`,
  sibal: `<g class="eye"><rect x="42" y="46" width="10" height="22" rx="5"/></g><path d="M64 60 q9 -10 18 0" fill="none" stroke="${INK}" stroke-width="5"/><path class="mouth" d="M48 80 q12 8 24 -2" fill="none" stroke="${INK}" stroke-width="4"/>`,
  sok: `<g class="eye"><circle cx="46" cy="54" r="8"/></g><g class="eye"><circle cx="74" cy="54" r="8"/></g><ellipse class="mouth" cx="60" cy="82" rx="6" ry="8"/>`,
  premysli: `<g class="eye"><rect x="50" y="40" width="10" height="18" rx="5"/></g><g class="eye"><rect x="74" y="38" width="10" height="18" rx="5"/></g><path class="mouth" d="M54 82 h14" fill="none" stroke="${INK}" stroke-width="4"/>`,
  smich: `<path d="M38 58 q8 -11 16 0" fill="none" stroke="${INK}" stroke-width="5"/><path d="M66 58 q8 -11 16 0" fill="none" stroke="${INK}" stroke-width="5"/><path class="mouth" d="M46 72 h28 q-2 15 -14 15 q-12 0 -14 -15z"/>`,
};

export const faceSVG = (mood) => FACES[mood] || FACES.klid;

const BODY = `<circle cx="60" cy="60" r="58" fill="url(#cp-chrome)"/>
<g clip-path="url(#cp-clip)">
  <g class="cb-bandg"><ellipse cx="60" cy="76" rx="74" ry="8" fill="url(#cp-band)" transform="rotate(-14 60 76)"/></g>
  <g class="cb-specg"><ellipse cx="37" cy="30" rx="21" ry="12" fill="url(#cp-spec)" transform="rotate(-30 37 30)"/></g>
</g>
<circle cx="60" cy="60" r="57.3" fill="none" stroke="url(#cp-rim)" stroke-width="1.4"/>`;

/** Markup Chromíka. size v px. */
export function chromik(mood = 'klid', { size = 68, cls = '', float = false, look = true, tap = false, label } = {}) {
  const m = MOODS.includes(mood) ? mood : 'klid';
  const classes = ['chromik', cls, float && 'float', look && 'look', tap && 'tap'].filter(Boolean).join(' ');
  const aria = label || `Chromík ${MOOD_LABEL[m]}`;
  return raw(`<span class="${classes}" data-mood="${m}" style="--size:${size}px" role="img" aria-label="${aria}"><svg viewBox="0 0 120 120">${BODY}<g class="cb-face" fill="${INK}" stroke-linecap="round">${FACES[m]}</g></svg>${float ? '<i class="cb-ground"></i>' : ''}</span>`);
}

/** Malá ikonka (historie, hlavička) – bez efektů. */
export function chromikMini(mood = 'klid', size = 36) {
  const m = MOODS.includes(mood) ? mood : 'klid';
  return raw(`<span class="chromik mini" style="--size:${size}px" aria-hidden="true"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="58" fill="url(#cp-chrome)"/><g fill="${INK}" stroke-linecap="round">${FACES[m]}</g></svg></span>`);
}

/** Změna nálady se „žbluňknutím“. */
export function setMood(node, mood) {
  if (!node || node.dataset.mood === mood || !FACES[mood]) return;
  const face = node.querySelector('.cb-face');
  const svg = node.querySelector('svg');
  node.dataset.mood = mood;
  node.setAttribute('aria-label', `Chromík ${MOOD_LABEL[mood]}`);
  if (reduced()) { face.innerHTML = FACES[mood]; return; }
  animate(svg, [
    { transform: 'scale(1, 1)' },
    { transform: 'scale(1.08, 0.9)', offset: 0.35 },
    { transform: 'scale(0.96, 1.05)', offset: 0.7 },
    { transform: 'scale(1, 1)' },
  ], { duration: 420, easing: 'ease-out', fill: 'none' });
  setTimeout(() => { face.innerHTML = FACES[mood]; }, 140);
}

export function squish(node) {
  const svg = node?.querySelector('svg');
  if (!svg) return;
  animate(svg, [
    { transform: 'scale(1)' },
    { transform: 'scale(1.1, 0.86)', offset: 0.3 },
    { transform: 'scale(0.94, 1.06)', offset: 0.65 },
    { transform: 'scale(1)' },
  ], { duration: 480, easing: 'ease-out', fill: 'none' });
}

export function talk(node, on) {
  node?.classList.toggle('talking', !!on);
}

// ---------- Živost: mrkání + sledování kurzoru ----------
const live = new Set();
let pointer = null;
let orient = null;
let rafId = 0;

function blinkLoop(node) {
  if (!live.has(node)) return;
  const wait = 2200 + Math.random() * 4200;
  node._blink = setTimeout(() => {
    if (!live.has(node)) return;
    const eyes = node.querySelectorAll('.eye');
    eyes.forEach((e) => animate(e, [{ transform: 'scaleY(1)' }, { transform: 'scaleY(0.1)' }, { transform: 'scaleY(1)' }], { duration: 170, easing: 'ease-in-out', fill: 'none' }));
    // občas dvojité mrknutí
    if (Math.random() < 0.18) setTimeout(() => eyes.forEach((e) => animate(e, [{ transform: 'scaleY(1)' }, { transform: 'scaleY(0.1)' }, { transform: 'scaleY(1)' }], { duration: 150, fill: 'none' })), 260);
    blinkLoop(node);
  }, wait);
}

function frame() {
  rafId = 0;
  live.forEach((node) => {
    if (!node.isConnected || !node.classList.contains('look')) return;
    const r = node.getBoundingClientRect();
    if (!r.width) return;
    let dx = 0;
    let dy = 0;
    if (pointer) {
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      dx = (pointer.x - cx) / Math.max(160, r.width * 2.2);
      dy = (pointer.y - cy) / Math.max(160, r.height * 2.2);
    } else if (orient) {
      dx = orient.x;
      dy = orient.y;
    }
    dx = Math.max(-1, Math.min(1, dx));
    dy = Math.max(-1, Math.min(1, dy));
    node.style.setProperty('--lx', dx.toFixed(3));
    node.style.setProperty('--ly', dy.toFixed(3));
  });
}

function schedule() {
  if (!rafId) rafId = requestAnimationFrame(frame);
}

let bound = false;
function bindGlobal() {
  if (bound) return;
  bound = true;
  window.addEventListener('pointermove', (e) => { pointer = { x: e.clientX, y: e.clientY }; schedule(); }, { passive: true });
  window.addEventListener('pointerdown', (e) => { pointer = { x: e.clientX, y: e.clientY }; schedule(); }, { passive: true });
  document.addEventListener('pointerleave', () => { pointer = null; schedule(); });
  window.addEventListener('deviceorientation', (e) => {
    if (e.gamma == null) return;
    orient = { x: Math.max(-1, Math.min(1, e.gamma / 28)), y: Math.max(-1, Math.min(1, (e.beta - 50) / 28)) };
    if (!pointer) schedule();
  }, { passive: true });
}

/** Oživí všechny Chromíky v kořeni (obrazovce). Vrací úklid. */
export function activate(root) {
  bindGlobal();
  const nodes = [...root.querySelectorAll('.chromik:not(.mini)')];
  nodes.forEach((n) => {
    live.add(n);
    if (!reduced()) blinkLoop(n);
  });
  schedule();
  return () => nodes.forEach((n) => { live.delete(n); clearTimeout(n._blink); });
}
