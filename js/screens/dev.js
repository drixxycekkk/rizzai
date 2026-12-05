// Skrytý vývojářský panel (Shift+D, #dev nebo 7× ťuknout na Chromíka na Domů).
import { html, on } from '../core/dom.js';
import { store } from '../core/store.js';
import { nav } from '../core/router.js';
import { FREE_PER_DAY } from '../core/model.js';
import { today } from '../core/store.js';
import { openSheet } from '../ui/sheet.js';
import { icon } from '../ui/icons.js';
import { seg, bindSegs, toggle, bindSwitches } from '../ui/parts.js';
import { toast } from '../ui/toast.js';
import { engineStatus } from '../engine/index.js';

let opened = false;

export async function openDev() {
  if (opened) return;
  opened = true;
  store.update((s) => { s.dev.unlocked = true; });
  const s = store.get();
  const st = engineStatus();
  await openSheet({
    label: 'Vývojářský panel',
    content: html`<div class="sheet-head"><span class="sheet-title">Vývojářský panel</span><button type="button" class="nav-btn icon-only" data-close aria-label="Zavřít">${icon.close()}</button></div>
      <div class="sheet-body dev">
        <p class="small">Server: ${st.offline ? 'neodpovídá' : 'běží'} · AI: ${st.ai ? st.model : 'vypnutá'}${st.reason ? `. ${st.reason}` : ''}</p>
        <span class="label">Engine</span>
        ${seg('engine', [{ value: 'auto', label: 'Auto' }, { value: 'demo', label: 'Ukázka' }], s.dev.engine, { slim: true, label: 'Engine' })}
        <span class="label">Ukázkový scénář</span>
        ${seg('scenario', ['auto', 'A', 'B', 'C', 'D', 'E'].map((v) => ({ value: v, label: v === 'auto' ? 'Auto' : v })), s.dev.scenario, { slim: true, label: 'Scénář' })}
        <p class="small">A běhání 74 % · B pizza 82 % · C ghosting 31 % · D víkend 88 % · E „jo dobrý“ 42 %</p>
        <div class="card list">
          <div class="row" data-row-switch><span class="grow">Další screenshot nepůjde přečíst</span>${toggle('failNext', s.dev.failNext, 'Simulovat chybu')}</div>
          <button type="button" class="row" data-act="spend"><span class="grow">Vyčerpat dnešní analýzu</span></button>
          <button type="button" class="row" data-act="refill"><span class="grow">Vrátit dnešní analýzu</span></button>
          <button type="button" class="row" data-act="friend"><span class="grow">Simulovat pozvaného kámoše</span></button>
          <button type="button" class="row" data-act="noplus"><span class="grow">Zrušit Plus hned</span></button>
          <button type="button" class="row" data-act="onb"><span class="grow">Znovu pustit úvod</span></button>
        </div>
      </div>`,
    mount(sheet, close) {
      const a = bindSegs(sheet, (name, value) => {
        store.update((x) => { x.dev[name] = value; });
        toast(name === 'engine' ? (value === 'demo' ? 'Vždy ukázkový režim' : 'Živá AI, když je') : `Scénář: ${value}`, { kind: 'plain' });
      });
      const b = bindSwitches(sheet, (name, value) => store.update((x) => { x.dev[name] = value; }));
      const c = on(sheet, 'click', '[data-act]', (e, btn) => {
        const act = btn.dataset.act;
        if (act === 'spend') { store.update((x) => { x.free = { day: today(), used: FREE_PER_DAY }; x.bonus = 0; x.bonusFull = 0; }); toast('Dnešní analýza vyčerpaná', { kind: 'plain' }); }
        if (act === 'refill') { store.update((x) => { x.free = { day: today(), used: 0 }; }); toast('Analýza vrácená'); }
        if (act === 'friend') { store.update((x) => { x.invite.joined += 1; x.invite.simulated = (x.invite.simulated || 0) + 1; }); toast(`Pozvaní: ${store.get().invite.joined}`); }
        if (act === 'noplus') { store.update((x) => { x.plan = null; }); toast('Plus zrušeno', { kind: 'plain' }); }
        if (act === 'onb') { close(); store.update((x) => { x.onboarded = false; }); nav.root('onboarding'); }
      });
      return () => { a(); b(); c(); };
    },
  });
  opened = false;
}
