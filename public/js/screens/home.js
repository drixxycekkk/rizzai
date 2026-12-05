// Záložka Domů: pozdrav, Chromík, tři vstupy, čekající chat a nedávné výsledky.
import { html, raw, on, setHTML, haptic } from '../core/dom.js';
import { store } from '../core/store.js';
import { nav } from '../core/router.js';
import { isPlus, freeLeft, entryTitle, entrySub, entryMood, when, themGen } from '../core/model.js';
import { chromik, chromikMini, squish, setMood, talk } from '../ui/chromik.js';
import { icon } from '../ui/icons.js';
import { daypart, desktopInput, pasteKey } from '../ui/parts.js';
import { QUIPS } from '../engine/content.js';
import { openPaywall } from './paywall.js';
import { toast } from '../ui/toast.js';

const GREETING = { morning: 'Dobré<br>ráno.', day: 'Ahoj,<br>co řešíš?', evening: 'Dobrý<br>večer.', night: 'Noční<br>směna?' };
const DAYS = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];

export function openEntry(entry) {
  if (!entry) return;
  if (entry.mode === 'analysis') nav.push('analysis', { id: entry.id });
  else nav.push('results', { id: entry.id });
}

/** Chat, kde jsem odpověď zkopíroval a čekám, co druhá strana odepíše (do 3 dnů). */
function waitingEntry(s) {
  if (!s.settings.remind) return null;
  const limit = Date.now() - 3 * 86400000;
  return s.history.find((e) => e.sent && !e.sent.answered && new Date(e.sent.at).getTime() > limit) || null;
}

function creditPill(s) {
  if (isPlus(s)) return html`<span class="pill plus">${icon.bolt()}Plus</span>`;
  const n = freeLeft(s);
  return html`<span class="pill${n ? '' : ' zero'}"><b class="num">${n}</b>${n === 1 ? 'analýza' : n > 1 && n < 5 ? 'analýzy' : 'analýz'}</span>`;
}

function recentRows(s) {
  const list = s.history.slice(0, 4);
  if (!list.length) {
    return html`<div class="recent-empty">
      <span class="small">Tady se objeví tvoje výsledky. Screenshoty neukládám, jen text.</span>
    </div>`;
  }
  return html`<div class="card list">${list.map((e) => html`<button type="button" class="row tall" data-entry="${e.id}">
    ${chromikMini(entryMood(e), 34)}
    <span class="grow"><span class="r-title">${entryTitle(e)}</span><span class="sub">${entrySub(e)}</span></span>
    <span class="val small">${when(e.updatedAt || e.createdAt)}</span>${icon.chev()}
  </button>`)}</div>`;
}

function waitingCard(e) {
  if (!e) return '';
  return html`<button type="button" class="card wait-card rise" data-act="followup" data-id="${e.id}" style="--i:3">
    <span class="wait-dot" aria-hidden="true"></span>
    <span class="grow">
      <span class="label">Čeká na odpověď · ${e.result?.platform || 'Chat'} · ${when(e.sent.at)}</span>
      <span class="wait-q">Už ${e.result?.them === 'on' ? 'odepsal' : 'odepsala'}? Nahraj ${themGen(e)} odpověď.</span>
    </span>
    ${icon.chev()}
  </button>`;
}

export const home = {
  id: 'home',
  tab: 'home',
  render() {
    const s = store.get();
    const part = daypart();
    const d = new Date();
    const quip = QUIPS[part][Math.floor(Math.random() * QUIPS[part].length)];
    return html`<section class="screen home">
      <header class="tab-head">
        <div>
          <span class="label">${DAYS[d.getDay()]} ${d.getDate()}. ${d.getMonth() + 1}.</span>
          <h1 class="display h-lg">${raw(GREETING[part])}</h1>
        </div>
        <button type="button" class="credit" data-act="credits" aria-label="Analýzy">${creditPill(s)}</button>
      </header>
      <div class="scroll has-tabbar">
        <div class="home-hero">
          ${chromik('klid', { size: 92, float: true, tap: true, cls: 'home-ball' })}
          ${s.settings.chromik ? html`<div class="bubble top-left home-say" data-say>${quip}</div>` : ''}
        </div>
        <div class="home-actions">
          <button type="button" class="hero-card primary rise" data-go="replies" style="--i:0">
            <span class="hc-ico">${icon.plus()}</span>
            <span class="hc-txt"><b class="display">Nový chat</b><span>Nahraj screenshot, dostaneš 3 odpovědi</span></span>
            ${icon.arrowUR()}
          </button>
          <div class="hero-row">
            <button type="button" class="hero-card rise" data-go="analysis" style="--i:1">
              <span class="hc-ico glass">${icon.sparkle()}</span>
              <b class="display">Rozebrat chat</b><span>Stojí o tebe?</span>
            </button>
            <button type="button" class="hero-card rise" data-go="opener" style="--i:2">
              <span class="hc-ico glass">${icon.pencil()}</span>
              <b class="display">První zpráva</b><span>Podle profilu</span>
            </button>
          </div>
        </div>
        <div data-waiting>${waitingCard(waitingEntry(s))}</div>
        <div class="sec-head"><span class="label">Nedávno</span>${s.history.length > 4 ? html`<button type="button" class="link-btn" data-act="all">Vše</button>` : ''}</div>
        <div class="mx" data-recent>${recentRows(s)}</div>
        ${desktopInput() ? html`<p class="drop-hint small center">Tip: screenshot sem můžeš rovnou vložit (${pasteKey()}) nebo přetáhnout.</p>` : ''}
      </div>
    </section>`;
  },
  mount(node) {
    const ball = node.querySelector('.home-ball');
    const bubble = node.querySelector('.home-say');
    let taps = 0;
    let talkTimer = 0;
    const speak = (text, mood) => {
      if (!bubble) return;
      bubble.textContent = text;
      bubble.classList.remove('pop');
      void bubble.offsetWidth;
      bubble.classList.add('pop');
      talk(ball, true);
      clearTimeout(talkTimer);
      talkTimer = setTimeout(() => talk(ball, false), Math.min(1800, 300 + text.length * 28));
      if (mood) setMood(ball, mood);
    };
    if (bubble) { talk(ball, true); talkTimer = setTimeout(() => talk(ball, false), 1200); }

    const off = on(node, 'click', '[data-go], [data-act], [data-entry], .home-ball', (e, b) => {
      if (b.classList.contains('home-ball')) {
        taps += 1;
        squish(ball);
        haptic(8);
        const lines = QUIPS.tap;
        speak(lines[(taps - 1) % lines.length], taps % 4 === 0 ? 'smich' : taps % 3 === 0 ? 'sok' : 'sibal');
        if (taps >= 7 && !store.get().dev.unlocked) {
          store.update((s) => { s.dev.unlocked = true; });
          toast('Vývojářský panel odemčen', { kind: 'info' });
        }
        return;
      }
      if (b.dataset.go) { nav.push('composer', { mode: b.dataset.go }); return; }
      if (b.dataset.entry) { openEntry(store.get().history.find((x) => x.id === b.dataset.entry)); return; }
      const act = b.dataset.act;
      if (act === 'credits') {
        if (isPlus()) toast('Plus: analýzy bez limitu', { kind: 'info' });
        else openPaywall({ reason: 'home' });
      } else if (act === 'all') nav.root('history');
      else if (act === 'followup') nav.push('composer', { mode: 'replies', thread: b.dataset.id });
    });
    return () => { off(); clearTimeout(talkTimer); };
  },
  resume(node) {
    const s = store.get();
    setHTML(node.querySelector('[data-recent]'), recentRows(s));
    setHTML(node.querySelector('[data-waiting]'), waitingCard(waitingEntry(s)));
    setHTML(node.querySelector('.credit'), creditPill(s));
  },
};
