// Nastavení: o co ti v kterém chatu jde (lib/cile.mjs). Vypadá to jako kousek chatu: bílá bublina = u koho, černá = kam to má dojít.
// Bílá je obyčejná nabídka telefonu: lidé, se kterými si psal naposledy, druhy chatů, a vlastní situace.
import { el, nbsp, writer, growing } from './ucet-psat.js';

// Na jedno klepnutí. Bez „ji“ a „ho“: kdo si s kým píše, tu nevíme.
const IDEAS = {
  rande: ['domluvit rande', 'získat číslo', 'slušně to ukončit'],
  obchod: ['prodat kurz za 4 990 Kč, odkaz v biu', 'domluvit schůzku', 'dostat zaplaceno'],
  rodina: ['uklidnit, že jsem v pořádku', 'usmířit se', 'vymluvit se z oběda'],
  kamarad: ['dostat zpátky půjčené peníze', 'přemluvit na hory', 'usmířit se'],
  prace: ['mít volné víkendy', 'posunout termín', 'dostat přidáno'],
  cizi: ['dostat zpátky peníze', 'mít to vyřízené do pátku'],
  jine: ['usmířit se', 'domluvit setkání', 'slušně to ukončit'],
  vlastni: ['prodat ho, 4 990 Kč, odkaz v biu', 'zjistit, kolik za to dají'],
};
const CHEVRON = '<svg viewBox="0 0 12 8" width="12" height="8" aria-hidden="true"><path d="M1.5 1.700 6 6.200l4.500-4.500" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export function goals({ post, why, sfx, live }) {
  const $ = (id) => document.getElementById(id);
  const say = (text) => { $('goal-state').textContent = nbsp(text); };
  let view = null;
  let pick = null; // u koho se zrovna píše: { key, komu, kde, k, chat | id | vlastni }

  const people = () => view.lide.map((p) => ({ key: `c${p.chat}`, chat: p.chat, komu: p.komu, kde: p.kde, k: p.k }));
  const kinds = () => view.druhy.filter((d) => !view.moje.some((m) => m.k === d.k)).map((d) => ({ key: `k${d.k}`, druh: d.k, komu: d.komu, kde: 'každý takový chat', k: d.k }));
  const OWN = { key: 'vlastni', vlastni: true, komu: 'Když…', kde: 'vlastní situace', v: 'Vlastní situace…', k: 'vlastni' };
  const all = () => [...people(), ...kinds(), OWN];

  /** Nová dvojice bublin. text = co v ní už má být (při úpravě a při přepnutí na někoho jiného, ať se rozepsané neztratí). */
  function compose(text = '', when = '') {
    const box = $('goal-new');
    const who = el('div', 'bub oni komu');
    const list = el('select');
    list.setAttribute('aria-label', 'U koho');
    const option = (x) => { const o = el('option', '', x.v || (x.kde && x.chat ? `${x.komu} (${x.kde})` : x.komu)); o.value = x.key; o.selected = x.key === pick.key; return o; };
    const group = (label, items) => { const g = el('optgroup'); g.label = label; g.append(...items.map(option)); return g; };
    if (!all().some((x) => x.key === pick.key)) list.append(option(pick)); // upravuje se cíl, který už existuje
    if (people().length) list.append(group('Lidé', people()));
    if (kinds().length) list.append(group('Druhy chatů', kinds()));
    list.append(option(OWN));
    list.addEventListener('change', () => {
      sfx.tick();
      pick = all().find((x) => x.key === list.value) || pick;
      compose(area.querySelector('textarea').value, situation?.value || '');
      $('goal-new').querySelector('select').focus({ preventScroll: true });
    });
    who.append(el('span', 'kdo', pick.komu), ...(pick.kde ? [el('small', '', pick.kde)] : []), list);
    who.insertAdjacentHTML('beforeend', CHEVRON);

    const situation = pick.vlastni ? growing('se někdo ptá na kurz', 'Když…', 90) : null;
    const ideas = IDEAS[pick.k] || IDEAS.jine;
    const area = writer('Kam to má dojít…', `O co ti jde: ${pick.komu}`, save, { copy: false, most: 240, ready: () => !situation || Boolean(situation.value.trim()) });
    const tips = el('div', 'tipy');
    tips.append(...ideas.map((t) => {
      const b = el('button', '', t);
      b.type = 'button';
      b.addEventListener('click', () => { sfx.tick(); area.fill(t); area.classList.remove('skok'); void area.offsetWidth; area.classList.add('skok'); });
      return b;
    }));
    box.replaceChildren(who);
    if (situation) {
      const bubble = el('div', 'psat situace');
      bubble.append(situation);
      situation.addEventListener('input', area.check);
      box.append(bubble);
    }
    box.append(area, tips);
    if (when && situation) { situation.value = when; situation.dispatchEvent(new Event('input')); }
    if (text) area.fill(text);
  }

  async function save(co) {
    const where = pick.id ? { id: pick.id } : pick.chat ? { chat: pick.chat } : pick.druh ? { k: pick.druh } : { kdyz: $('goal-new').querySelector('.situace textarea').value };
    const from = $('goal-new').querySelector('.psat:not(.situace)').getBoundingClientRect();
    const r = await post('api/cil', { ...where, co });
    if (!r.ok) {
      say(r.status === 404 ? 'U tohohle chatu nejde poznat, s kým byl. Podrž v něm tlačítko znovu.' : why(r, 'Teď se to nedá uložit.'));
      return false;
    }
    sfx.chime();
    live.mood('smich');
    const known = new Set(view.moje.map((m) => m.id + m.co));
    pick = null;
    render(r.data.cile);
    say('Mám to. Platí od další odpovědi.');
    fly(from, r.data.cile.moje.find((m) => !known.has(m.id + m.co)));
    return true;
  }

  /** Napsaný cíl dojede z bubliny na svoje místo v seznamu. */
  function fly(from, goal) {
    const to = goal && $('goal-list').querySelector(`[data-id="${CSS.escape(goal.id)}"] .ja`);
    if (!to?.animate) return;
    const at = to.getBoundingClientRect();
    to.animate([{ transform: `translate(${from.right - at.right}px, ${from.bottom - at.bottom}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    to.closest('.vzor').querySelector('.oni').animate([{ opacity: 0, transform: 'scale(0.8)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 160, fill: 'backwards', easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }

  function saved(m) {
    const box = el('div', 'vzor');
    box.dataset.id = m.id;
    const who = el('p', 'bub oni', m.komu);
    if (m.kde) who.append(' ', el('small', '', m.kde));
    const line = el('div', 'radek');
    const off = el('button', 'forget', 'Smazat');
    off.type = 'button';
    off.setAttribute('aria-label', `Smazat cíl: ${m.komu}, ${m.co}`);
    off.addEventListener('click', async () => {
      off.disabled = true;
      const r = await post('api/cil', { smazat: m.id });
      if (r.ok) { sfx.tick(); if (pick?.id === m.id) pick = null; render(r.data.cile); say('Smazáno. Tady už nikam nemíří.'); return; }
      off.disabled = false;
      say(why(r, 'Teď to smazat nejde.'));
    });
    const text = el('button', 'bub ja', nbsp(m.co));
    text.type = 'button';
    text.setAttribute('aria-label', `Upravit cíl: ${m.komu}, ${m.co}`);
    text.addEventListener('click', () => {
      sfx.tick();
      pick = { key: `m${m.id}`, id: m.id, komu: m.komu, kde: m.kde || '', k: m.k || 'jine' };
      compose(m.co);
      const area = $('goal-new').querySelector('.psat textarea');
      area.focus({ preventScroll: true });
      area.setSelectionRange(area.value.length, area.value.length);
      $('goals').scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
    line.append(off, text);
    box.append(who, line);
    return box;
  }

  /** v = { moje, lide, druhy } ze serveru, null = server to ještě neumí. */
  function render(v) {
    $('goals').hidden = !v;
    if (!v) return;
    view = v;
    const typed = $('goal-new').querySelector('.psat:not(.situace) textarea')?.value || '';
    if (!pick || !(pick.id ? v.moje.some((m) => m.id === pick.id) : all().some((x) => x.key === pick.key))) pick = all()[0];
    if (!typed || !$('goal-new').childElementCount || $('goal-new').querySelector('.jede')) compose();
    $('goal-list').hidden = !v.moje.length;
    $('goal-list').replaceChildren(el('p', 'chvile', 'Tohle už ví'), ...v.moje.map(saved));
  }
  return { render };
}
