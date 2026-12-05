// Záložka Účet a Nastavení. Všechny přepínače opravdu něco dělají.
import { html, on, setHTML } from '../core/dom.js';
import { store } from '../core/store.js';
import { nav } from '../core/router.js';
import { isPlus, freeLeft, FREE_PER_DAY, INVITE_GOAL, INVITE_REWARD, PLANS, fmtDate, g, toneLabel, TONES, purgeHistory } from '../core/model.js';
import { icon } from '../ui/icons.js';
import { navBar, seg, bindSegs, toggle, bindSwitches, meter } from '../ui/parts.js';
import { openSheet, choose, confirm } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { openPaywall, stashKey } from './paywall.js';
import { engineStatus } from '../engine/index.js';
import { applyTheme } from '../core/theme.js';
import { openDev } from './dev.js';
import { cloudOn, billingOn, signOut, openPortal, refreshMe } from '../core/cloud.js';

const PROVIDER = { apple: 'Apple', google: 'Google', email: 'e-mail' };
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function planCard(s) {
  if (isPlus(s)) {
    const p = s.plan;
    return html`<div class="card plan-card plus">
      <div class="pc-top"><span class="label">codepsat</span><span class="badge solid"><span class="dot"></span>Aktivní</span></div>
      <b class="display h-sm">Plus</b>
      <p class="small">${PLANS[p.tier]?.label || 'Měsíc'} · ${p.canceled ? `skončí ${fmtDate(p.until)}` : `obnoví se ${fmtDate(p.until)}`}</p>
      <button type="button" class="btn glass sm" data-act="manage"><span class="btn-label">Spravovat</span></button>
    </div>`;
  }
  const left = freeLeft(s);
  const usedToday = Math.max(0, FREE_PER_DAY - Math.max(0, left - s.bonus - s.bonusFull));
  return html`<div class="card plan-card">
    <div class="pc-top"><span class="label">Tvůj plán</span><span class="badge">Zdarma</span></div>
    <b class="display h-sm">${left} ${left === 1 ? 'analýza' : left > 1 && left < 5 ? 'analýzy' : 'analýz'}</b>
    <p class="small">${FREE_PER_DAY} zdarma každý den${s.bonus ? ` + ${s.bonus} za pozvané kámoše` : ''}${s.bonusFull ? ` + ${s.bonusFull} celý rozbor od kámoše` : ''}.</p>
    ${meter(Math.round(((FREE_PER_DAY - usedToday) / FREE_PER_DAY) * 100), 'dark')}
    <button type="button" class="btn sm" data-act="plus">${icon.bolt()}<span class="btn-label">Získat Plus</span></button>
  </div>`;
}

function inviteCard(s) {
  const n = Math.min(INVITE_GOAL, s.invite.joined);
  return html`<button type="button" class="card invite-card" data-act="invite">
    <span class="slots">${Array.from({ length: INVITE_GOAL }, (_, i) => html`<span class="slot${i < n ? ' on' : ''}">${i < n ? icon.checkBold() : icon.plus()}</span>`)}</span>
    <span class="grow">
      <b>${s.invite.rewarded ? 'Kámoši pozvaní' : `Pozvi ${INVITE_GOAL} kámoše`}</b>
      <span class="sub">${s.invite.rewarded ? `Získal${g('', 'a')} jsi +${INVITE_REWARD} analýzy.` : `Dostaneš +${INVITE_REWARD} analýzy. Oni celý rozbor zdarma.`}</span>
    </span>
    ${icon.chev()}
  </button>`;
}

function stats(s) {
  const withA = s.history.filter((e) => e.result?.analysis?.interest > 0);
  const avg = withA.length ? Math.round(withA.reduce((a, e) => a + e.result.analysis.interest, 0) / withA.length) : 0;
  const best = withA.reduce((m, e) => Math.max(m, e.result.analysis.interest), 0);
  const sent = s.history.filter((e) => e.sent).length;
  return html`<div class="card stats">
    <div><b class="num">${s.history.length}</b><span class="label">Chatů</span></div>
    <div><b class="num">${avg ? `${avg} %` : '–'}</b><span class="label">Průměr zájmu</span></div>
    <div><b class="num">${best ? `${best} %` : '–'}</b><span class="label">Rekord</span></div>
    <div><b class="num">${sent}</b><span class="label">Odesláno</span></div>
  </div>`;
}

function body(s) {
  const st = engineStatus();
  return html`
    <div class="mx stack gap-12">
      ${planCard(s)}
      ${inviteCard(s)}
    </div>
    <span class="label section-label">Tvoje čísla</span>
    <div class="mx">${stats(s)}</div>
    <span class="label section-label">Účet</span>
    <div class="card list mx">
      ${s.account ? html`
        <div class="row tall"><span class="row-icon glass">${s.account.provider === 'apple' ? icon.apple() : s.account.provider === 'google' ? icon.google() : icon.mail()}</span>
          <span class="grow">${g('Přihlášen', 'Přihlášena')} přes ${PROVIDER[s.account.provider]}<span class="sub">${s.account.email || (cloudOn() ? '' : 'Testovací účet v tomhle zařízení')}</span></span></div>
        <button type="button" class="row danger" data-act="logout"><span class="grow">Odhlásit se</span></button>`
      : html`<button type="button" class="row tall" data-act="login"><span class="row-icon">${icon.link()}</span>
          <span class="grow">Přihlásit se<span class="sub">Ať o Plus nepřijdeš, když změníš telefon.</span></span>${icon.chev()}</button>`}
    </div>
    <span class="label section-label">Ostatní</span>
    <div class="card list mx">
      <button type="button" class="row" data-act="settings"><span class="row-icon glass">${icon.gear()}</span><span class="grow">Nastavení</span>${icon.chev()}</button>
      ${isStandalone() ? '' : html`<button type="button" class="row" data-act="install"><span class="row-icon glass">${icon.addSquare()}</span><span class="grow">Přidat na plochu</span>${icon.chev()}</button>`}
      <button type="button" class="row" data-act="how"><span class="row-icon glass">${icon.sparkle()}</span><span class="grow">Jak to funguje</span>${icon.chev()}</button>
      <button type="button" class="row" data-act="privacy"><span class="row-icon glass">${icon.lock('')}</span><span class="grow">Soukromí</span>${icon.chev()}</button>
      ${s.dev.unlocked ? html`<button type="button" class="row" data-act="dev"><span class="row-icon ice">${icon.bolt()}</span><span class="grow">Vývojářský panel</span>${icon.chev()}</button>` : ''}
    </div>
    <p class="small center foot-note">
      <span class="engine-dot ${st.mode}"></span>${st.mode === 'live' ? `Živá AI · ${st.model}` : 'Ukázkový režim (bez AI)'}<br>codepsat 1.0
    </p>`;
}

async function sheetText(title, paragraphs) {
  await openSheet({
    label: title,
    content: html`<div class="sheet-head"><span class="sheet-title">${title}</span><button type="button" class="nav-btn icon-only" data-close aria-label="Zavřít">${icon.close()}</button></div>
      <div class="sheet-body prose">${paragraphs.map(([h, p]) => html`<h4>${h}</h4><p>${p}</p>`)}</div>`,
  });
}

export const account = {
  id: 'account',
  tab: 'account',
  render() {
    const s = store.get();
    return html`<section class="screen acct">
      <header class="tab-head">
        <div><span class="label">${s.account ? (s.account.email || `Účet ${PROVIDER[s.account.provider]}`) : 'Bez přihlášení'}</span><h1 class="display h-lg">Účet</h1></div>
        <button type="button" class="nav-btn icon-only" data-act="settings" aria-label="Nastavení">${icon.gear()}</button>
      </header>
      <div class="scroll has-tabbar" data-body>${body(s)}</div>
    </section>`;
  },
  mount(node) {
    const refresh = () => setHTML(node.querySelector('[data-body]'), body(store.get()));
    requestAnimationFrame(() => node.querySelectorAll('.meter').forEach((m) => m.classList.add('go')));
    return on(node, 'click', '[data-act]', async (e, b) => {
      const act = b.dataset.act;
      if (act === 'settings') nav.push('settings');
      else if (act === 'plus') { if (await openPaywall({ reason: 'account' })) refresh(); }
      else if (act === 'invite') nav.push('invite');
      else if (act === 'login') nav.push('login', {});
      else if (act === 'install') nav.push('install');
      else if (act === 'dev') openDev();
      else if (act === 'logout') {
        const ok = await confirm({ title: 'Odhlásit se?', text: isPlus() ? 'Plus se schová a vrátí se, až se přihlásíš stejně.' : 'Výsledky v historii zůstanou.', ok: 'Odhlásit' });
        if (!ok) return;
        if (cloudOn()) {
          await signOut();
          refresh();
          toast(g('Odhlášen', 'Odhlášena'), { kind: 'plain' });
          return;
        }
        store.update((s) => {
          if (s.plan) { s.stash[stashKey(s.account)] = s.plan; s.plan = null; }
          s.account = null;
        });
        refresh();
        toast(g('Odhlášen', 'Odhlášena'), { kind: 'plain' });
      } else if (act === 'manage' && billingOn() && store.get().hasBilling) {
        // zrušení, změna karty a faktury řeší Stripe
        try { toast('Otevírám správu předplatného…', { kind: 'plain' }); await openPortal(); }
        catch (err) { toast(err.message || 'Správu teď nejde otevřít.', { kind: 'error' }); }
      } else if (act === 'manage') {
        const p = store.get().plan;
        const v = await choose({
          title: 'Předplatné',
          options: p.canceled
            ? [{ value: 'resume', label: 'Obnovit předplatné' }]
            : [{ value: 'cancel', label: 'Zrušit předplatné', danger: true }],
        });
        if (v === 'cancel') {
          const ok = await confirm({ title: 'Zrušit Plus?', text: `Plus ti zůstane do ${fmtDate(p.until)}. Pak se vrátíš na ${FREE_PER_DAY} analýzu denně.`, ok: 'Zrušit předplatné', cancel: 'Nechat', danger: true });
          if (ok) { store.update((s) => { s.plan.canceled = true; }); refresh(); toast('Předplatné zrušeno', { kind: 'plain' }); }
        } else if (v === 'resume') { store.update((s) => { s.plan.canceled = false; }); refresh(); toast('Předplatné obnoveno'); }
      } else if (act === 'how') {
        sheetText('Jak to funguje', [
          ['1. Screenshot', 'Nahraješ 1 až 3 screenshoty chatu. Zmenší se a pošlou k rozboru. Nikam se neukládají.'],
          ['2. Rozbor', 'AI přečte, kdo co psal, jak rychle a s jakou energií. Z toho spočítá zájem, red flagy a iniciativu.'],
          ['3. Odpovědi', 'Ke každému tónu napíše 3 odpovědi, které navazují na poslední zprávu. Můžeš je upravit, zkrátit nebo nechat napsat jinak.'],
          ['4. Vlákno', 'Když druhá strana odepíše, nahraješ její odpověď a uvidíš, jak se zájem změnil.'],
        ]);
      } else if (act === 'privacy') {
        sheetText('Soukromí', [
          ['Screenshoty', 'Neukládám je. Žijí jen v paměti telefonu, dokud běží rozbor, pak zmizí.'],
          ['Výsledky', `Text výsledků zůstává jen v tomhle zařízení a maže se podle nastavení (teď ${store.get().settings.retention ? `po ${store.get().settings.retention} dnech` : 'při každém spuštění'}).`],
          ['Účet', cloudOn() ? 'Účet drží jen e-mail, předplatné a počet analýz. Platby zpracovává Stripe, údaje o kartě nevidíme.' : 'Přihlášení je zatím testovací a ukládá se jen sem. Nic se neposílá na žádný server.'],
          ['AI', 'V živém režimu jde zmenšený screenshot na server, který ho pošle k rozboru Claude. Výsledek se vrátí a nic dalšího se neuchovává.'],
        ]);
      }
    });
  },
  resume(node) {
    setHTML(node.querySelector('[data-body]'), body(store.get()));
    node.querySelectorAll('.meter').forEach((m) => m.classList.add('go'));
    if (cloudOn()) refreshMe().then(() => { if (node.isConnected) setHTML(node.querySelector('[data-body]'), body(store.get())); });
  },
};

const RETENTION = [
  { value: 7, label: '7 dní' },
  { value: 30, label: '30 dní' },
  { value: 90, label: '90 dní' },
  { value: 0, label: 'Neukládat', sub: 'Smaže se při každém spuštění' },
];

function settingsBody(s) {
  const st = s.settings;
  const es = engineStatus();
  return html`
    <span class="label section-label">Odpovědi</span>
    <div class="card list mx">
      <div class="row tall"><span class="grow">Píšu o sobě jako<span class="sub">Podle toho píšu odpovědi i texty v appce.</span></span></div>
      <div class="row-pad">${seg('gender', [{ value: 'm', label: 'Kluk' }, { value: 'f', label: 'Holka' }], st.gender, { caps: true, slim: true, label: 'Píšu o sobě jako' })}</div>
      <button type="button" class="row" data-act="tone"><span class="grow">Výchozí tón</span><span class="val">${toneLabel(st.tone)}</span>${icon.chev()}</button>
      <div class="row tall" data-row-switch><span class="grow">Háčky a čárky<span class="sub">${st.diacritics ? 'Píšu česky s diakritikou.' : 'Píšu bez diakritiky, jako v rychlém chatu.'}</span></span>${toggle('diacritics', st.diacritics, 'Háčky a čárky')}</div>
      <div class="row tall" data-row-switch><span class="grow">Emoji<span class="sub">${st.emoji ? 'Občas jeden smajlík.' : 'Žádné smajlíky.'}</span></span>${toggle('emoji', st.emoji, 'Emoji')}</div>
    </div>

    <span class="label section-label">Vzhled</span>
    <div class="card list mx">
      <div class="row-pad">${seg('theme', [{ value: 'system', label: 'Systém' }, { value: 'light', label: 'Světlý' }, { value: 'dark', label: 'Tmavý' }], st.theme, { slim: true, label: 'Motiv' })}</div>
      <div class="row tall" data-row-switch><span class="grow">Chromíkovy hlášky<span class="sub">Komentáře a rady v bublinách.</span></span>${toggle('chromik', st.chromik, 'Chromíkovy hlášky')}</div>
    </div>

    <span class="label section-label">Soukromí</span>
    <div class="card list mx">
      <button type="button" class="row" data-act="retention"><span class="grow">Uchovávat výsledky</span><span class="val">${RETENTION.find((r) => r.value === st.retention)?.label || '30 dní'}</span>${icon.chev()}</button>
      <div class="row tall" data-row-switch><span class="grow">Hlídat nedokončené chaty<span class="sub">Na Domů připomenu, když čekáš na odpověď.</span></span>${toggle('remind', st.remind, 'Hlídat nedokončené chaty')}</div>
      <button type="button" class="row danger" data-act="wipe"><span class="grow">Smazat historii</span></button>
    </div>

    <span class="label section-label">O appce</span>
    <div class="card list mx">
      <div class="row tall"><span class="grow">Engine<span class="sub">${es.mode === 'live' ? `Živá AI · ${es.model}` : es.offline ? 'Ukázkový režim · server neodpovídá' : 'Ukázkový režim · AI na serveru není nastavená'}</span></span><span class="engine-dot ${es.mode}"></span></div>
      <button type="button" class="row danger" data-act="reset"><span class="grow">Obnovit appku do začátku</span></button>
    </div>
    <p class="small center foot-note">Screenshoty se nikdy neukládají.<br>codepsat 1.0</p>`;
}

export const settings = {
  id: 'settings',
  render() {
    return html`<section class="screen sett">
      ${navBar({ left: 'back', title: 'Nastavení' })}
      <div class="scroll has-dock" data-body style="padding-bottom: calc(40px + var(--sab))">${settingsBody(store.get())}</div>
    </section>`;
  },
  mount(node) {
    const bodyEl = node.querySelector('[data-body]');
    const refresh = () => {
      const y = bodyEl.scrollTop;
      setHTML(bodyEl, settingsBody(store.get()));
      bodyEl.scrollTop = y;
      bindSegsNow();
    };
    let offSegs = () => {};
    const bindSegsNow = () => {
      offSegs();
      offSegs = bindSegs(bodyEl, (name, value) => {
        if (name === 'gender') { store.update((s) => { s.settings.gender = value; }); toast(value === 'f' ? 'Budu psát jako holka' : 'Budu psát jako kluk', { kind: 'plain' }); }
        if (name === 'theme') { store.update((s) => { s.settings.theme = value; }); applyTheme(); }
      });
    };
    bindSegsNow();
    const offSw = bindSwitches(bodyEl, (name, value) => {
      store.update((s) => { s.settings[name] = value; });
      if (name === 'diacritics' || name === 'emoji') setTimeout(refresh, 260);
    });
    const offAct = on(bodyEl, 'click', '[data-act]', async (e, b) => {
      const act = b.dataset.act;
      if (act === 'tone') {
        const v = await choose({ title: 'Výchozí tón', options: TONES.map((t) => ({ value: t.id, label: t.label })), current: store.get().settings.tone });
        if (v) { store.update((s) => { s.settings.tone = v; }); refresh(); }
      } else if (act === 'retention') {
        const v = await choose({ title: 'Uchovávat výsledky', options: RETENTION, current: store.get().settings.retention });
        if (v !== undefined) { store.update((s) => { s.settings.retention = Number(v); }); if (Number(v)) purgeHistory(); refresh(); }
      } else if (act === 'wipe') {
        const ok = await confirm({ title: 'Smazat historii?', text: 'Všechny výsledky z tohohle zařízení zmizí. Vrátit to nepůjde.', ok: 'Smazat', danger: true });
        if (ok) { store.update((s) => { s.history = []; }); toast('Historie smazána'); }
      } else if (act === 'reset') {
        const ok = await confirm({ title: 'Obnovit do začátku?', text: 'Smaže historii, nastavení, Plus i přihlášení v tomhle zařízení a pustí znovu úvod.', ok: 'Obnovit', danger: true });
        if (ok) { store.reset({ installSeen: store.get().installSeen }); applyTheme(); nav.root('onboarding'); }
      }
    });
    return () => { offSegs(); offSw(); offAct(); };
  },
};

