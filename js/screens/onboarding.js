// Úvod (3 slajdy, swipe) a přidání na plochu.
import { html, on, haptic, countUp } from '../core/dom.js';
import { store } from '../core/store.js';
import { nav } from '../core/router.js';
import { chromik, setMood } from '../ui/chromik.js';
import { icon } from '../ui/icons.js';
import { seg, bindSegs } from '../ui/parts.js';

const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

export const onboarding = {
  id: 'onboarding',
  presentation: 'fade',
  render() {
    const g = store.get().settings.gender;
    return html`<section class="screen onb">
      <header class="nav"><span></span><span></span><button type="button" class="nav-btn" data-act="skip">Přeskočit</button></header>
      <div class="onb-slides" data-slides>
        <article class="onb-slide" aria-label="1 ze 3">
          <div class="onb-art art-1" aria-hidden="true">
            <div class="mock-shot">
              <span class="ms-top"></span>
              <i class="ms-b in" style="width:62%"></i><i class="ms-b out" style="width:48%"></i>
              <i class="ms-b in" style="width:74%"></i><i class="ms-b out" style="width:40%"></i>
              <i class="ms-b in" style="width:56%"></i>
              <span class="ms-scan"></span>
            </div>
            ${chromik('sibal', { size: 112, float: true, cls: 'onb-ball' })}
          </div>
          <div class="onb-copy">
            <h1 class="display h-xl">Hoď sem<br>screenshot.</h1>
            <p class="lead">Z Tinderu, Instagramu, WhatsAppu. Odkudkoli, kde si píšeš.</p>
          </div>
        </article>
        <article class="onb-slide" aria-label="2 ze 3">
          <div class="onb-art art-2" aria-hidden="true">
            <div class="mock-reply" style="--i:0"><span class="label">Chill</span><p>klidně, ale začneme pomalu 🙂</p></div>
            <div class="mock-reply hot" style="--i:1"><span class="label">Vtipná</span><p>nabízíš se? 😄 sazbu beru v kafi</p></div>
            <div class="mock-reply" style="--i:2"><span class="label">Flirt</span><p>s tebou bych možná i ráno vstal</p></div>
          </div>
          <div class="onb-copy">
            <h1 class="display h-xl">Tři odpovědi.<br>Zní jako ty.</h1>
            <p class="lead">Vybereš tón, zkopíruješ, pošleš. A když chceš, ještě si je doladíš.</p>
          </div>
        </article>
        <article class="onb-slide" aria-label="3 ze 3">
          <div class="onb-art art-3" aria-hidden="true">
            <div class="ring" style="--v:74">
              <svg viewBox="0 0 120 120"><circle class="ring-bg" cx="60" cy="60" r="52"/><circle class="ring-fg" cx="60" cy="60" r="52" pathLength="100"/></svg>
              <div class="ring-in"><b class="num" data-count="74">0</b><span class="label">zájem</span></div>
            </div>
            <span class="badge"><span class="dot"></span>Jen tě testuje</span>
          </div>
          <div class="onb-copy">
            <h1 class="display h-xl">Stojí<br>o tebe?</h1>
            <p class="lead">Zájem, red flagy a kdo víc píše. Upřímně, bez obalu.</p>
            <div class="onb-gender">
              <span class="label">Píšu o sobě jako</span>
              ${seg('gender', [{ value: 'm', label: 'Kluk' }, { value: 'f', label: 'Holka' }], g, { caps: true, slim: true, label: 'Píšu o sobě jako' })}
            </div>
          </div>
        </article>
      </div>
      <div class="onb-foot">
        <div class="dots" role="tablist" aria-label="Slajdy">
          <button type="button" class="dot" aria-current="true" data-dot="0" aria-label="Slajd 1"></button>
          <button type="button" class="dot" data-dot="1" aria-label="Slajd 2"></button>
          <button type="button" class="dot" data-dot="2" aria-label="Slajd 3"></button>
        </div>
        <button type="button" class="btn" data-act="next"><span class="btn-label">Další</span></button>
      </div>
    </section>`;
  },
  mount(node) {
    const slides = node.querySelector('[data-slides]');
    const dots = [...node.querySelectorAll('.dot')];
    const nextBtn = node.querySelector('[data-act="next"] .btn-label');
    const ball = node.querySelector('.onb-ball');
    let idx = 0;
    let counted = false;

    const go = (i) => slides.scrollTo({ left: i * slides.clientWidth, behavior: 'smooth' });
    const finish = () => {
      store.update((s) => { s.onboarded = true; });
      if (!isStandalone() && !store.get().installSeen) nav.root('install');
      else nav.root('home');
    };
    const onScroll = () => {
      const i = Math.round(slides.scrollLeft / Math.max(1, slides.clientWidth));
      if (i === idx) return;
      idx = i;
      haptic(5);
      dots.forEach((d, k) => d.toggleAttribute('aria-current', k === i));
      nextBtn.textContent = i === 2 ? 'Začít' : 'Další';
      node.dataset.slide = String(i);
      if (i === 2 && !counted) { counted = true; countUp(node.querySelector('[data-count]'), 74, { suffix: ' %', duration: 1300 }); }
      setMood(ball, ['sibal', 'smich', 'premysli'][i]);
    };
    slides.addEventListener('scroll', onScroll, { passive: true });
    node.dataset.slide = '0';

    const offSeg = bindSegs(node, (name, value) => {
      if (name === 'gender') store.update((s) => { s.settings.gender = value; });
    });
    const offClick = on(node, 'click', '[data-act], [data-dot]', (e, b) => {
      if (b.dataset.dot) return go(Number(b.dataset.dot));
      if (b.dataset.act === 'skip') return finish();
      if (b.dataset.act === 'next') return idx >= 2 ? finish() : go(idx + 1);
      return null;
    });
    const onKey = (e) => {
      if (e.key === 'ArrowRight') go(Math.min(2, idx + 1));
      if (e.key === 'ArrowLeft') go(Math.max(0, idx - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => { offSeg(); offClick(); window.removeEventListener('keydown', onKey); slides.removeEventListener('scroll', onScroll); };
  },
};

export const install = {
  id: 'install',
  presentation: 'fade',
  render() {
    const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const canPrompt = !!window.__installPrompt;
    return html`<section class="screen inst">
      <header class="nav"><span></span><span></span><button type="button" class="nav-btn" data-act="later">Teď ne</button></header>
      <div class="scroll has-dock">
        <div class="inst-art" aria-hidden="true">
          <div class="inst-home">
            ${Array.from({ length: 7 }, (_, i) => html`<i class="inst-app" style="--i:${i}"></i>`)}
            <span class="inst-icon"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="44" fill="url(#cp-chrome)"/><rect x="47" y="47" width="8" height="17" rx="4" fill="#0B0C0E"/><rect x="66" y="47" width="8" height="17" rx="4" fill="#0B0C0E"/><path d="M53 76 q7 5 14 0" fill="none" stroke="#0B0C0E" stroke-width="3.4" stroke-linecap="round"/></svg><b>codepsat</b></span>
            ${Array.from({ length: 4 }, (_, i) => html`<i class="inst-app" style="--i:${i + 8}"></i>`)}
          </div>
        </div>
        <div class="page-head center">
          <h1 class="display h-lg">Dej si mě<br>na plochu.</h1>
          <p class="lead">Pak mě otevřeš jedním ťuknutím, přes celou obrazovku. Jako normální appku.</p>
        </div>
        ${canPrompt ? '' : html`<ol class="card inst-steps">
          ${ios ? html`
            <li><span class="step-n">1</span><span>Dole ťukni na <b>Sdílet</b></span><span class="step-ico">${icon.share()}</span></li>
            <li><span class="step-n">2</span><span>Vyber <b>Přidat na plochu</b></span><span class="step-ico">${icon.addSquare()}</span></li>
            <li><span class="step-n">3</span><span>Potvrď vpravo nahoře <b>Přidat</b></span><span class="step-ico add">Přidat</span></li>`
          : html`
            <li><span class="step-n">1</span><span>Otevři <b>menu prohlížeče</b> (tři tečky)</span><span class="step-ico dots3">•••</span></li>
            <li><span class="step-n">2</span><span>Zvol <b>Nainstalovat aplikaci</b> nebo <b>Přidat na plochu</b></span><span class="step-ico">${icon.download()}</span></li>
            <li><span class="step-n">3</span><span>Potvrď <b>Instalovat</b></span><span class="step-ico add">OK</span></li>`}
        </ol>`}
      </div>
      <div class="dock">
        ${canPrompt ? html`<button type="button" class="btn" data-act="prompt"><span class="btn-label">Přidat na plochu</span></button>` : html`<button type="button" class="btn" data-act="done"><span class="btn-label">Hotovo</span></button>`}
        <p class="hint">Kdykoli později to najdeš v Účtu.</p>
      </div>
    </section>`;
  },
  mount(node) {
    store.update((s) => { s.installSeen = true; });
    const leave = () => (nav.depth() > 1 ? nav.back() : nav.root('home'));
    return on(node, 'click', '[data-act]', async (e, b) => {
      const act = b.dataset.act;
      if (act === 'prompt' && window.__installPrompt) {
        const p = window.__installPrompt;
        window.__installPrompt = null;
        p.prompt();
        try { await p.userChoice; } catch { /* zavřeno */ }
        leave();
      } else leave();
    });
  },
};
