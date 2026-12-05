// Nahrání screenshotu: výběr / vložení / přetažení, pořadí, režim, tón a kontext.
import { html, on, setHTML, haptic, animate } from '../core/dom.js';
import { store } from '../core/store.js';
import { nav } from '../core/router.js';
import { TONES, canAnalyze, isPlus, freeLeft, getEntry, themGen, g } from '../core/model.js';
import { loadImage, filesFrom, MAX_IMAGES, takeHandoff, ImageError } from '../core/images.js';
import { icon } from '../ui/icons.js';
import { navBar, seg, bindSegs, desktopInput, pasteKey } from '../ui/parts.js';
import { openSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { cloudOn, signedIn } from '../core/cloud.js';
import { engineMode } from '../engine/index.js';

const MODES = [
  { value: 'replies', label: 'Odpovědi' },
  { value: 'analysis', label: 'Rozbor' },
  { value: 'opener', label: '1. zpráva' },
];
const CTA = { replies: 'Co odepsat', analysis: 'Rozebrat chat', opener: 'Napsat první zprávu' };
const contextPh = (mode) => ({
  replies: `Třeba: známe se z práce, chci ${g('ji', 'ho')} pozvat na rande`,
  analysis: 'Třeba: píšeme si týden, ještě jsme se neviděli',
  opener: 'Třeba: chci začít vtipně, ne trapně',
}[mode]);

function hint(s) {
  if (isPlus(s)) return 'Plus: analýzy bez limitu';
  const n = freeLeft(s);
  if (!n) return 'Dnešní analýza zdarma je pryč. Další o půlnoci.';
  if (s.bonusFull) return 'Máš celý rozbor zdarma od kámoše';
  return `Zbývá ${n} ${n === 1 ? 'analýza' : n < 5 ? 'analýzy' : 'analýz'} zdarma`;
}

function thumbs(images, loading) {
  if (!images.length && !loading) {
    return html`<label class="drop-card" data-pick>
      <input type="file" accept="image/*" multiple hidden data-file>
      <span class="drop-ico">${icon.image()}</span>
      <b class="display h-xs">Nahraj screenshot</b>
      <span class="small">Klidně až ${MAX_IMAGES}, když je chat dlouhý.${desktopInput() ? html`<br>Nebo ho sem vlož (${pasteKey()}) či přetáhni.` : ''}</span>
    </label>`;
  }
  return html`<div class="thumbs">
    ${images.map((im, i) => html`<div class="thumb${im.problems.length ? ' bad' : ''}" data-id="${im.id}">
      <button type="button" class="thumb-img" data-open="${im.id}" aria-label="Screenshot ${i + 1}"><img src="${im.thumb}" alt=""></button>
      <span class="thumb-n">${i + 1}</span>
      <button type="button" class="thumb-x" data-remove="${im.id}" aria-label="Odebrat">${icon.close()}</button>
      ${im.problems.length ? html`<span class="thumb-warn" title="${im.problems[0]}">!</span>` : ''}
    </div>`)}
    ${Array.from({ length: loading }, () => html`<div class="thumb loading"><span class="skel"></span></div>`)}
    ${images.length + loading < MAX_IMAGES ? html`<label class="thumb add" data-pick>
      <input type="file" accept="image/*" multiple hidden data-file>
      ${icon.plus()}<span class="small">Přidat</span>
    </label>` : ''}
  </div>
  ${images.some((im) => im.problems.length) ? html`<p class="small warn-note">${icon.bang()} ${images.find((im) => im.problems.length).problems[0]} Zkus jiný screenshot.</p>` : ''}`;
}

export const composer = {
  id: 'composer',
  render(p) {
    const s = store.get();
    const entry = p.thread ? getEntry(p.thread) : null;
    const mode = entry ? 'replies' : p.mode || 'replies';
    const tone = entry?.sent?.tone || entry?.selected?.tone || entry?.tone || s.settings.tone;
    const title = entry ? `${themGen(entry).charAt(0).toUpperCase()}${themGen(entry).slice(1)} odpověď` : mode === 'opener' ? 'První zpráva' : mode === 'analysis' ? 'Rozbor' : 'Nový chat';
    return html`<section class="screen comp" data-mode="${mode}">
      ${navBar({ left: 'back', title })}
      <div class="scroll has-dock">
        ${entry ? html`<div class="card thread-banner">
          <span class="label">Naposledy jsi ${g('poslal', 'poslala')}</span>
          <div class="chat-bubble out">${entry.sent?.text || entry.result?.replies?.[entry.tone]?.[0] || ''}</div>
          <p class="small">Nahraj screenshot s tím, co ${entry.result?.them === 'on' ? 'odepsal' : 'odepsala'}. Řeknu ti, jestli zájem roste.</p>
        </div>` : ''}
        <div class="drop-zone" data-thumbs>${thumbs([], 0)}</div>
        ${entry ? '' : html`<div class="wrap comp-mode">${seg('mode', MODES, mode, { caps: true, label: 'Režim' })}</div>
          <p class="small mode-note" data-mode-note>${mode === 'opener' ? 'Nahraj screenshot profilu. Napíšu první zprávu, co navazuje na detail z něj.' : mode === 'analysis' ? 'Řeknu ti, jestli o tebe stojí. Odpovědi dostaneš taky.' : 'Tři odpovědi v tónu, který si vybereš.'}</p>`}
        <span class="label section-label">Tón</span>
        <div class="wrap">${seg('tone', TONES.map((t) => ({ value: t.id, label: t.label })), tone, { label: 'Tón' })}</div>
        <span class="label section-label">Kontext <span class="opt">nepovinné</span></span>
        <div class="wrap field-wrap">
          <textarea class="field ctx" rows="2" maxlength="300" placeholder="${contextPh(mode)}" data-ctx></textarea>
          <span class="field-count" data-count>0/300</span>
        </div>
        <p class="small center privacy-note">${icon.lock('')} Screenshot se nikam neukládá. Po rozboru zmizí.</p>
      </div>
      <div class="dock">
        <button type="button" class="btn" data-act="go"><span class="btn-label" data-cta>${CTA[mode]}</span></button>
        <p class="hint" data-hint>${hint(s)}</p>
      </div>
      <div class="drag-over" aria-hidden="true"><span>${icon.image()}</span><b class="display h-xs">Pusť to sem</b></div>
    </section>`;
  },
  mount(node, p) {
    const entry = p.thread ? getEntry(p.thread) : null;
    const st = {
      images: [],
      loading: 0,
      mode: entry ? 'replies' : p.mode || 'replies',
      tone: entry?.sent?.tone || entry?.selected?.tone || entry?.tone || store.get().settings.tone,
    };
    const zone = node.querySelector('[data-thumbs]');
    const ctx = node.querySelector('[data-ctx]');
    const count = node.querySelector('[data-count]');
    const cta = node.querySelector('[data-cta]');
    const goBtn = node.querySelector('[data-act="go"]');

    const paint = () => {
      setHTML(zone, thumbs(st.images, st.loading));
      goBtn.classList.toggle('is-ready', st.images.length > 0);
    };

    const add = async (files) => {
      const room = MAX_IMAGES - st.images.length - st.loading;
      if (!files.length) return;
      if (room <= 0) { toast(`Maximálně ${MAX_IMAGES} screenshoty`, { kind: 'error' }); return; }
      const take = files.slice(0, room);
      if (files.length > room) toast(`Beru první ${room}, víc se nevejde`, { kind: 'plain' });
      st.loading += take.length;
      paint();
      for (const f of take) {
        try {
          const im = await loadImage(f);
          if (!node.isConnected) return;
          st.images.push(im);
          haptic(8);
        } catch (err) {
          toast(err instanceof ImageError ? err.message : 'Obrázek se nepovedlo načíst', { kind: 'error' });
        } finally {
          st.loading -= 1;
          paint();
        }
      }
    };

    // soubor z domovské obrazovky (vložení / přetažení)
    const handed = takeHandoff();
    if (handed.length) add(handed);
    else paint();

    const onChange = (e) => {
      if (!e.target.matches('[data-file]')) return;
      add([...e.target.files]);
      e.target.value = '';
    };
    zone.addEventListener('change', onChange);

    const offSeg = bindSegs(node, (name, value) => {
      if (name === 'tone') st.tone = value;
      if (name === 'mode') {
        st.mode = value;
        node.dataset.mode = value;
        cta.textContent = CTA[value];
        ctx.placeholder = contextPh(value);
        const note = node.querySelector('[data-mode-note]');
        if (note) note.textContent = value === 'opener' ? 'Nahraj screenshot profilu. Napíšu první zprávu, co navazuje na detail z něj.' : value === 'analysis' ? 'Řeknu ti, jestli o tebe stojí. Odpovědi dostaneš taky.' : 'Tři odpovědi v tónu, který si vybereš.';
      }
    });

    const onInput = () => { count.textContent = `${ctx.value.length}/300`; };
    ctx.addEventListener('input', onInput);

    const preview = async (id) => {
      const i = st.images.findIndex((x) => x.id === id);
      const im = st.images[i];
      if (!im) return;
      const v = await openSheet({
        label: 'Screenshot',
        content: html`<div class="sheet-head"><span class="sheet-title">Screenshot ${i + 1} z ${st.images.length}</span><button type="button" class="nav-btn icon-only" data-close aria-label="Zavřít">${icon.close()}</button></div>
          <div class="sheet-body"><img class="preview-img" src="${im.thumb}" alt="Náhled screenshotu"></div>
          ${im.problems.length ? html`<p class="small warn-note">${icon.bang()} ${im.problems.join(' ')}</p>` : ''}
          <div class="actions">
            ${i > 0 ? html`<button type="button" class="btn glass" data-close="up">Posunout dopředu</button>` : ''}
            <button type="button" class="btn glass danger" data-close="remove">Odebrat</button>
          </div>`,
      });
      if (v === 'up') { st.images.splice(i - 1, 0, st.images.splice(i, 1)[0]); paint(); }
      if (v === 'remove') { st.images.splice(i, 1); paint(); }
    };

    const offClick = on(node, 'click', '[data-remove], [data-open], [data-act]', (e, b) => {
      if (b.dataset.remove) {
        const t = b.closest('.thumb');
        animate(t, [{ transform: 'none', opacity: 1 }, { transform: 'scale(0.6)', opacity: 0 }], { duration: 200, easing: 'ease-in' }).then(() => {
          st.images = st.images.filter((x) => x.id !== b.dataset.remove);
          paint();
        });
        return;
      }
      if (b.dataset.open) { preview(b.dataset.open); return; }
      if (b.dataset.act === 'go') {
        if (st.loading) { toast('Ještě načítám obrázek', { kind: 'plain' }); return; }
        if (!st.images.length) {
          const card = zone.firstElementChild;
          card?.classList.remove('shake');
          void card?.offsetWidth;
          card?.classList.add('shake');
          haptic([8, 30, 8]);
          return;
        }
        if (cloudOn() && !signedIn() && engineMode() === 'live') { nav.push('login', { after: 'analyze' }); return; }
        if (!canAnalyze()) { nav.push('limit'); return; }
        nav.push('processing', {
          job: { images: st.images, mode: st.mode, tone: st.tone, context: ctx.value.trim(), thread: entry?.id || null },
        });
      }
    });

    // vložení ze schránky a přetažení
    const onPaste = (e) => {
      if (nav.top()?.node !== node) return;
      const files = filesFrom(e.clipboardData);
      if (files.length) { e.preventDefault(); add(files); }
    };
    document.addEventListener('paste', onPaste);
    let depth = 0;
    const dragEnter = (e) => { if (e.dataTransfer?.types?.includes('Files')) { depth += 1; node.classList.add('dragging'); } };
    const dragLeave = () => { depth = Math.max(0, depth - 1); if (!depth) node.classList.remove('dragging'); };
    const dragOver = (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); };
    const drop = (e) => {
      e.preventDefault();
      depth = 0;
      node.classList.remove('dragging');
      add(filesFrom(e.dataTransfer));
    };
    node.addEventListener('dragenter', dragEnter);
    node.addEventListener('dragleave', dragLeave);
    node.addEventListener('dragover', dragOver);
    node.addEventListener('drop', drop);

    return () => {
      offSeg(); offClick();
      zone.removeEventListener('change', onChange);
      ctx.removeEventListener('input', onInput);
      document.removeEventListener('paste', onPaste);
      node.removeEventListener('dragenter', dragEnter);
      node.removeEventListener('dragleave', dragLeave);
      node.removeEventListener('dragover', dragOver);
      node.removeEventListener('drop', drop);
    };
  },
  resume(node) {
    const h = node.querySelector('[data-hint]');
    if (h) h.textContent = hint(store.get());
  },
};

