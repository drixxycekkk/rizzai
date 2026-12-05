// Plus: paywall (sheet), potvrzení testovací platby, přihlášení a „Jsi v Plus“.
import { html, on, sleep, haptic, animate } from '../core/dom.js';
import { store } from '../core/store.js';
import { nav } from '../core/router.js';
import { PLANS, activatePlan, fmtDate, isPlus, g } from '../core/model.js';
import { openSheet } from '../ui/sheet.js';
import { chromik, chromikMini } from '../ui/chromik.js';
import { icon } from '../ui/icons.js';
import { navBar } from '../ui/parts.js';
import { toast } from '../ui/toast.js';
import { confetti } from '../ui/confetti.js';

const TITLES = {
  home: 'Piš jako<br>profík.',
  locked: 'Odemkni<br>všechno.',
  limit: 'Bez limitu.<br>Bez čekání.',
  analysis: 'Celý rozbor.<br>Bez cenzury.',
  account: 'Piš jako<br>profík.',
};

const BENEFITS = [
  ['Analýzy bez limitu', 'Kolik chatů chceš, kdy chceš.'],
  ['Všechny 3 odpovědi v každém tónu', 'A kdykoli další, když se nelíbí.'],
  ['Celý rozbor', 'Red flagy, kdo víc píše, rychlost odpovědí, rady.'],
  ['Sledování vlákna', 'Nahraješ odpověď a uvidíš, jak zájem roste.'],
];

const stashKey = (a) => `${a.provider}:${a.email || ''}`;

function renewDate(tier) {
  const d = new Date();
  if (tier === 'month') d.setMonth(d.getMonth() + 1);
  else d.setDate(d.getDate() + PLANS[tier].days);
  return fmtDate(d.toISOString());
}

/** Otevře paywall. Vrací true, když si uživatel Plus aktivoval. */
export async function openPaywall({ reason = 'home' } = {}) {
  if (isPlus()) { toast('Plus už máš', { kind: 'info' }); return true; }
  let tier = 'month';
  const action = await openSheet({
    full: true,
    cls: 'pw',
    label: 'codepsat Plus',
    content: html`<div class="sheet-head"><span></span><button type="button" class="nav-btn icon-only" data-close aria-label="Zavřít">${icon.close()}</button></div>
      <div class="sheet-body pw-body">
        <div class="pw-hero">
          <span class="pw-rays" aria-hidden="true"></span>
          ${chromik('smich', { size: 92, float: true })}
        </div>
        <span class="label pw-kicker">codepsat plus</span>
        <h2 class="display h-md center">${htmlTitle(TITLES[reason] || TITLES.home)}</h2>
        <ul class="pw-list">
          ${BENEFITS.map(([b, s], i) => html`<li class="rise" style="--i:${i}"><span class="pw-check">${icon.checkBold()}</span><span><b>${b}</b><span class="small">${s}</span></span></li>`)}
        </ul>
        <div class="plans" role="radiogroup" aria-label="Předplatné">
          ${Object.values(PLANS).map((p) => html`<button type="button" class="plan" role="radio" data-plan="${p.id}" aria-checked="${String(p.id === tier)}">
            ${p.id === 'month' ? html`<span class="plan-flag">Nejvýhodnější</span>` : ''}
            <span class="plan-name">${p.label}</span>
            <span class="plan-price"><b class="num">${p.price}</b> Kč</span>
            <span class="plan-note">${p.note}</span>
          </button>`)}
        </div>
      </div>
      <div class="pw-foot">
        <button type="button" class="btn" data-act="buy"><span class="btn-label">Pokračovat · <span data-price>199</span> Kč</span></button>
        <p class="small center">Testovací režim: nic se neplatí. Předplatné jde kdykoli zrušit.</p>
        <button type="button" class="text-btn u" data-act="restore">Obnovit nákup</button>
      </div>`,
    mount(sheet, close) {
      return on(sheet, 'click', '[data-plan], [data-act]', (e, b) => {
        if (b.dataset.plan) {
          tier = b.dataset.plan;
          haptic(6);
          sheet.querySelectorAll('[data-plan]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
          sheet.querySelector('[data-price]').textContent = PLANS[tier].price;
          return;
        }
        close(b.dataset.act);
      });
    },
  });
  if (action === 'buy') return openPayment(tier);
  if (action === 'restore') return restorePurchase();
  return false;
}

function htmlTitle(t) {
  // titulky jsou naše vlastní konstanty s <br>
  const parts = t.split('<br>');
  return html`${parts.map((p, i) => html`${p}${i < parts.length - 1 ? html`<br>` : ''}`)}`;
}

/** Testovací platba (nic se nestrhne). */
async function openPayment(tier) {
  const p = PLANS[tier];
  const ok = await openSheet({
    cls: 'pay',
    label: 'Potvrzení předplatného',
    content: html`<div class="sheet-head"><span class="sheet-title">Potvrzení</span><button type="button" class="nav-btn icon-only" data-close aria-label="Zavřít">${icon.close()}</button></div>
      <div class="pay-head">
        <span class="pay-icon">${chromikMini('smich', 40)}</span>
        <span class="grow"><b>codepsat Plus</b><span class="small">${tier === 'month' ? 'Měsíční předplatné' : 'Týdenní předplatné'}</span></span>
        <span class="badge">Test</span>
      </div>
      <div class="card list pay-list">
        <div class="row"><span class="grow">Cena</span><span class="val"><strong>${p.price} Kč</strong> / ${tier === 'month' ? 'měsíc' : 'týden'}</span></div>
        <div class="row"><span class="grow">Obnoví se</span><span class="val">${renewDate(tier)}</span></div>
        <div class="row"><span class="grow">Platba</span><span class="val">Testovací režim</span></div>
      </div>
      <p class="small pay-note">Tohle je ukázka platby. Nic se nestrhne a nikam se neposílají žádné údaje. Plus se zapne jen v tomhle zařízení.</p>
      <div class="actions">
        <button type="button" class="btn" data-act="pay"><span class="btn-label">Potvrdit</span><span class="spinner" hidden></span></button>
      </div>
      <div class="pay-done" hidden><span class="pay-tick">${icon.checkBold()}</span><b class="display h-xs">Hotovo</b></div>`,
    mount(sheet, close) {
      return on(sheet, 'click', '[data-act="pay"]', async (e, b) => {
        if (b.classList.contains('loading')) return;
        b.classList.add('loading');
        b.querySelector('.spinner').hidden = false;
        await sleep(1100);
        haptic([10, 30, 16]);
        const done = sheet.querySelector('.pay-done');
        done.hidden = false;
        animate(done, [{ opacity: 0, transform: 'scale(0.8)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.34,1.56,0.64,1)' });
        await sleep(850);
        close('ok');
      });
    },
  });
  if (ok !== 'ok') return false;
  activatePlan(tier);
  const origin = nav.top()?.id;
  if (!store.get().account) nav.push('login', { after: 'done', origin });
  else nav.push('done', { origin });
  return true;
}

async function restorePurchase() {
  const s = store.get();
  if (!s.account) { nav.push('login', { after: 'restore', origin: nav.top()?.id }); return false; }
  const plan = s.stash[stashKey(s.account)];
  if (plan && new Date(plan.until) > new Date()) {
    store.update((x) => { x.plan = plan; delete x.stash[stashKey(x.account)]; });
    toast('Plus obnoveno');
    return true;
  }
  toast('Žádný nákup k obnovení', { kind: 'plain' });
  return false;
}

/** Přihlášení (testovací, jen v tomhle zařízení). */
export const login = {
  id: 'login',
  presentation: 'modal',
  render(p) {
    const lead = p.after === 'done' ? 'Ulož si Plus k účtu, ať o něj nepřijdeš, když změníš telefon.'
      : p.after === 'restore' ? 'Přihlas se stejně jako minule a Plus se ti vrátí.'
        : 'Účet drží tvoje Plus. Výsledky chatů zůstávají jen v tomhle zařízení.';
    return html`<section class="screen login">
      ${navBar({ left: 'close', title: '' })}
      <div class="scroll">
        <div class="login-top">
          ${chromik('klid', { size: 84, float: true })}
          <h1 class="display h-lg center">Přihlas se</h1>
          <p class="lead center">${lead}</p>
        </div>
        <div class="login-btns">
          <button type="button" class="btn" data-provider="apple">${icon.apple()}<span class="btn-label">Pokračovat přes Apple</span><span class="spinner" hidden></span></button>
          <button type="button" class="btn glass" data-provider="google">${icon.google()}<span class="btn-label">Pokračovat přes Google</span><span class="spinner" hidden></span></button>
          <button type="button" class="btn outline" data-act="mail">${icon.mail()}<span class="btn-label">Pokračovat přes e-mail</span></button>
          <form class="mail-form" data-mail hidden novalidate>
            <input class="field" type="email" name="email" inputmode="email" autocomplete="email" placeholder="tvuj@email.cz" aria-label="E-mail">
            <button type="submit" class="btn" data-provider="email"><span class="btn-label">Pokračovat</span><span class="spinner" hidden></span></button>
          </form>
        </div>
        <p class="small center login-note">Testovací režim: účet se uloží jen v tomhle zařízení. Žádný e-mail ani heslo nikam neposíláme.</p>
        ${p.after === 'done' ? html`<div class="center"><button type="button" class="text-btn u" data-act="skip">Teď ne</button></div>` : ''}
      </div>
    </section>`;
  },
  mount(node, p) {
    const finish = async (provider, email = null) => {
      store.update((s) => {
        s.account = { provider, email, since: new Date().toISOString() };
        const key = stashKey(s.account);
        if (!s.plan && s.stash[key] && new Date(s.stash[key].until) > new Date()) { s.plan = s.stash[key]; delete s.stash[key]; }
      });
      haptic(10);
      if (p.after === 'done') { nav.replace('done', { origin: p.origin }); return; }
      await nav.back();
      if (p.after === 'restore') toast(isPlus() ? 'Plus obnoveno' : 'Přihlášeno. Nákup k obnovení není.', { kind: isPlus() ? 'ok' : 'plain' });
      else toast(`${g('Přihlášen', 'Přihlášena')}`);
    };
    const busy = (b) => { b.classList.add('loading'); b.querySelector('.spinner').hidden = false; };
    const off = on(node, 'click', '[data-provider], [data-act]', async (e, b) => {
      if (b.dataset.act === 'mail') {
        const f = node.querySelector('[data-mail]');
        f.hidden = false;
        b.hidden = true;
        f.querySelector('input').focus();
        return;
      }
      if (b.dataset.act === 'skip') { nav.replace('done', { origin: p.origin }); return; }
      if (b.dataset.provider === 'email') return; // řeší submit
      if (b.dataset.provider && !b.classList.contains('loading')) {
        busy(b);
        await sleep(900);
        finish(b.dataset.provider);
      }
    });
    const form = node.querySelector('[data-mail]');
    const onSubmit = async (e) => {
      e.preventDefault();
      const input = form.querySelector('input');
      const v = input.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) {
        input.classList.remove('shake');
        void input.offsetWidth;
        input.classList.add('shake');
        toast('Tohle nevypadá jako e-mail', { kind: 'error' });
        return;
      }
      const b = form.querySelector('[data-provider="email"]');
      busy(b);
      await sleep(800);
      finish('email', v);
    };
    form.addEventListener('submit', onSubmit);
    return () => { off(); form.removeEventListener('submit', onSubmit); };
  },
};

/** „Jsi v Plus“ */
export const done = {
  id: 'done',
  presentation: 'modal',
  render() {
    const s = store.get();
    return html`<section class="screen done">
      <div class="scroll done-wrap">
        <div class="done-art">
          <span class="done-glow" aria-hidden="true"></span>
          ${chromik('smich', { size: 150, float: true })}
        </div>
        <span class="label center">Vítej v Plus</span>
        <h1 class="display h-xl center">Jsi<br>v Plus.</h1>
        <p class="lead center">Analýzy bez limitu, všechny odpovědi i celý rozbor.${s.plan ? ` Platí do ${fmtDate(s.plan.until)}.` : ''}</p>
      </div>
      <div class="dock"><button type="button" class="btn" data-act="go"><span class="btn-label">Jdeme na to</span></button></div>
    </section>`;
  },
  mount(node, p) {
    setTimeout(() => confetti(document.getElementById('app')), 380);
    return on(node, 'click', '[data-act="go"]', () => {
      if (p.origin && nav.has(p.origin) && nav.top()?.id !== p.origin) nav.popTo(p.origin);
      else nav.root('home');
    });
  },
};

export { stashKey };
