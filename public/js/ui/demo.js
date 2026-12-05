// Štítek „Ukázka“ u výsledků z ukázkového režimu a vysvětlení po klepnutí.
import { html } from '../core/dom.js';
import { store } from '../core/store.js';
import { g } from '../core/model.js';
import { engineStatus } from '../engine/index.js';
import { icon } from './icons.js';
import { openSheet } from './sheet.js';

export const isDemo = (entry) => (entry?.engine || entry?.result?.engine) === 'demo';

export function demoChip(entry) {
  if (!isDemo(entry)) return '';
  return html`<button type="button" class="chip-demo" data-demo aria-label="Ukázkový výsledek. Co to znamená?">Ukázka</button>`;
}

export function openDemoInfo() {
  const st = engineStatus();
  const forced = store.get().dev.engine === 'demo';
  const why = forced
    ? 'Ve vývojářském panelu je zapnutý ukázkový režim.'
    : st.ai
      ? `AI je zapnutá, ale tenhle výsledek sis ${g('vyžádal', 'vyžádala')} jako ukázku.`
      : 'Appka teď běží bez AI, protože server není přihlášený ke Claude.';
  return openSheet({
    label: 'Ukázkový výsledek',
    content: html`<div class="sheet-head"><span class="sheet-title">Ukázkový výsledek</span><button type="button" class="nav-btn icon-only" data-close aria-label="Zavřít">${icon.close()}</button></div>
      <div class="sheet-body prose">
        <h4>Co to znamená</h4>
        <p>Tenhle výsledek nevznikl z tvého screenshotu. Je to předpřipravený chat, ať vidíš, jak appka funguje.</p>
        <h4>Proč</h4>
        <p>${why}</p>
        ${!st.ai && !forced ? html`<h4>Jak zapnout čtení screenshotů</h4>
          <p>Na počítači se serverem se přihlas příkazem <code>ant auth login</code> (nebo dej <code>ANTHROPIC_API_KEY</code> do souboru <code>.env</code>) a server restartuj. Postup je v README.</p>` : ''}
      </div>`,
  });
}
