// Limit (odpočet do půlnoci), pozvánka pro kámoše a přijatá pozvánka.
import { html, on, setHTML } from '../core/dom.js';
import { store } from '../core/store.js';
import { nav } from '../core/router.js';
import { untilMidnight, canAnalyze, INVITE_GOAL, INVITE_REWARD } from '../core/model.js';
import { chromik, chromikMini, setMood } from '../ui/chromik.js';
import { icon } from '../ui/icons.js';
import { navBar, copyText, shareOrCopy } from '../ui/parts.js';
import { toast } from '../ui/toast.js';
import { confetti } from '../ui/confetti.js';
import { openPaywall } from './paywall.js';
import { engineStatus } from '../engine/index.js';
import { cloudOn, signedIn, refreshMe, joinPendingInvite } from '../core/cloud.js';

const pad = (n) => String(n).padStart(2, '0');

export const limit = {
  id: 'limit',
  presentation: 'modal',
  render() {
    const t = untilMidnight();
    return html`<section class="screen limit">
      ${navBar({ left: 'close', title: '' })}
      <div class="scroll has-dock">
        <div class="limit-art">${chromik('sok', { size: 116, float: true, cls: 'limit-ball' })}</div>
        <div class="page-head center">
          <span class="label">Dnešní analýza zdarma je pryč</span>
          <h1 class="display h-lg">Pro dnešek<br>hotovo.</h1>
        </div>
        <div class="card countdown mx">
          <span class="label">Další zdarma za</span>
          <b class="cd num" aria-live="off"><span data-h>${pad(t.h)}</span><i>:</i><span data-m>${pad(t.m)}</span><i>:</i><span data-s>${pad(t.s)}</span></b>
          <span class="small">o půlnoci</span>
        </div>
      </div>
      <div class="dock">
        <p class="hint">Nebo nečekej:</p>
        <button type="button" class="btn" data-act="plus">${icon.bolt()}<span class="btn-label">Získat Plus</span></button>
        <button type="button" class="btn glass" data-act="invite"><span class="btn-label">Pozvat kámoše · +${INVITE_REWARD} analýzy</span></button>
      </div>
    </section>`;
  },
  mount(node) {
    const h = node.querySelector('[data-h]');
    const m = node.querySelector('[data-m]');
    const s = node.querySelector('[data-s]');
    const tick = () => {
      const t = untilMidnight();
      h.textContent = pad(t.h);
      m.textContent = pad(t.m);
      s.textContent = pad(t.s);
      if (canAnalyze()) {
        clearInterval(timer);
        setMood(node.querySelector('.limit-ball'), 'smich');
        toast('Máš novou analýzu');
        setTimeout(() => nav.back(), 900);
      }
    };
    const timer = setInterval(tick, 1000);
    const off = on(node, 'click', '[data-act]', async (e, b) => {
      if (b.dataset.act === 'plus') await openPaywall({ reason: 'limit' });
      if (b.dataset.act === 'invite') nav.push('invite');
    });
    return () => { clearInterval(timer); off(); };
  },
  resume(node) {
    if (canAnalyze()) setTimeout(() => { if (nav.top()?.id === 'limit') nav.back(); }, 300);
  },
};

// Na localhostu by odkaz kámošovi nefungoval: použijeme adresu počítače ve wifi.
function inviteOrigin() {
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const dir = location.pathname.replace(/[^/]*$/, '');
  return new URL(dir, (local && engineStatus().lan) || location.origin).href;
}

function inviteLink(s) {
  const u = new URL(inviteOrigin());
  u.searchParams.set('i', s.invite.code);
  if (s.invite.name) u.searchParams.set('n', s.invite.name);
  return u.toString();
}

function slots(s) {
  const n = Math.min(INVITE_GOAL, s.invite.joined);
  return html`${Array.from({ length: INVITE_GOAL }, (_, i) => html`<span class="inv-slot${i < n ? ' on' : ''}">${i < n ? chromikMini(['smich', 'sibal'][i % 2], 52) : icon.plus()}</span>`)}`;
}

function rewardIfDone(node) {
  const s = store.get();
  if (s.invite.joined >= INVITE_GOAL && !s.invite.rewarded) {
    store.update((x) => { x.invite.rewarded = true; x.bonus += INVITE_REWARD; });
    confetti(document.getElementById('app'));
    toast(`+${INVITE_REWARD} analýzy jsou tvoje`, { ms: 2600 });
    const st = node?.querySelector('[data-status]');
    if (st) st.textContent = `Hotovo! Máš +${INVITE_REWARD} analýzy navíc.`;
  }
}

export const invite = {
  id: 'invite',
  render() {
    const s = store.get();
    return html`<section class="screen invite">
      ${navBar({ left: 'back', title: 'Pozvi kámoše' })}
      <div class="scroll has-dock">
        <div class="inv-hero">
          <div class="inv-slots" data-slots>${slots(s)}</div>
        </div>
        <div class="page-head center">
          <h1 class="display h-md">Pozvi ${INVITE_GOAL} kámoše.</h1>
          <p class="lead">Ty dostaneš +${INVITE_REWARD} analýzy. Každý z nich 1 celý rozbor zdarma.</p>
        </div>
        <span class="label section-label">Tvoje jméno v pozvánce</span>
        <div class="wrap"><input class="field" data-name maxlength="24" autocomplete="given-name" placeholder="Třeba Adam" value="${s.invite.name}"></div>
        <span class="label section-label">Odkaz</span>
        <div class="card mx link-box">
          <span class="link-text" data-link>${inviteLink(s)}</span>
          <button type="button" class="nav-btn icon-only" data-act="copy" aria-label="Zkopírovat odkaz">${icon.copy()}</button>
        </div>
        <p class="small center inv-status" data-status>${s.invite.rewarded ? `Hotovo! Máš +${INVITE_REWARD} analýzy navíc.` : `${Math.min(INVITE_GOAL, s.invite.joined)} z ${INVITE_GOAL} kámošů se přidalo`}</p>
      </div>
      <div class="dock">
        <button type="button" class="btn" data-act="share">${icon.share()}<span class="btn-label">Sdílet pozvánku</span></button>
      </div>
    </section>`;
  },
  mount(node) {
    const name = node.querySelector('[data-name]');
    const linkEl = node.querySelector('[data-link]');
    const status = node.querySelector('[data-status]');
    const slotsEl = node.querySelector('[data-slots]');
    const onName = () => {
      store.update((s) => { s.invite.name = name.value.trim(); });
      linkEl.textContent = inviteLink(store.get());
    };
    name.addEventListener('input', onName);

    const refresh = () => {
      const s = store.get();
      setHTML(slotsEl, slots(s));
      if (!s.invite.rewarded) status.textContent = `${Math.min(INVITE_GOAL, s.invite.joined)} z ${INVITE_GOAL} kámošů se přidalo`;
      rewardIfDone(node);
    };
    // počet přidaných kámošů hlídá server
    const poll = async () => {
      if (cloudOn()) {
        // v ostrém režimu počítá kámoše i odměnu server
        const before = store.get().invite;
        await refreshMe();
        const now = store.get().invite;
        if (now.joined !== before.joined || now.rewarded !== before.rewarded) {
          refresh();
          if (now.rewarded && !before.rewarded) { confetti(document.getElementById('app')); toast(`+${INVITE_REWARD} analýzy jsou tvoje`, { ms: 2600 }); }
        }
        return;
      }
      try {
        const r = await fetch(`api/invite/${store.get().invite.code}`, { cache: 'no-store' });
        if (!r.ok) return;
        const j = await r.json();
        const sim = store.get().invite.simulated || 0;
        const total = (j.joined || 0) + sim;
        if (total !== store.get().invite.joined) {
          store.update((s) => { s.invite.joined = Math.max(s.invite.joined, total); });
          refresh();
        }
      } catch { /* server neběží: nevadí */ }
    };
    poll();
    const timer = setInterval(poll, 5000);
    if (!cloudOn()) rewardIfDone(node);

    const off = on(node, 'click', '[data-act]', async (e, b) => {
      if (cloudOn() && !signedIn()) { nav.push('login', {}); return; }
      const link = inviteLink(store.get());
      if (b.dataset.act === 'copy') {
        if (await copyText(link)) toast('Odkaz zkopírován');
      }
      if (b.dataset.act === 'share') {
        const who = store.get().invite.name;
        const res = await shareOrCopy({
          title: 'codepsat',
          text: `${who ? `${who} ti posílá` : 'Posílám ti'} codepsat: nahraješ screenshot chatu a dostaneš odpovědi i rozbor. Přes tenhle odkaz máš 1 celý rozbor zdarma.`,
          url: link,
        });
        if (res === 'copied') toast('Odkaz zkopírován');
      }
    });
    return () => { off(); clearInterval(timer); name.removeEventListener('input', onName); };
  },
  resume(node) {
    setHTML(node.querySelector('[data-slots]'), slots(store.get()));
  },
};

export const accepted = {
  id: 'accepted',
  presentation: 'fade',
  render(p) {
    const who = (p.name || '').slice(0, 24);
    return html`<section class="screen accepted">
      <div class="scroll has-dock acc-wrap">
        <div class="acc-art">
          <span class="acc-gift" aria-hidden="true">${icon.sparkle()}</span>
          ${chromik('smich', { size: 130, float: true })}
        </div>
        <div class="page-head center">
          <span class="label">Pozvánka</span>
          <h1 class="display h-lg">${who ? `${who} tě zve.` : 'Kámoš tě zve.'}</h1>
          <p class="lead">${p.already ? 'Tuhle pozvánku už máš uplatněnou.' : p.cloud ? 'Založ si účet a máš 1 celý rozbor zdarma. Se všemi odpověďmi, red flagy a radami.' : 'Máš 1 celý rozbor zdarma. Se všemi odpověďmi, red flagy a radami.'}</p>
        </div>
      </div>
      <div class="dock">
        <button type="button" class="btn" data-act="go"><span class="btn-label">${p.already ? 'Pokračovat' : 'Vyzkoušet'}</span></button>
      </div>
    </section>`;
  },
  mount(node, p) {
    if (!p.already) setTimeout(() => confetti(document.getElementById('app'), { count: 90 }), 400);
    return on(node, 'click', '[data-act="go"]', () => {
      if (!store.get().onboarded) nav.root('onboarding');
      else nav.root('home');
    });
  },
};

/** Zpracuje ?i=KOD&n=Jméno z odkazu. Vrací parametry pro obrazovku „accepted“ nebo null. */
export function claimInvite(code, name) {
  const s = store.get();
  if (!/^[A-Z0-9]{5,8}$/.test(code) || code === s.invite.code) return null;
  const claimed = s.claimed || [];
  if (claimed.includes(code)) return { code, name, already: true };
  if (cloudOn()) {
    // bonus dá server, až se kámoš přihlásí (jen nový účet)
    store.update((x) => { x.claimed = [...(x.claimed || []), code]; x.pendingInvite = { code, name }; });
    if (signedIn()) joinPendingInvite();
    return { code, name, already: false, cloud: true };
  }
  store.update((x) => {
    x.claimed = [...(x.claimed || []), code];
    x.bonusFull += 1;
    x.pendingInvite = { code, name };
  });
  fetch(`api/invite/${code}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device: s.device }),
  }).catch(() => { /* server neběží: bonus zůstává */ });
  return { code, name, already: false };
}
