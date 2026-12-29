// Přehled pro majitele. Data dává /api/admin, přihlášení drží cookie, na kterou stránka sama nevidí.
const $ = (id) => document.getElementById(id);
const num = (n) => Number(n).toLocaleString('cs-CZ');
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const day = (d, long) => new Date(`${d}T12:00:00`).toLocaleDateString('cs-CZ', long ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'numeric' }).replace(/\. /g, '.\u00a0');
const lidi = (n) => (n === 1 ? 'člověk' : n >= 2 && n <= 4 ? 'lidé' : 'lidí');

let tab = 'data';
let data = null;
let days = 30;
let key = 'odpovedi';

const STOPS = {
  missing: ['Přehled ještě nemá heslo', 'Stačí ho jednou nastavit.', ['Otevři Railway a v projektu záložku Variables.', 'Přidej proměnnou CODEPSAT_ADMIN_PASSWORD a vymysli si heslo aspoň o 12 znacích.', 'Ulož to a počkej asi minutu, než se web znovu spustí.']],
  short: ['Heslo je moc krátké', 'Přehled se zapne, až bude mít aspoň 12 znaků.', ['Otevři Railway a v projektu záložku Variables.', 'Uprav CODEPSAT_ADMIN_PASSWORD na delší heslo a ulož ho.']],
  schema: ['Databáze potřebuje aktualizaci', 'Chybí jí poslední verze. Nic se tím nesmaže a trvá to minutu.', ['Otevři Supabase a v něm SQL Editor.', 'Vlož celý soubor supabase/schema.sql a dej Run.']],
  storage: ['Databáze neodpovídá', 'Zkus to za chvilku znovu. Když to nepomůže, podívej se do Supabase, jestli projekt běží.', []],
  offline: ['Nejde se připojit', 'Zkontroluj internet a zkus to znovu.', []],
};

function show(id) { for (const x of ['login', 'stop', 'board']) $(x).hidden = x !== id; $('out').hidden = id !== 'board'; }

/** Otevře záložku a načte, co na ní je. */
function load() {
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
  return tab === 'data' ? talks() : numbers();
}
/** Přihlášení chybí nebo něco nejde: ukáže, co s tím. */
function trouble(code) {
  if (code === 'login') { show('login'); $('pass').focus(); return; }
  const [h, p, steps] = STOPS[code] || STOPS.offline;
  $('stop-h').textContent = h;
  $('stop-p').textContent = p;
  $('stop-steps').replaceChildren(...steps.map((s) => el('li', '', s)));
  show('stop');
}
function reveal() { show('board'); $('data').hidden = tab !== 'data'; $('cisla').hidden = tab !== 'cisla'; }

// ---------- data ----------
let asked = 0;
let next = null;
const when = (t) => new Date(t).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(/\. /g, '.\u00a0');
const filters = () => { const q = new URLSearchParams(); for (const k of ['q', 'whom', 'outcome', 'app']) { const v = $(`f-${k}`).value.trim(); if (v) q.set(k, v); } return q; };
const fill = (id, list) => { const s = $(id); for (const x of list) if (![...s.options].some((o) => o.value === x.id)) s.add(new Option(x.label, x.id)); };
const plural = (n, one, few, many) => `${num(n)} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;

const nameOf = (r) => r.name || `Člověk ${r.person.slice(0, 4)}`;
/** Tlačítko, kterým jde telefon pojmenovat. id = kterákoliv jeho konverzace, done = co se má načíst znovu. */
function naming(r, done) {
  const b = el('button', '', r.name ? 'Přejmenovat' : 'Pojmenovat');
  b.type = 'button';
  b.addEventListener('click', () => {
    const form = el('form'); const name = el('input'); const go = el('button', '', 'Uložit');
    name.placeholder = 'Čí je to telefon?'; name.maxLength = 40; name.value = r.name || ''; name.setAttribute('aria-label', 'Jméno člověka, kterému telefon patří');
    form.append(name, go);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      go.disabled = true;
      const ok = await fetch(`/api/admin/data/${r.id}/clovek`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.value }) }).then((x) => x.ok, () => false);
      if (ok) done(); else { go.disabled = false; go.textContent = 'Znovu'; }
    });
    b.replaceWith(form); name.focus();
  });
  return b;
}
/** Kdo psal a z jakého zařízení. Jméno telefonu dává majitel sám, server ho nezná. */
function owner(r) {
  const box = el('div', 'who');
  box.append(el('span', '', [nameOf(r), r.device].filter(Boolean).join(' · ')), naming(r, () => talks()));
  return box;
}
const KINDS = { email: 'E\u2011mail', kamarad: 'Chat kamaráda', profil: 'Profil na seznamce', jine: 'Jiná obrazovka' };

function talk(r) {
  const li = el('li');
  const meta = el('div', 'meta');
  const known = [r.who, KINDS[r.kind]].filter(Boolean);
  const head = el('div', '', `${[...known, known.length && r.whom === 'Nepoznáno' ? null : r.whom, r.app].filter(Boolean).join(' · ')} `);
  head.append(el('span', '', when(r.at)));
  const del = el('button', '', 'Smazat');
  del.type = 'button';
  del.addEventListener('click', async () => {
    if (!del.classList.contains('sure')) { del.classList.add('sure'); del.textContent = 'Opravdu smazat?'; setTimeout(() => { del.classList.remove('sure'); del.textContent = 'Smazat'; }, 4000); return; }
    del.disabled = true;
    const ok = await fetch(`/api/admin/data/${r.id}`, { method: 'DELETE' }).then((x) => x.ok, () => false);
    if (ok) li.remove(); else { del.disabled = false; del.textContent = 'Nešlo to, zkus znovu'; }
  });
  meta.append(head, del);
  const body = el('div', 'body');
  const lines = el('div', 'lines');
  for (const m of r.messages) { const p = el('p', m.from); p.append(el('span', 'sr-only', m.from === 'me' ? 'Uživatel: ' : 'Protějšek: '), m.text); lines.append(p); }
  if (!r.messages.length) lines.append(el('p', 'nothing', 'Zprávy na obrazovce nebyly.'));
  const dl = el('dl', 'result');
  const row = (t, d, cls = '') => { const x = el('div'); x.append(el('dt', '', t), el('dd', cls, d)); dl.append(x); };
  row('blynkr navrhl', r.reply || '–', 'ours');
  if (r.outcome === 'sent') row('Uživatel poslal', 'Přesně tohle');
  else if (r.outcome === 'again') row('Uživatel chtěl jiný návrh', r.sent ? `Nakonec poslal: ${r.sent}` : 'Podržel tlačítko znovu a návrh neposlal');
  else if (r.sent) row(r.outcome === 'edited' ? 'Uživatel si to upravil' : 'Uživatel napsal něco jiného', r.sent);
  else if (!['email', 'kamarad', 'profil', 'jine'].includes(r.kind)) row('Uživatel poslal', 'Zatím nevíme. Pozná se to z dalšího podržení ve stejném chatu.');
  if (r.why) row('Jak AI chat pochopila', r.why);
  if (r.goal) row('O co uživateli jde', r.goal);
  body.append(lines, dl);
  if (r.picture) {
    const a = el('a', 'snimek'); const img = el('img');
    a.href = r.picture; a.target = '_blank'; a.rel = 'noopener';
    img.loading = 'lazy'; img.alt = 'Snímek obrazovky, otevře se ve větším'; img.src = r.picture;
    img.addEventListener('error', () => { body.classList.remove('se-snimkem'); a.remove(); });
    a.append(img); body.append(a); body.classList.add('se-snimkem');
  }
  li.append(meta, owner(r), body);
  return li;
}

async function talks(more) {
  const mine = ++asked; // rychlé psaní do hledání: platí jen poslední odpověď
  const q = filters();
  $('get-csv').href = `/api/admin/data.csv?${q}`;
  $('get-jsonl').href = `/api/admin/data.jsonl?${q}`;
  if (more) q.set('before', next);
  $('board').classList.add('busy');
  let res = null;
  let d = null;
  try { res = await fetch(`/api/admin/data?${q}`, { cache: 'no-store' }); d = await res.json(); } catch { /* bez připojení */ }
  if (mine !== asked || tab !== 'data') return;
  $('board').classList.remove('busy');
  if (!res?.ok) { trouble(d?.code); return; }
  fill('f-whom', d.whom); fill('f-outcome', d.outcomes); fill('f-app', d.apps);
  $('d-sum').textContent = d.total ? `Uložených konverzací: ${num(d.total)} od ${plural(d.people, 'člověka', 'lidí', 'lidí')}. První je z ${day(d.since.slice(0, 10))}` : 'Zatím tu nic není. První konverzace přibude, jakmile někdo se zkratkou odepíše na chat.';
  const notes = [
    d.trouble && `Poslední snímek se nepovedlo uložit (${d.trouble}). Text konverzace zůstal.`,
    d.old && 'Databáze je starší a část údajů zahazuje. V Supabase spusť znovu celý soubor supabase/schema.sql.',
  ].filter(Boolean);
  $('d-warn').textContent = notes.join(' ');
  $('d-warn').hidden = !notes.length;
  $('d-found').textContent = [...filters()].length ? `Nalezeno: ${num(d.found)}` : 'Od nejnovější';
  next = d.next;
  $('more').hidden = !next;
  const list = d.rows.map(talk);
  if (more) { $('talks').append(...list); list[0]?.scrollIntoView({ block: 'nearest' }); } else $('talks').replaceChildren(...(list.length ? list : [el('li', 'none', d.total ? 'Tomuhle výběru nic neodpovídá.' : 'Žádné konverzace')]));
  reveal();
}
let typing = 0;
$('find').addEventListener('input', (e) => { clearTimeout(typing); typing = setTimeout(() => talks(), e.target.id === 'f-q' ? 350 : 0); });
$('find').addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(typing); talks(); });
$('more').addEventListener('click', () => talks(true));
$('tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && b.dataset.tab !== tab) { tab = b.dataset.tab; load(); } });

// ---------- čísla ----------
async function numbers() {
  $('board').classList.add('busy');
  let res = null;
  let body = null;
  try { res = await fetch(`api/admin?days=${days}`, { cache: 'no-store' }); body = await res.json(); } catch { /* bez připojení */ }
  if (tab !== 'cisla') return;
  $('board').classList.remove('busy');
  if (res?.ok) { data = body; reveal(); draw(); folks(); return; }
  trouble(body?.code);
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
/** claude-sonnet-5-6 → Sonnet 5.6 */
const modelName = (m) => { const [name, ...v] = String(m || '').replace('claude-', '').split('-'); return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${v.slice(0, 2).join('.')}`.trim(); };
const sec = (ms) => `${(ms / 1000).toLocaleString('cs-CZ', { maximumFractionDigits: 1, minimumFractionDigits: 1 })}\u00a0s`;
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

  const again = fit.again || 0; // starší databáze to ještě nepočítá
  const known = fit.sent + fit.edited + fit.own + again;
  $('fit').replaceChildren(...[['Poslali beze změny', fit.sent], ['Upravili si ho', fit.edited], ['Napsali něco jiného', fit.own], ['Chtěli jiný návrh', again]].map(([l, n]) => bar(l, `${pct(n, known)} %`, `· ${num(n)}`, known ? n / known : 0)));
  $('fit-note').textContent = known ? `Víme to u ${num(known)} návrhů. Pozná se to, jen když člověk podrží tlačítko ve stejném chatu znovu a má zapnuté učení.` : 'Zatím to nevíme u žádného návrhu. Pozná se to, až někdo podrží tlačítko ve stejném chatu znovu.';

  // kolikrát ochrana proti zneužití někoho zastavila; v Railway jdou limity zvednout (CODEPSAT_DAILY_CAP, CODEPSAT_PER_IP…)
  const limitsText = (l) => {
    const parts = l ? [['denní strop', l.den], ['hodinový strop', l.hodina], ['moc z jedné sítě', l.sit], ['předplatitel nad denní limit', l.predplatne], ['nastavení', l.nastaveni]].filter(([, x]) => x) : [];
    return parts.length ? parts.map(([t, x]) => `${t} ${num(x)}×`).join(', ') : 'nikoho';
  };
  const learnText = (l) => {
    const parts = l ? [['uloženo', l.ok], ['z toho nejisté, kdo co psal', l.sides], ['citlivé, neuložené', l.private], ['uložené bez učení', l.none], ['nepovedlo se', l.failed]].filter(([, x]) => x) : [];
    return parts.length ? parts.map(([t, x]) => `${t} ${num(x)}×`).join(', ') : 'zatím nic';
  };
  const bookText = (l) => {
    const parts = l ? [['zapsáno', l.written], ['stejný člověk ve víc appkách', l.linked], ['pomohl u odpovědi', l.used], ['nesedl a psalo se znovu', l.wrong], ['nepovedlo se', l.failed]].filter(([, x]) => x) : [];
    return parts.length ? parts.map(([t, x]) => `${t} ${num(x)}×`).join(', ') : 'zatím nic';
  };
  const KURZ = 22; // přibližně korun za dolar, jen aby šla cena číst v korunách
  const kc = (usd) => { const k = usd * KURZ; return k < 1 ? `${(k * 100).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })}\u00a0hal` : `${k.toLocaleString('cs-CZ', { maximumFractionDigits: 2 })}\u00a0Kč`; };
  const facts = [
    ['Vrátili se po týdnu', back.z ? `${pct(back.zpet, back.z)} % z ${num(back.z)}` : 'zatím nevíme'],
    ['Odpovědi teď píše', cost.model ? modelName(cost.model) : '–'],
    ['Průměrná rychlost odpovědi', data.speed === null ? '–' : sec(data.speed)],
    ['…nahrání, příprava, snímek', data.nahrani === null || data.nahrani === undefined ? 'zatím nevíme' : `${num(data.nahrani)}\u00a0ms · ${num(data.priprava)}\u00a0ms · ${num(data.kb)}\u00a0kB`],
    ['…v telefonu: čekání na snímek, příprava', !data.stopky ? 'zatím nevíme' : `${num(data.cekani)}\u00a0ms · ${num(data.telefon)}\u00a0ms · iOS čekal ${num(data.cekalo || 0)}× z\u00a0${num(data.stopky)}`],
    ['Podržení bez nového snímku', `${num(data.znovu || 0)}×, z\u00a0toho ${num(data.znovu_jinde || 0)}× šlo nejspíš o\u00a0jiný chat`],
    ['…podle nastaveného modelu', data.models?.length ? data.models.map((m) => `${modelName(m.model)}: ${sec(m.ms)} (${num(m.n)}×)`).join(', ') : 'zatím nevíme'],
    ...(data.spare ? [['Zaskočil záložní model', `${num(data.spare)}×`]] : []),
    ['Chyby', data.failed ? `${num(data.failed)}${data.replies ? ` · ${((100 * data.failed) / (data.failed + data.replies)).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} %` : ''}` : 'žádné'],
    ['Cena umělé inteligence (odhad)', cost.usd === null ? `${num(cost.tokens)} tokenů` : `${kc(cost.usd)} (${money(cost.usd, 'USD', 2)})`],
    ['…na jednu odpověď (průměr za období)', cost.perReply === null ? '–' : kc(cost.perReply)],
    ['Posledních pár odpovědí', cost.recent?.length ? cost.recent.slice(0, 5).map((x) => { const also = x.models.filter((m) => m !== cost.model && !m.includes('haiku')); return `${kc(x.usd)}${also.length ? ` (i ${also.map(modelName).join(' a ')})` : ''}`; }).join(', ') : 'zatím žádné od restartu'],
    ['Otevřeli platbu', num(data.checkouts)],
    ['Odpovědi do chatu kamaráda', num(data.friend || 0)],
    ['Učení z chatů', learnText(data.learning)],
    ['Zápisník o lidech', bookText(data.book)],
    ...(data.goals?.used || data.goals?.set || data.goals?.typed ? [['Cíle', `v ${num(data.goals.used)} odpovědích, zadané ${num(data.goals.set + data.goals.typed)}×${data.goals.typed ? ` (z\u00a0toho rovnou v\u00a0chatu ${num(data.goals.typed)}×)` : ''}`]] : []),
    ...(data.samples ? [['Vlastní vzory', `${num(data.samples)}×`]] : []),
    ...(data.game?.played ? [['Hra Poznají tě kamarádi?', `hráli ${num(data.game.played)}×, poslali dál ${num(data.game.sent)}×, kamarádi hádali ${num(data.game.guessed)}×`]] : []),
    ...(data.pictures?.ok || data.pictures?.failed ? [['Uložené snímky', `${num(data.pictures.ok)}×${data.pictures.failed ? `, nepovedlo se ${num(data.pictures.failed)}×` : ''}`]] : []),
    ['Navázalo na starší zprávy v chatu', num(data.memory || 0)],
    ...(data.ready ? [['Jiný nápad byl hotový předem', `${num(data.ready)}×`]] : []),
    ...(data.rozbor?.n || data.rozbor?.failed ? [['Rozbory chatu', `${num(data.rozbor.n)}×${data.rozbor.n ? `, jeden za ${kc(data.rozbor.usd / data.rozbor.n)}, průměrně ${num(Math.round(data.rozbor.zprav / data.rozbor.n))} zpráv` : ''}${data.rozbor.failed ? `, nepovedlo se ${num(data.rozbor.failed)}×` : ''}`]] : []),
    ...(data.rozbor?.otazek ? [['Otázky po rozboru', `${num(data.rozbor.otazek)}×, jedna za ${kc(data.rozbor.otazkyUsd / data.rozbor.otazek)}${data.rozbor.vlastnich ? `, vlastních ${num(data.rozbor.vlastnich)}` : ''}`]] : []),
    ['Zastavily limity', limitsText(data.limits)],
    ['Přišli na pozvánku', `${num(invites.prislo)}${invites.prislo ? `, odměněno ${num(invites.odmeneno)}` : ''}`],
  ];
  works(data.works);
  $('facts').replaceChildren(...facts.map(([t, v]) => { const d = el('div'); d.append(el('dt', '', t), el('dd', '', v)); return d; }));
  $('errors').hidden = !data.errors.length;
  const WHY = { timeout: 'AI psala moc dlouho', databaze: 'databáze neodpověděla', stripe: 'nešla otevřít platba', auth: 'klíč k AI neplatí', rate_limit: 'moc požadavků na AI', refusal: 'AI chat odmítla', network: 'AI nejde dosáhnout', api: 'chyba na straně AI', bad_request: 'AI nevzala požadavek (nebo došel kredit)', truncated: 'odpověď se nevešla', bad_json: 'AI vrátila nesmysl', prazdna: 'AI nic nenapsala', internal: 'chyba serveru', dve_predplatna: 'někdo platí dvě předplatná, jedno ve Stripu zruš', stripe_zprava: 'ze Stripu nepřišla zpráva o předplatném (webhook)', sleva_za_pozvani: 'nešla zapsat sleva za pozvaného kamaráda', stripe_podpis: 'webhook ze Stripu má špatný podpis (STRIPE_WEBHOOK_SECRET)' };
  $('errs').replaceChildren(...data.errors.map((e) => { const li = el('li'); li.append(el('span', '', WHY[e.code] || e.code), el('span', '', new Date(e.at).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }))); return li; }));
}

/** Na co druhá strana reaguje dobře a jestli už podle toho blynkr radí (lib/podobni.mjs). */
function works(w) {
  $('works').hidden = !w?.all?.n;
  if (!w?.all?.n) return;
  const of100 = (x) => Math.round(x * 100);
  const { ask } = w.all;
  $('works-p').textContent = ask ? `Když se člověk na něco zeptá, druhá strana reaguje dobře v\u00a0${of100(ask.yes)} případech ze 100. Když se nezeptá, v\u00a0${of100(ask.no)}.` : 'Zatím je toho málo, ať jde něco říct.';
  $('works-list').replaceChildren(...w.moments.map((x) => {
    const row = el('tr', x.ask?.sure ? '' : 'maybe');
    const name = el('th', '', x.label.replace(/^když /, '').replace(' a ', ' a\u00a0'));
    name.scope = 'row';
    name.append(el('span', '', ` ${num(x.n)}×`));
    row.append(name, ...(x.ask ? [x.ask.yes, x.ask.no] : [null, null]).map((v) => el('td', '', v === null ? 'málo dat' : `${of100(v)}\u00a0%`)));
    return row;
  }));
  const [a, n] = [w.trial.ano, w.trial.ne];
  const state = !w.on ? 'Rady jsou vypnuté.'
    : w.people < w.need ? `AI to zatím jen sbírá. Radit si podle toho začne, až se bude učit aspoň od ${num(w.need)} lidí, teď ${w.people === 1 ? 'je jeden' : `${w.people < 5 ? 'jsou' : 'je'} ${num(w.people)}`}.`
      : !w.advised ? 'Lidí už je dost, ale dnes zatím nepsal nikdo, u koho by byl rozdíl tak jasný, aby podle něj AI psala.'
        : `Dnes ${plural(w.advised, 'člověk má', 'lidé mají', 'lidí má')} v\u00a0zadání, co vychází lidem, kteří píšou podobně. ${a[0] && n[0] ? `Ve dnech s radou poslali ${pct(a[1], a[0])} % návrhů, ve dnech bez ní ${pct(n[1], n[0])} %.${w.part ? '' : ' Rada nepomáhala, takže se vypnula.'}` : 'Jestli pomáhá, se teprve měří: každý druhý den se píše bez ní.'}`;
  $('works-note').textContent = `${state} Dobrá reakce je, když se druhá strana zasměje, na něco se zeptá, rozepíše se nebo kývne na plán.${w.moments.some((x) => x.ask && !x.ask.sure) ? ' Šedá čísla můžou být zatím náhoda.' : ''}`;
}

// ---------- lidé, verze AI a úklid zkušebních zkratek ----------
/** dnes 0:46, včera 18:20, jinak jen datum */
function lately(t) {
  const d = new Date(t);
  const ago = Math.round((new Date().setHours(12, 0, 0, 0) - new Date(t).setHours(12, 0, 0, 0)) / 86400e3);
  const time = d.toLocaleTimeString('cs-CZ', { hour: 'numeric', minute: '2-digit' });
  return ago <= 0 ? `dnes ${time}` : ago === 1 ? `včera ${time}` : d.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' }).replace(/\. /g, '.\u00a0');
}
const zkratek = (n) => plural(n, 'zkušební zkratka', 'zkušební zkratky', 'zkušebních zkratek');
let tidy = null; // { step, n, name }: co se právě nabízí

function offer(step, text, go, no) {
  tidy = { ...tidy, step };
  $('tidy-p').textContent = text;
  $('tidy-go').textContent = go || '';
  $('tidy-go').hidden = !go;
  $('tidy-no').hidden = !no;
  $('tidy').classList.toggle('quiet', step === 'done'); // hotový úklid je jen tichá poznámka
  for (const b of [$('tidy-go'), $('tidy-no')]) b.disabled = false;
  $('tidy').hidden = false;
}

async function folks() {
  const d = await fetch('api/admin/lide', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null), () => null);
  if (!d || tab !== 'cisla') return; // čísla fungují i bez toho
  $('people').replaceChildren(...d.people.map((x) => {
    const li = el('li');
    const who = el('div', 'who');
    who.append(el('b', '', nameOf(x)), x.id ? naming(x, folks) : '');
    const top = el('div');
    top.append(who, el('b', '', plural(x.replies, 'odpověď', 'odpovědi', 'odpovědí')));
    const under = el('div');
    under.append(el('span', '', [x.device, x.pays ? 'platí' : null, x.kind].filter(Boolean).join('\u00a0· ') || 'zařízení neznáme'), el('span', '', `naposledy ${lately(x.last)}`));
    li.append(top, under);
    return li;
  }));
  $('folks').hidden = !d.people.length;

  // která AI sedí líp: jen poslední tři verze, ať je to krátké
  const versions = d.versions.filter((v) => v.known >= 5).slice(0, 3);
  $('fit-ai').replaceChildren(...versions.map((v, i) => { const x = el('div'); x.append(el('dt', '', `${i ? 'AI' : 'Nejnovější AI'} od ${day(v.since.slice(0, 10))}`), el('dd', '', `${pct(v.sent, v.known)} % beze změny · ${num(v.sent)} z ${num(v.known)}`)); return x; }));
  $('fit-ai').hidden = versions.length < 2;

  tidy = { n: d.test.n, name: d.done?.name };
  if (d.test.n) offer('ask', `V číslech ${d.test.n === 1 ? 'je' : d.test.n < 5 ? 'jsou' : 'je'} i ${zkratek(d.test.n)} (${plural(d.test.replies, 'odpověď', 'odpovědi', 'odpovědí')}). Nikdy se u nich neukázal žádný iPhone a od 24. prosince je nikdo nepoužil.`, 'Uklidit');
  else if (d.done) offer('done', `Z čísel ${d.done.n === 1 ? 'zmizela' : d.done.n < 5 ? 'zmizely' : 'zmizelo'} ${zkratek(d.done.n)}. Do 30 dní to jde vrátit.`, 'Vrátit zpátky');
  else $('tidy').hidden = true;
}

async function tidyCall(path, body, wait) {
  for (const b of [$('tidy-go'), $('tidy-no')]) b.disabled = true;
  $('tidy-p').textContent = wait;
  const r = await fetch(`api/admin/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  if (r?.ok) { numbers(); return; }
  if (r?.status === 409) { folks(); return; } // mezitím se to změnilo: ukáže se, co platí teď
  offer('done', 'Nepovedlo se to. Zkus to za chvilku znovu, nic se tím nerozbije.', null);
  setTimeout(folks, 4000);
}
$('tidy-go').addEventListener('click', () => {
  if (tidy.step === 'ask') offer('sure', `Zmizí z lidí, z odpovědí i z grafu. Všechno se nejdřív uloží do zálohy a do 30 dní to jde vrátit.`, `Uklidit ${num(tidy.n)}`, true);
  else if (tidy.step === 'sure') tidyCall('uklid', { n: tidy.n }, 'Uklízím, chvilku to potrvá…');
  else tidyCall('uklid/zpet', { name: tidy.name }, 'Vracím je zpátky…');
});
$('tidy-no').addEventListener('click', folks);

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

$('peek').addEventListener('change', () => { $('pass').type = $('peek').checked ? 'text' : 'password'; });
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
  if (!code) { $('pass').value = ''; $('peek').checked = false; $('pass').type = 'password'; load(); return; }
  $('login-bad').textContent = { bad_password: 'Tohle heslo nesedí. Dej Ukázat heslo a porovnej ho s CODEPSAT_ADMIN_PASSWORD v Railway.', too_many: 'Moc pokusů. Zkus to znovu za čtvrt hodiny.' }[code] || 'Nejde se připojit. Zkus to znovu.';
  $('login-bad').hidden = false;
  $('pass').select();
});
$('out').addEventListener('click', async () => { $('talks').replaceChildren(); await fetch('api/admin/logout', { method: 'POST' }).catch(() => {}); data = null; show('login'); });
load();
