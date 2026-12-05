// Výsledek: co odepsat (tóny, výběr, úprava, kopírování), úprava odpovědi a „Zkopírováno“.
import { html, on, setHTML, typeText, haptic, animate, reduced } from '../core/dom.js';
import { store } from '../core/store.js';
import { nav } from '../core/router.js';
import { TONES, getEntry, updateEntry, isUnlocked, themUpper, themGen, platformLink, toneLabel } from '../core/model.js';
import { chromik, setMood } from '../ui/chromik.js';
import { icon } from '../ui/icons.js';
import { navBar, seg, bindSegs, setSeg, lockedRows, themAvatar, copyText, onLongPress, say } from '../ui/parts.js';
import { confirm, openSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { openPaywall } from './paywall.js';
import { moreReplies, rewrite } from '../engine/index.js';
import { friendly } from '../engine/errors.js';
import { REWRITES } from '../engine/text.js';
import { confetti } from '../ui/confetti.js';
import { demoChip } from '../ui/demo.js';

const ORDER = TONES.map((t) => t.id);

export function replyText(entry, tone, i) {
  return entry.edits?.[tone]?.[i] ?? entry.result.replies?.[tone]?.[i] ?? '';
}

/** Když prohlížeč nepustí do schránky: text ukážeme označený, ať jde zkopírovat ručně. */
function manualCopy(text) {
  openSheet({
    label: 'Zkopíruj ručně',
    content: html`<div class="sheet-head"><span class="sheet-title">Zkopíruj ručně</span><button type="button" class="nav-btn icon-only" data-close aria-label="Zavřít">${icon.close()}</button></div>
      <div class="sheet-body">
        <p class="small">Prohlížeč nepovolil schránku. Podrž text a dej Kopírovat.</p>
        <textarea class="field manual-copy" readonly rows="3">${text}</textarea>
      </div>`,
    mount(sheet) {
      const ta = sheet.querySelector('textarea');
      setTimeout(() => { ta.focus(); ta.select(); }, 350);
    },
  });
}

/** Zkopíruje odpověď a zapamatuje si ji jako odeslanou (kvůli vláknu). */
export async function copyReply(entry, tone, i) {
  const text = replyText(entry, tone, i);
  const ok = await copyText(text);
  if (!ok) { manualCopy(text); return false; }
  updateEntry(entry.id, (e) => {
    e.sent = { text, tone, at: new Date().toISOString(), answered: false };
    e.selected = { tone, index: i };
  });
  return true;
}

function interestChip(a) {
  if (!a || !a.interest) return '';
  return html`<span class="mini-ring" style="--v:${a.interest}" aria-label="Zájem ${a.interest} %"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.5" pathLength="100"/><circle class="fg" cx="18" cy="18" r="15.5" pathLength="100"/></svg><b class="num">${a.interest}</b></span>`;
}

function repliesHTML(entry, tone) {
  const unlocked = isUnlocked(entry);
  const list = entry.result.replies?.[tone] || [];
  const sel = entry.selected?.tone === tone ? entry.selected.index : 0;
  if (!list.length) return html`<div class="card reply-empty"><p class="small">V tomhle tónu nic nemám. Zkus jiný.</p></div>`;
  return html`<div class="reply-list" role="radiogroup" aria-label="Odpovědi v tónu ${toneLabel(tone)}">
    ${list.map((_, i) => {
      if (!unlocked && i > 0) return '';
      const t = replyText(entry, tone, i);
      const edited = entry.edits?.[tone]?.[i] != null;
      return html`<div class="reply rise${i === sel ? ' on' : ''}" style="--i:${i}" data-i="${i}">
        <button type="button" class="reply-pick" role="radio" aria-checked="${String(i === sel)}" data-pick="${i}">
          <span class="radio" aria-hidden="true"></span>
          <span class="reply-text">${t}${edited ? html`<span class="edited">upraveno</span>` : ''}</span>
        </button>
        <div class="reply-acts">
          <button type="button" class="ra" data-edit="${i}" aria-label="Upravit">${icon.pencil()}</button>
          <button type="button" class="ra" data-copy="${i}" aria-label="Zkopírovat">${icon.copy()}</button>
        </div>
      </div>`;
    })}
    ${unlocked ? '' : html`<div class="card locked-card rise" style="--i:1">
      ${lockedRows(2)}
      <button type="button" class="btn sm" data-act="unlock">${icon.lock('')}<span class="btn-label">Odemknout další 2</span></button>
    </div>`}
  </div>`;
}

export const results = {
  id: 'results',
  render(p) {
    const entry = getEntry(p.id);
    if (!entry) return html`<section class="screen">${navBar({ title: 'Výsledek' })}<div class="empty"><p class="lead">Tenhle výsledek už neexistuje.</p></div></section>`;
    const r = entry.result;
    const s = store.get();
    const tone = entry.selected?.tone || entry.tone;
    const opener = entry.mode === 'opener';
    return html`<section class="screen res">
      ${navBar({ left: 'back', title: opener ? 'První zpráva' : 'Co odepsat', right: opener ? '' : html`<button type="button" class="nav-btn strong" data-act="analysis">Rozbor</button>` })}
      <div class="scroll has-dock" data-scroll>
        <div class="res-head">
          ${themAvatar(themUpper(entry), 46)}
          <div class="grow">
            <span class="res-who-row"><b class="res-who">${opener ? 'Profil' : themUpper(entry)}</b>${demoChip(entry)}</span>
            <span class="res-meta"><span class="chip-platform">${r.platform}</span>${!opener && r.analysis?.responseTime && r.analysis.responseTime !== '?' ? html`<span class="small">odpovídá za ${r.analysis.responseTime.toLowerCase()}</span>` : ''}</span>
          </div>
          ${opener ? '' : interestChip(r.analysis)}
        </div>
        <div class="res-msg">
          ${opener
            ? html`<div class="card soft profile-card"><span class="label">Co je na profilu</span><p data-last>${r.lastMessage}</p></div>`
            : html`${(r.messages || []).slice(-3, -1).map((m) => html`<div class="chat-bubble ${m.from === 'me' ? 'out' : 'in'} ghost">${m.text}</div>`)}
                <div class="chat-bubble in" data-last>${r.lastMessage}</div>`}
        </div>
        <div class="card res-read">
          ${chromik(r.chromik?.mood || 'klid', { size: 44, cls: 'res-ball' })}
          <div class="grow">
            <b class="res-verdict">${r.analysis?.verdict || ''}</b>
            ${s.settings.chromik && r.chromik?.line ? html`<p class="small">${r.chromik.line}</p>` : ''}
          </div>
        </div>
        <div class="wrap res-tones">${seg('tone', TONES.map((t) => ({ value: t.id, label: t.label })), tone, { label: 'Tón' })}</div>
        <div class="wrap" data-replies>${repliesHTML(entry, tone)}</div>
        <div class="res-tools">
          <button type="button" class="link-btn" data-act="regen">${icon.refresh()}<span>Jiné odpovědi</span></button>
        </div>
        ${r.next && isUnlocked(entry) ? html`<div class="card soft next-card"><span class="label">Další krok</span><p>${r.next}</p></div>` : ''}
      </div>
      <div class="dock">
        <button type="button" class="btn" data-act="copy">${icon.copy()}<span class="btn-label">Zkopírovat</span></button>
        <p class="hint">Tip: podrž odpověď a rovnou se zkopíruje.</p>
      </div>
    </section>`;
  },
  mount(node, p) {
    let entry = getEntry(p.id);
    if (!entry) return null;
    let tone = entry.selected?.tone || entry.tone;
    const box = node.querySelector('[data-replies]');
    const segEl = node.querySelector('.res-tones .seg');
    const ball = node.querySelector('.res-ball');
    let busy = false;

    const repaint = (dir = 0) => {
      entry = getEntry(p.id);
      setHTML(box, repliesHTML(entry, tone));
      if (dir && !reduced()) animate(box, [{ transform: `translateX(${dir * 28}px)`, opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 360, easing: 'cubic-bezier(0.2,0.8,0.2,1)' });
    };

    const setTone = (t, dir = 0) => {
      if (t === tone) return;
      tone = t;
      setSeg(segEl, t);
      updateEntry(p.id, (e) => { e.selected = { tone: t, index: 0 }; });
      repaint(dir);
      haptic(6);
    };

    // psací stroj pro poslední zprávu u čerstvého výsledku
    let stopType = () => {};
    if (p.fresh) {
      const last = node.querySelector('[data-last]');
      if (last && !last.closest('.profile-card')) stopType = typeText(last, entry.result.lastMessage, { speed: 22 });
      if ((entry.result.analysis?.interest || 0) >= 80) setTimeout(() => setMood(ball, 'smich'), 900);
    }

    const offSeg = bindSegs(node, (name, value) => {
      if (name !== 'tone') return;
      const dir = ORDER.indexOf(value) > ORDER.indexOf(tone) ? 1 : -1;
      tone = value;
      updateEntry(p.id, (e) => { e.selected = { tone: value, index: 0 }; });
      repaint(dir);
    });

    const doCopy = async (i, go) => {
      if (!(await copyReply(getEntry(p.id), tone, i))) return;
      if (go) nav.push('copied', { id: p.id });
      else toast('Zkopírováno');
    };

    const offClick = on(node, 'click', '[data-pick], [data-edit], [data-copy], [data-act]', async (e, b) => {
      if (b.dataset.pick) {
        const i = Number(b.dataset.pick);
        updateEntry(p.id, (x) => { x.selected = { tone, index: i }; });
        box.querySelectorAll('.reply').forEach((r) => {
          const on2 = Number(r.dataset.i) === i;
          r.classList.toggle('on', on2);
          r.querySelector('.reply-pick').setAttribute('aria-checked', String(on2));
        });
        haptic(5);
        return;
      }
      if (b.dataset.edit) { nav.push('edit', { id: p.id, tone, index: Number(b.dataset.edit) }); return; }
      if (b.dataset.copy) { doCopy(Number(b.dataset.copy), false); return; }
      const act = b.dataset.act;
      if (act === 'copy') {
        const sel = getEntry(p.id).selected;
        doCopy(sel?.tone === tone ? sel.index : 0, true);
      } else if (act === 'unlock') {
        openPaywall({ reason: 'locked' });
      } else if (act === 'analysis') {
        const prev = nav.find('analysis');
        if (prev && prev.params.id === p.id) nav.popTo('analysis');
        else nav.push('analysis', { id: p.id });
      } else if (act === 'regen') {
        if (!isUnlocked(getEntry(p.id))) { openPaywall({ reason: 'locked' }); return; }
        if (busy) return;
        busy = true;
        b.classList.add('spinning');
        box.classList.add('dim');
        try {
          const fresh = await moreReplies(getEntry(p.id), tone);
          if (!fresh.length) throw new Error('prázdné');
          updateEntry(p.id, (x) => {
            x.seen = x.seen || {};
            x.seen[tone] = [...(x.seen[tone] || []), ...(x.result.replies[tone] || [])].slice(-12);
            x.result.replies[tone] = fresh;
            if (x.edits) delete x.edits[tone];
            x.selected = { tone, index: 0 };
          });
          repaint(1);
          haptic(8);
        } catch (err) {
          toast(friendly(err), { kind: 'error', ms: 2600 });
        } finally {
          busy = false;
          b.classList.remove('spinning');
          box.classList.remove('dim');
        }
      }
    });

    const offLong = onLongPress(box, '.reply-pick', (e, t) => doCopy(Number(t.dataset.pick), false));

    // swipe mezi tóny
    let sw = null;
    const down = (e) => { if (e.button === 0) sw = { x: e.clientX, y: e.clientY, t: performance.now() }; };
    const up = (e) => {
      if (!sw) return;
      const dx = e.clientX - sw.x;
      const dy = e.clientY - sw.y;
      const dt = performance.now() - sw.t;
      sw = null;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.6 || dt > 700) return;
      const i = ORDER.indexOf(tone) + (dx < 0 ? 1 : -1);
      if (i >= 0 && i < ORDER.length) setTone(ORDER[i], dx < 0 ? 1 : -1);
    };
    box.addEventListener('pointerdown', down);
    box.addEventListener('pointerup', up);

    return () => {
      stopType(); offSeg(); offClick(); offLong();
      box.removeEventListener('pointerdown', down);
      box.removeEventListener('pointerup', up);
    };
  },
  resume(node, p) {
    const entry = getEntry(p.id);
    if (!entry) return;
    const tone = entry.selected?.tone || entry.tone;
    setSeg(node.querySelector('.res-tones .seg'), tone, false);
    setHTML(node.querySelector('[data-replies]'), repliesHTML(entry, tone));
    const next = node.querySelector('.next-card');
    if (!next && entry.result.next && isUnlocked(entry)) {
      node.querySelector('.res-tools').insertAdjacentHTML('afterend', html`<div class="card soft next-card"><span class="label">Další krok</span><p>${entry.result.next}</p></div>`.s);
    }
  },
};

const EDIT_TIPS = [
  'Kratší odpovědi dostávají víc odpovědí. Fakt.',
  'Otázka na konci udrží konverzaci naživu.',
  'Piš tak, jak bys to řekl{a} nahlas.',
  'Jeden smajlík stačí. Tři už křičí.',
];

export const edit = {
  id: 'edit',
  presentation: 'modal',
  render(p) {
    const entry = getEntry(p.id);
    const text = entry ? replyText(entry, p.tone, p.index) : '';
    const s = store.get();
    const tip = EDIT_TIPS[Math.floor(Math.random() * EDIT_TIPS.length)].replace('{a}', s.settings.gender === 'f' ? 'a' : '');
    return html`<section class="screen edit">
      ${navBar({ left: html`<button type="button" class="nav-btn" data-act="cancel">Zrušit</button>`, title: 'Úprava', right: html`<button type="button" class="nav-btn strong" data-act="save">Uložit</button>` })}
      <div class="scroll has-dock">
        ${entry && entry.mode !== 'opener' ? html`<div class="ed-ctx"><span class="label">${themUpper(entry)} ${entry.result.them === 'on' ? 'napsal' : 'napsala'}</span><div class="chat-bubble in">${entry.result.lastMessage}</div></div>` : ''}
        <div class="wrap field-wrap">
          <textarea class="field ed-text" maxlength="500" rows="4" data-text aria-label="Text odpovědi">${text}</textarea>
          <span class="field-count" data-count>${text.length}/500</span>
        </div>
        <span class="label section-label">Rychlé úpravy</span>
        <div class="wrap chips" data-chips>
          ${REWRITES.map((r) => html`<button type="button" class="chip" data-rw="${r.id}">${r.label}</button>`)}
          <button type="button" class="chip" data-act="undo" hidden>${icon.refresh()}Zpět</button>
        </div>
        ${s.settings.chromik ? html`<div class="wrap ed-tip">${say('klid', tip, { size: 40 })}</div>` : ''}
      </div>
      <div class="dock">
        <button type="button" class="btn" data-act="savecopy">${icon.copy()}<span class="btn-label">Uložit a zkopírovat</span></button>
      </div>
    </section>`;
  },
  mount(node, p) {
    const entry = getEntry(p.id);
    if (!entry) return null;
    const ta = node.querySelector('[data-text]');
    const count = node.querySelector('[data-count]');
    const undoBtn = node.querySelector('[data-act="undo"]');
    const original = ta.value;
    const undo = [];
    let seed = Math.floor(Math.random() * 10);
    const sync = () => { count.textContent = `${ta.value.length}/500`; undoBtn.hidden = !undo.length; };
    const autosize = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(260, ta.scrollHeight + 2)}px`; };
    ta.addEventListener('input', () => { sync(); autosize(); });
    requestAnimationFrame(autosize);
    setTimeout(() => { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); }, 520);

    const save = () => {
      const v = ta.value.trim();
      if (!v) { toast('Odpověď je prázdná', { kind: 'error' }); return false; }
      updateEntry(p.id, (e) => {
        e.edits = e.edits || {};
        e.edits[p.tone] = e.edits[p.tone] || {};
        if (v === (e.result.replies[p.tone]?.[p.index] || '')) delete e.edits[p.tone][p.index];
        else e.edits[p.tone][p.index] = v;
        e.selected = { tone: p.tone, index: p.index };
      });
      return true;
    };

    return on(node, 'click', '[data-rw], [data-act]', async (e, b) => {
      if (b.dataset.rw) {
        if (b.getAttribute('aria-busy') === 'true') return;
        b.setAttribute('aria-busy', 'true');
        try {
          const out = await rewrite({ text: ta.value, action: b.dataset.rw, entry: getEntry(p.id), tone: p.tone, seed: seed++ });
          if (out && out !== ta.value) {
            undo.push(ta.value);
            ta.value = out;
            sync(); autosize();
            animate(ta, [{ backgroundColor: 'rgba(79,195,247,0.22)' }, { backgroundColor: 'transparent' }], { duration: 700, fill: 'none' });
            haptic(8);
          } else toast('Tohle už je ono', { kind: 'plain' });
        } catch (err) {
          if (err?.code !== 'aborted') toast(friendly(err), { kind: 'error' });
        } finally {
          b.removeAttribute('aria-busy');
        }
        return;
      }
      const act = b.dataset.act;
      if (act === 'undo' && undo.length) { ta.value = undo.pop(); sync(); autosize(); return; }
      if (act === 'cancel') {
        if (ta.value.trim() !== original.trim()) {
          const ok = await confirm({ title: 'Zahodit úpravy?', text: 'Změny v odpovědi se neuloží.', ok: 'Zahodit', cancel: 'Upravovat dál', danger: true });
          if (!ok) return;
        }
        nav.back();
      }
      if (act === 'save' && save()) { nav.back(); toast('Uloženo'); }
      if (act === 'savecopy' && save()) {
        if (await copyReply(getEntry(p.id), p.tone, p.index)) nav.replace('copied', { id: p.id }, { mode: 'push' });
      }
    });
  },
};

export const copied = {
  id: 'copied',
  render(p) {
    const entry = getEntry(p.id);
    const link = platformLink(entry?.result?.platform);
    const opener = entry?.mode === 'opener';
    return html`<section class="screen copied">
      ${navBar({ left: 'back', title: '' })}
      <div class="scroll has-dock">
        <div class="cp-hero">
          <span class="cp-check" aria-hidden="true"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg></span>
          ${chromik('smich', { size: 64, cls: 'cp-ball' })}
        </div>
        <h1 class="display h-lg center">Zkopírováno.</h1>
        <p class="lead center cp-lead">Teď to vlož do chatu a pošli. Pak se nestresuj, já počkám.</p>
        <div class="cp-preview"><div class="chat-bubble out">${entry?.sent?.text || ''}</div><span class="chat-meta">Připraveno k odeslání</span></div>
        <div class="card soft cp-next">
          <span class="row-icon ice">${icon.clock()}</span>
          <p>${opener ? 'Až odepíše, nahraj odpověď a pomůžu ti pokračovat.' : `Až odepíše, nahraj ${themGen(entry)} odpověď a řeknu ti, jestli zájem roste.`}</p>
        </div>
      </div>
      <div class="dock">
        ${link ? html`<a class="btn" href="${link.url}" target="_blank" rel="noopener noreferrer" data-act="open">${icon.arrowUR()}<span class="btn-label">Otevřít ${link.label}</span></a>` : ''}
        <button type="button" class="btn ${link ? 'glass' : ''}" data-act="followup"><span class="btn-label">Nahrát ${themGen(entry)} odpověď</span></button>
        <button type="button" class="text-btn" data-act="home">Hotovo</button>
      </div>
    </section>`;
  },
  mount(node, p) {
    setTimeout(() => confetti(node, { count: 40, duration: 1600 }), 250);
    return on(node, 'click', '[data-act]', (e, b) => {
      const act = b.dataset.act;
      if (act === 'followup') nav.push('composer', { mode: 'replies', thread: p.id });
      if (act === 'home') { if (nav.has('home')) nav.popTo('home'); else nav.root('home'); }
    });
  },
};

