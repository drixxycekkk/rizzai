// Přehled pro majitele. Data dává /api/admin, přihlášení drží cookie, na kterou stránka sama nevidí.
const $ = (id) => document.getElementById(id);
const num = (n) => Number(n).toLocaleString('cs-CZ');
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const day = (d, long) => new Date(`${d}T12:00:00`).toLocaleDateString('cs-CZ', long ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'numeric' }).replace(/\. /g, '.\u00a0');
const lidi = (n) => (n === 1 ? 'člověk' : n >= 2 && n <= 4 ? 'lidé' : 'lidí');

let data = null;
let days = 30;
let key = 'odpovedi';

const STOPS = {
  missing: ['Přehled ještě nemá heslo', 'Stačí ho jednou nastavit.', ['Otevři Railway a v projektu záložku Variables.', 'Přidej proměnnou CODEPSAT_ADMIN_PASSWORD a vymysli si heslo aspoň o 12 znacích.', 'Ulož to a počkej asi minutu, než se web znovu spustí.']],
  short: ['Heslo je moc krátké', 'Přehled se zapne, až bude mít aspoň 12 znaků.', ['Otevři Railway a v projektu záložku Variables.', 'Uprav CODEPSAT_ADMIN_PASSWORD na delší heslo a ulož ho.']],
  schema: ['Databáze ještě neumí čísla', 'Chybí jí nová tabulka. Nic se tím nesmaže a trvá to minutu.', ['Otevři Supabase a v něm SQL Editor.', 'Vlož celý soubor supabase/schema.sql a dej Run.']],
  storage: ['Databáze neodpovídá', 'Zkus to za chvilku znovu. Když to nepomůže, podívej se do Supabase, jestli projekt běží.', []],
  offline: ['Nejde se připojit', 'Zkontroluj internet a zkus to znovu.', []],
};

function show(id) { for (const x of ['login', 'stop', 'board']) $(x).hidden = x !== id; $('out').hidden = id !== 'board'; }

async function load() {
  $('board').classList.add('busy');
  let res = null;
  let body = null;
  try { res = await fetch(`api/admin?days=${days}`, { cache: 'no-store' }); body = await res.json(); } catch { /* bez připojení */ }
  $('board').classList.remove('busy');
  if (res?.ok) { data = body; draw(); show('board'); return; }
  if (body?.code === 'login') { show('login'); $('pass').focus(); return; }
  const [h, p, steps] = STOPS[body?.code] || STOPS.offline;
  $('stop-h').textContent = h;
  $('stop-p').textContent = p;
  $('stop-steps').replaceChildren(...steps.map((s) => el('li', '', s)));
  show('stop');
}

function tile(label, big, sub, main) {
  const d = el('div', main ? 'main' : '');
  d.append(el('dt', '', label), el('dd', 'big', big), el('dd', 'sub', sub));
  return d;
}
/** Řádek s pruhem. share = jak dlouhý je pruh (0 až 1). */
function bar(label, value, extra, share) {
  const li = el('li');
  const b = el('b', '', value);
  if (extra) b.append(el('span', '', ` ${extra}`));
  const i = el('i');
  i.style.setProperty('--w', `${Math.max(share > 0 ? 1.5 : 0, share * 100)}%`);
  li.append(el('span', '', label), b, i);
  return li;
}
const money = (n, currency, digits) => new Intl.NumberFormat('cs-CZ', { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);

function draw() {
  const { people, path, whom, fit, back, invites, cost } = data;
  for (const b of $('range').children) b.setAttribute('aria-pressed', String(Number(b.dataset.days) === days));
  // čísla z webu se sbírají až od nasazení přehledu: ať nuly předtím nematou
  const late = data.since && data.since > data.list[0].d;
  $('since').hidden = !late;
  if (late) $('since').textContent = `Návštěvy a odpovědi počítáme od ${day(data.since)}\u00a0a starší dny proto ukazují nulu.`;

  const m = data.money;
  $('tiles').replaceChildren(
    tile('Používá to', num(people.aktivni), `${people.aktivni === 1 ? 'člověk' : lidi(people.aktivni)} za posledních 7 dní. Celkem to zkusilo ${num(people.celkem)}.`, true),
    tile('Odpovědi', num(data.replies), `za ${data.days} dní, plus ${num(data.tries)} na zkoušku na webu`),
    tile('Platí', num(people.plati), people.dluh ? `z toho ${num(people.dluh)} neprošla poslední platba` : people.celkem ? `${pct(people.plati, people.celkem)} % všech, kdo to zkusili` : 'zatím nikdo'),
    tile('Z předplatného', m?.monthly === null || !m ? '–' : money(m.monthly, m.currency, 0), !m ? 'Stripe teď neodpovídá.' : `měsíčně při ceně ${m.label}, bez slev a poplatků${m.test ? '. Stripe je ve zkušebním režimu.' : '.'}`),
  );

  chart();
  $('rows').replaceChildren(...[...data.list].reverse().map((x) => { const tr = el('tr'); tr.append(el('td', '', day(x.d)), el('td', '', num(x.odpovedi)), el('td', '', num(x.nove)), el('td', '', num(x.navstevy))); return tr; }));

  const top = Math.max(1, ...path.map((x) => x.n));
  $('path').replaceChildren(...path.map((x, i) => bar(x.label, num(x.n), i && path[i - 1].n >= x.n && path[i - 1].n ? `· ${pct(x.n, path[i - 1].n)} %` : '', x.n / top)));
  const all = whom.reduce((a, x) => a + x.n, 0);
  $('whom').replaceChildren(...(whom.length ? whom.map((x) => bar(x.label, `${pct(x.n, all)} %`, `· ${num(x.n)}`, x.n / whom[0].n)) : [el('li', '', 'Zatím žádné odpovědi.')]));

  const known = fit.sent + fit.edited + fit.own;
  $('fit').replaceChildren(...[['Poslali beze změny', fit.sent], ['Upravili si ho', fit.edited], ['Napsali něco jiného', fit.own]].map(([l, n]) => bar(l, `${pct(n, known)} %`, `· ${num(n)}`, known ? n / known : 0)));
  $('fit-note').textContent = known ? `Víme to u ${num(known)} návrhů. Pozná se to, jen když člověk podrží tlačítko ve stejném chatu znovu a má zapnuté učení.` : 'Zatím to nevíme u žádného návrhu. Pozná se to, až někdo podrží tlačítko ve stejném chatu znovu.';

  const facts = [
    ['Vrátili se po týdnu', back.z ? `${pct(back.zpet, back.z)} % z ${num(back.z)}` : 'zatím nevíme'],
    ['Průměrná rychlost odpovědi', data.speed === null ? '–' : `${(data.speed / 1000).toLocaleString('cs-CZ', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} s`],
    ['Chyby', data.failed ? `${num(data.failed)}${data.replies ? ` · ${((100 * data.failed) / (data.failed + data.replies)).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} %` : ''}` : 'žádné'],
    ['Cena umělé inteligence (odhad)', cost.usd === null ? `${num(cost.tokens)} tokenů` : money(cost.usd, 'USD', 2)],
    ['…na jednu odpověď', cost.perReply === null ? '–' : money(cost.perReply, 'USD', 4)],
    ['Otevřeli platbu', num(data.checkouts)],
    ['Přišli na pozvánku', `${num(invites.prislo)}${invites.prislo ? `, odměněno ${num(invites.odmeneno)}` : ''}`],
  ];
  $('facts').replaceChildren(...facts.map(([t, v]) => { const d = el('div'); d.append(el('dt', '', t), el('dd', '', v)); return d; }));
  $('errors').hidden = !data.errors.length;
  const WHY = { timeout: 'AI psala moc dlouho', databaze: 'databáze neodpověděla', stripe: 'nešla otevřít platba', auth: 'klíč k AI neplatí', rate_limit: 'moc požadavků na AI', refusal: 'AI chat odmítla', network: 'AI nejde dosáhnout', api: 'chyba na straně AI', bad_request: 'AI nevzala požadavek (nebo došel kredit)', truncated: 'odpověď se nevešla', bad_json: 'AI vrátila nesmysl' };
  $('errs').replaceChildren(...data.errors.map((e) => { const li = el('li'); li.append(el('span', '', WHY[e.code] || e.code), el('span', '', new Date(e.at).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }))); return li; }));
}

// ---------- sloupce po dnech ----------
const svg = (tag, attrs, text) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text !== undefined) e.textContent = text; return e; };
/** Hezké číslo nad maximem, ať mají čáry kulaté hodnoty. */
function ceil(max) {
  if (max <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 5, 8, 10].map((x) => x * p).find((x) => x >= max);
}
function chart() {
  for (const b of $('series').children) b.setAttribute('aria-pressed', String(b.dataset.key === key));
  const name = [...$('series').children].find((b) => b.dataset.key === key).textContent;
  const list = data.list;
  const total = list.reduce((a, x) => a + x[key], 0);
  const say = (x) => { $('read').replaceChildren(x ? `${num(x[key])} ` : `${num(total)} `, el('span', '', x ? day(x.d, true) : `celkem za ${list.length} dní`)); };
  say(null);
  if (!total) { $('chart').replaceChildren(el('p', 'empty', 'V tomhle období zatím nic.')); return; }
  const W = Math.max(280, $('chart').clientWidth);
  const H = matchMedia('(min-width: 920px)').matches ? 280 : 220;
  const max = ceil(Math.max(...list.map((x) => x[key])));
  const left = num(max).length * 7.5 + 10;
  const bottom = H - 26;
  const step = (W - left) / list.length;
  const y = (v) => bottom - (v / max) * (bottom - 12);
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${name} po dnech, celkem ${num(total)}. Čísla jsou v tabulce pod grafem.` });
  for (const v of [0, max / 2, max]) {
    s.append(svg('line', { class: 'grid', x1: left, x2: W, y1: y(v), y2: y(v) }), svg('text', { x: left - 10, y: y(v) + 4, 'text-anchor': 'end' }, num(v)));
  }
  const bw = Math.min(26, Math.max(2, step - Math.max(2, step * 0.28)));
  const every = Math.ceil(list.length / Math.max(3, Math.floor((W - left) / 64)));
  list.forEach((x, i) => {
    const g = svg('g', {});
    const cx = left + step * (i + 0.5);
    const top = y(x[key]);
    const r = Math.min(4, bw / 2, bottom - top);
    if (x[key]) g.append(svg('path', { class: 'col', d: `M${cx - bw / 2} ${bottom}V${top + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${bottom}z` }));
    g.append(svg('rect', { class: 'hit', x: left + step * i, y: 0, width: step, height: bottom }));
    g.addEventListener('pointerenter', () => { s.querySelector('.on')?.classList.remove('on'); g.classList.add('on'); say(x); });
    s.append(g);
    if ((list.length - 1 - i) % every === 0) s.append(svg('text', { x: Math.min(cx, W - 14), y: H - 6, 'text-anchor': 'middle' }, day(x.d)));
  });
  s.addEventListener('pointerleave', () => { s.querySelector('.on')?.classList.remove('on'); say(null); });
  $('chart').replaceChildren(s);
}

$('range').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { days = Number(b.dataset.days); load(); } });
$('series').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { key = b.dataset.key; chart(); } });
$('reload').addEventListener('click', load);
let wide = 0;
new ResizeObserver(() => { const w = $('chart').clientWidth; if (data && w && w !== wide) { wide = w; chart(); } }).observe($('chart'));

$('login').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('enter').disabled = true;
  $('login-bad').hidden = true;
  let code = 'offline';
  try {
    const r = await fetch('api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('pass').value }) });
    code = r.ok ? null : (await r.json()).code;
  } catch { /* bez připojení */ }
  $('enter').disabled = false;
  if (!code) { $('pass').value = ''; load(); return; }
  $('login-bad').textContent = { bad_password: 'Tohle heslo nesedí.', too_many: 'Moc pokusů. Zkus to znovu za čtvrt hodiny.' }[code] || 'Nejde se připojit. Zkus to znovu.';
  $('login-bad').hidden = false;
  $('pass').select();
});
$('out').addEventListener('click', async () => { await fetch('api/admin/logout', { method: 'POST' }).catch(() => {}); data = null; show('login'); });
load();
