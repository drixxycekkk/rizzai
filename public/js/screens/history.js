// Záložka Historie: výsledky po dnech, swipe doleva = smazat (s možností vrátit).
import { html, on, setHTML, animate, haptic } from '../core/dom.js';
import { store } from '../core/store.js';
import { nav } from '../core/router.js';
import { entryTitle, entryMood, when, dayGroup, removeEntry, addEntry, isUnlocked } from '../core/model.js';
import { chromik, chromikMini } from '../ui/chromik.js';
import { icon } from '../ui/icons.js';
import { onLongPress } from '../ui/parts.js';
import { choose, confirm } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { openEntry } from './home.js';

const ORDER = ['Dnes', 'Včera', 'Tento týden', 'Starší'];

function retentionNote(days) {
  if (!days) return 'Historii mažu při každém spuštění. Screenshoty neukládám vůbec.';
  return `Výsledky mažu po ${days} dnech. Screenshoty neukládám vůbec.`;
}

function countLabel(s) {
  const n = s.history.length;
  return n ? `${n} ${n === 1 ? 'výsledek' : n < 5 ? 'výsledky' : 'výsledků'}` : 'Tvoje chaty';
}

function listHTML(s) {
  if (!s.history.length) {
    return html`<div class="empty">
      ${chromik('premysli', { size: 96, float: true })}
      <h2 class="display h-xs">Zatím nic</h2>
      <p class="lead">Hoď sem první screenshot a já ti řeknu, co odepsat.</p>
      <button type="button" class="btn sm" data-act="new" style="max-width:220px"><span class="btn-label">Nový chat</span></button>
    </div>`;
  }
  const groups = {};
  s.history.forEach((e) => { (groups[dayGroup(e.updatedAt || e.createdAt)] ||= []).push(e); });
  return html`${ORDER.filter((g) => groups[g]).map((g) => html`
    <span class="label section-label">${g}</span>
    <div class="card list mx">
      ${groups[g].map((e) => html`<div class="swipe" data-id="${e.id}">
        <button type="button" class="swipe-del" data-del="${e.id}" aria-label="Smazat">${icon.trash()}<span>Smazat</span></button>
        <button type="button" class="row tall swipe-row" data-entry="${e.id}">
          ${chromikMini(entryMood(e), 36)}
          <span class="grow">
            <span class="r-title">${entryTitle(e)}${!isUnlocked(e) ? html` <span class="lock-inline">${icon.lock()}</span>` : ''}</span>
            <span class="sub">${e.result?.lastMessage ? `„${e.result.lastMessage}“` : ''}</span>
            <span class="r-meta"><span class="chip-platform">${e.result?.platform || 'Chat'}</span>${e.rounds?.length ? html`<span class="chip-platform">${e.rounds.length + 1}. kolo</span>` : ''}</span>
          </span>
          <span class="val small">${when(e.updatedAt || e.createdAt)}</span>
        </button>
      </div>`)}
    </div>`)}
    <p class="small center hist-note">${retentionNote(s.settings.retention)}</p>
    <div class="hist-clear"><button type="button" class="link-btn danger" data-act="clear">${icon.trash()}<span>Smazat celou historii</span></button></div>`;
}

export const history = {
  id: 'history',
  tab: 'history',
  render() {
    const s = store.get();
    return html`<section class="screen hist">
      <header class="tab-head">
        <div><span class="label" data-count>${countLabel(s)}</span><h1 class="display h-lg">Historie</h1></div>
      </header>
      <div class="scroll has-tabbar" data-list>${listHTML(s)}</div>
    </section>`;
  },
  mount(node) {
    const list = node.querySelector('[data-list]');
    let openRow = null;
    const refresh = () => {
      setHTML(list, listHTML(store.get()));
      node.querySelector('[data-count]').textContent = countLabel(store.get());
    };

    // červené „Smazat“ je vidět jen při tažení (řádek je jinak průsvitné sklo)
    const hideDel = (row) => setTimeout(() => { if (row !== openRow && row !== drag?.row) row.parentElement?.classList.remove('reveal'); }, 360);
    const closeOpen = (except) => {
      if (openRow && openRow !== except) {
        const row = openRow;
        row.style.transition = 'transform 0.3s var(--e-ios)';
        row.style.transform = '';
        openRow = null;
        hideDel(row);
      }
    };

    const del = async (id) => {
      const s = store.get();
      const idx = s.history.findIndex((e) => e.id === id);
      const entry = s.history[idx];
      if (!entry) return;
      const wrap = list.querySelector(`.swipe[data-id="${id}"]`);
      if (wrap) {
        await animate(wrap, [{ height: `${wrap.offsetHeight}px`, opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 280, easing: 'cubic-bezier(0.32,0.72,0,1)' });
      }
      removeEntry(id);
      openRow = null;
      refresh();
      toast('Smazáno', {
        kind: 'plain',
        action: {
          label: 'Vrátit',
          onClick: () => {
            addEntry(entry);
            store.update((x) => { x.history.sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt)); });
            refresh();
          },
        },
      });
    };

    // swipe doleva
    let drag = null;
    const down = (e) => {
      const row = e.target.closest('.swipe-row');
      if (!row || e.button !== 0) return;
      drag = { row, x0: e.clientX, y0: e.clientY, dx: 0, base: row === openRow ? -92 : 0, active: false, scale: row.getBoundingClientRect().width / row.offsetWidth || 1 };
    };
    const move = (e) => {
      if (!drag) return;
      const dx = (e.clientX - drag.x0) / drag.scale;
      const dy = (e.clientY - drag.y0) / drag.scale;
      if (!drag.active) {
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.3) { drag.active = true; closeOpen(drag.row); drag.row.setPointerCapture(e.pointerId); drag.row.parentElement.classList.add('reveal'); }
        else if (Math.abs(dy) > 10) { drag = null; return; }
        else return;
      }
      drag.dx = dx;
      const x = Math.min(0, Math.max(-140, drag.base + dx));
      drag.row.style.transition = 'none';
      drag.row.style.transform = `translateX(${x}px)`;
    };
    const up = () => {
      if (!drag) return;
      const { row, active, base, dx } = drag;
      drag = null;
      if (!active) return;
      row.dataset.swiped = '1';
      setTimeout(() => { delete row.dataset.swiped; }, 60);
      const x = base + dx;
      row.style.transition = 'transform 0.35s var(--e-ios)';
      if (x < -120) { haptic(12); del(row.dataset.entry); return; }
      if (x < -46) { row.style.transform = 'translateX(-92px)'; openRow = row; haptic(6); } else { row.style.transform = ''; if (openRow === row) openRow = null; hideDel(row); }
    };
    list.addEventListener('pointerdown', down);
    list.addEventListener('pointermove', move);
    list.addEventListener('pointerup', up);
    list.addEventListener('pointercancel', up);

    const offClick = on(node, 'click', '[data-entry], [data-del], [data-act]', async (e, b) => {
      if (b.dataset.del) { del(b.dataset.del); return; }
      if (b.dataset.entry) {
        if (b.dataset.swiped) return;
        if (openRow) { closeOpen(); return; }
        openEntry(store.get().history.find((x) => x.id === b.dataset.entry));
        return;
      }
      if (b.dataset.act === 'new') nav.push('composer', { mode: 'replies' });
      if (b.dataset.act === 'clear') {
        const ok = await confirm({ title: 'Smazat celou historii?', text: 'Všechny výsledky z tohohle zařízení zmizí. Vrátit to nepůjde.', ok: 'Smazat vše', danger: true });
        if (ok) { store.update((s) => { s.history = []; }); nav.root('history'); toast('Historie je prázdná'); }
      }
    });

    const offLong = onLongPress(list, '.swipe-row', async (e, row) => {
      const id = row.dataset.entry;
      const v = await choose({ title: 'Výsledek', options: [{ value: 'open', label: 'Otevřít' }, { value: 'del', label: 'Smazat', danger: true }] });
      if (v === 'open') openEntry(store.get().history.find((x) => x.id === id));
      if (v === 'del') del(id);
    });

    return () => {
      offClick(); offLong();
      list.removeEventListener('pointerdown', down);
      list.removeEventListener('pointermove', move);
      list.removeEventListener('pointerup', up);
      list.removeEventListener('pointercancel', up);
    };
  },
  resume(node) {
    setHTML(node.querySelector('[data-list]'), listHTML(store.get()));
    node.querySelector('[data-count]').textContent = countLabel(store.get());
  },
};
