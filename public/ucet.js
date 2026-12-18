// Stránka nastavení. Otevírá ji zkratka (když dojdou odpovědi zdarma, nebo když člověk podrží tlačítko mimo chat)
// s lístkem v adrese: /ucet#t=…  Lístek si stránka zapamatuje, takže nastavení jde příště otevřít i z úvodu.
// Po platbě se Stripe vrátí na /ucet?hotovo=1#t=…
const $ = (id) => document.getElementById(id);
const KEY = 'codepsat_t';
const query = new URLSearchParams(location.search);
const done = query.has('hotovo');
const fromHome = query.get('z') === 'plocha';

const odpovedi = (n) => (n === 1 ? 'odpověď' : n >= 2 && n <= 4 ? 'odpovědi' : 'odpovědí');
const zbyva = (n) => (n >= 2 && n <= 4 ? 'Zbývají' : 'Zbývá');
const date = (iso) => new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
/** Pevné mezery: po jednopísmenných slovech a po číslech, ať nezůstanou na konci řádku. */
const nbsp = (s) => s.replace(/(^|\s)(\S) /g, '$1$2\u00a0').replace(/(\d\.?) (?=\S)/g, '$1\u00a0');

// Výrazy Chromíka z návrhu Chrom.
const FACES = {
  klid: '<rect class="eye" x="42" y="44" width="10" height="22" rx="5"/><rect class="eye r" x="68" y="44" width="10" height="22" rx="5"/><path class="line" d="M50 80 q10 7 20 0" stroke-width="4"/>',
  sok: '<circle class="eye" cx="46" cy="54" r="8"/><circle class="eye" cx="74" cy="54" r="8"/><ellipse cx="60" cy="82" rx="6" ry="8"/>',
  premysli: '<rect class="eye" x="50" y="40" width="10" height="18" rx="5"/><rect class="eye" x="74" y="38" width="10" height="18" rx="5"/><path class="line" d="M54 82 h14" stroke-width="4"/>',
  smich: '<path class="line" d="M38 58 q8 -11 16 0" stroke-width="5"/><path class="line" d="M66 58 q8 -11 16 0" stroke-width="5"/><path d="M46 72 h28 q-2 15 -14 15 q-12 0 -14 -15z"/>',
};
const face = (id, name) => { if ($(id).dataset.face !== name) { $(id).dataset.face = name; $(id).innerHTML = FACES[name]; } };

let token = new URLSearchParams(location.hash.slice(1)).get('t');
try {
  if (token) localStorage.setItem(KEY, token);
  else token = localStorage.getItem(KEY);
} catch { /* soukromé okno: lístek jen z adresy */ }
// lístek z adresy schováme, ať nezůstane na snímku obrazovky ani v historii sdílení
if (location.hash) history.replaceState(null, '', location.pathname + location.search);

async function post(url, body) {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: token, ...body }) });
    return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) };
  } catch {
    return { ok: false, status: 0, data: {} };
  }
}
const why = (r, text) => (r.status === 0 ? 'Nejde se připojit. Zkontroluj internet a zkus to znovu.' : `${text} Zkus to za chvíli.`);

function head(h, lead, mood) {
  $('acc-h').textContent = h;
  $('acc-lead').textContent = nbsp(lead);
  $('acc-lead').hidden = !lead;
  face('mood', mood);
}

function banner(html, kind) {
  const b = $('banner');
  b.innerHTML = html;
  b.className = `banner${kind ? ` ${kind}` : ''}`;
  b.hidden = false;
}

function forget() {
  try { localStorage.removeItem(KEY); } catch { /* nic */ }
  token = null;
}

async function showLogin(h = 'Nastavení', lead = 'Otevřeš ho z iPhonu, kde máš zkratku:', mood = 'klid') {
  head(h, lead, mood);
  for (const id of ['state', 'plan', 'tone', 'learn', 'again']) $(id).hidden = true;
  $('login').hidden = false;
  try {
    const plan = await (await fetch('api/plan', { cache: 'no-store' })).json();
    if (plan?.portalUrl) {
      $('email-link').href = plan.portalUrl;
      $('email-login').hidden = false;
    }
  } catch { /* bez odkazu na e-mail */ }
}
const expired = () => { forget(); return showLogin('Odkaz vypršel', 'Nový si otevřeš z iPhonu se zkratkou:', 'sok'); };

// ---------- vykreslení ----------
let account = null;

/** Řádek s akcí v kartě se stavem: předplatit, spravovat, opravit platbu. */
function go(label, note, action) {
  $('state-go').hidden = !label;
  $('go-label').textContent = label || '';
  $('go-note').textContent = note ? nbsp(note) : '';
  $('state-go').dataset.action = action || '';
}

function render(a) {
  account = a;
  $('login').hidden = true;
  $('again').hidden = false;
  const over = !a.plus && a.freeLeft === 0;
  const due = a.plus && a.status === 'past_due';
  const ended = over && ['canceled', 'unpaid', 'incomplete_expired'].includes(a.status);

  if (ended) head('Předplatné skončilo', 'Obnovit ho můžeš tady, stačí pár klepnutí.', 'sok');
  else if (over) head('Odpovědi zdarma došly', 'S předplatným ti tlačítko odepíše pokaždé, když ho podržíš.', 'sok');
  else head('Nastavení', '', due ? 'sok' : 'klid');

  // Stav. Bez předplatného a bez odpovědí zdarma říká všechno nadpis, karta by se jen opakovala.
  $('state').hidden = over;
  $('state-big').classList.toggle('warn', due);
  if (due) {
    $('state-big').textContent = 'Platba se nepovedla';
    $('state-small').textContent = nbsp('Oprav platební kartu, jinak předplatné skončí.');
  } else if (a.plus) {
    $('state-big').textContent = a.ending && a.until ? nbsp(`Předplatné do ${date(a.until)}`) : 'Předplatné běží';
    const when = a.until ? (a.ending ? 'Je zrušené, takže se už neobnoví.' : `Obnoví se ${date(a.until)}.`) : '';
    $('state-small').textContent = nbsp(`${when} Odpovědí celkem: ${a.replies}.`.trim());
  } else {
    // háček u „ď“ zasahuje do mezery za ním a v širokém písmu by zmizela, proto je tam ještě jedna úzká
    $('state-big').textContent = nbsp(`${zbyva(a.freeLeft)} ${a.freeLeft} ${odpovedi(a.freeLeft)} zdarma`).replace('ď ', 'ď\u2009 ');
    $('state-small').textContent = nbsp(`Pak předplatné${a.price ? ` za ${a.price}` : ''}.`);
  }
  if (a.plus && a.canManage) go(due ? 'Opravit platbu' : 'Spravovat předplatné', 'Zrušení, karta a faktury ve Stripu.', 'portal');
  else if (a.plus) go();
  else go('Předplatit už teď', '', 'pay');

  // co zbývá zdarma, jeden dílek za každou odpověď
  const meter = $('meter');
  meter.hidden = a.plus || over || a.free > 12;
  meter.replaceChildren(...Array.from({ length: meter.hidden ? 0 : a.free }, (_, i) => {
    const part = document.createElement('i');
    if (i < a.freeLeft) part.className = 'on';
    return part;
  }));

  // předplatné
  $('plan').hidden = !over;
  const [amount, ...every] = (a.price || '').split(' '); // „10 Kč měsíčně“: uvnitř částky je pevná mezera
  $('price-big').textContent = amount;
  $('price-unit').textContent = every.join(' ');
  $('plan-price').hidden = !a.price;
  $('plan-cancel').hidden = !a.manage;
  $('pay-btn').textContent = ended ? 'Obnovit předplatné' : 'Předplatit';

  renderTones(a);
  renderLearn(a.learn);
}

function renderTones(a) {
  const box = $('tones');
  box.querySelectorAll('label').forEach((l) => l.remove());
  for (const t of a.tones || []) {
    const label = document.createElement('label');
    label.className = 'row tone';
    label.innerHTML = '<input type="radio" name="tone"><span><b></b><small></small></span>';
    const input = label.querySelector('input');
    input.value = t.id;
    input.checked = t.id === a.tone;
    label.querySelector('b').textContent = t.label;
    label.querySelector('small').textContent = nbsp(t.hint);
    box.append(label);
  }
  $('tone').hidden = !(a.tones || []).length;
}

/** Učení. l = null, když ho server ještě neumí (starší databáze). */
const LEARN_ON = 'Ukládá se text chatu bez jmen, telefonů a odkazů, snímky nikdy. Chaty o zdraví, sexu nebo penězích se vynechávají. Uložený text se po roce smaže sám.';
const LEARN_OFF = 'Teď se neukládá nic. Když učení zapneš, uloží se text chatů bez jmen, telefonů a odkazů. Snímky nikdy.';
function renderLearn(l) {
  $('learn').hidden = !l;
  if (!l) return;
  account.learn = l;
  $('learn-switch').checked = l.on;
  $('learn-switch').disabled = false;
  $('learn-ask').hidden = true;
  $('learn-know').hidden = !l.on;
  $('learn-chats').hidden = !l.on || !l.chats;
  $('learn-count').textContent = l.chats;
  $('learn-style').textContent = l.style ? nbsp(l.style) : 'Zatím koukám, jak píšeš. Po pár chatech ti sem napíšu, co už vím.';
  face('learn-mood', l.style ? 'smich' : 'premysli');
  $('learn-state').textContent = nbsp(l.on ? LEARN_ON : LEARN_OFF);
}

async function load() {
  const r = await post('api/account');
  if (r.ok) { render(r.data); return r.data; }
  if (r.status === 503) head('Nastavení', 'Zatím tu nic není. Odpovědi jsou teď zdarma.', 'klid');
  else if (r.status === 400) await expired();
  else head('Nastavení', r.status === 0 ? 'Nejde se připojit. Zkontroluj internet a načti stránku znovu.' : 'Nastavení se teď nedá načíst. Zkus to za chvíli.', 'sok');
  return null;
}

// ---------- akce ----------
/** Otevře platbu nebo správu předplatného ve Stripu. say = kam napsat, když se to nepovede. */
async function leaveTo(url, btn, label, say, problem) {
  const before = label.textContent;
  btn.disabled = true;
  label.textContent = 'Otevírám…';
  const r = await post(url);
  if (r.ok && r.data.url) { location.href = r.data.url; return; }
  btn.disabled = false;
  label.textContent = before;
  if (r.data.code === 'already') { await load(); return; }
  if (r.data.code === 'bad_token') { await expired(); return; }
  say.textContent = why(r, problem);
}
const pay = (btn, label, say) => leaveTo('api/checkout', btn, label, say, 'Platba se teď nedá otevřít.');

$('pay-btn').addEventListener('click', () => pay($('pay-btn'), $('pay-btn'), $('pay-note')));
$('state-go').addEventListener('click', () => {
  const btn = $('state-go');
  if (btn.dataset.action === 'pay') pay(btn, $('go-label'), $('go-note'));
  else leaveTo('api/portal', btn, $('go-label'), $('go-note'), 'Správa předplatného se teď nedá otevřít.');
});
// návrat tlačítkem zpět z platby: prohlížeč může ukázat stránku tak, jak zůstala
addEventListener('pageshow', (e) => { if (e.persisted && token) location.reload(); });

$('tones').addEventListener('change', async (e) => {
  const input = e.target;
  const before = account?.tone;
  const state = $('tone-state');
  state.textContent = 'Ukládám…';
  const r = await post('api/tone', { tone: input.value });
  if (r.ok) {
    account.tone = input.value;
    state.textContent = nbsp('Uloženo. Platí od další odpovědi.');
    return;
  }
  const prev = $('tones').querySelector(`input[value="${before}"]`);
  if (prev) prev.checked = true;
  state.textContent = why(r, 'Tón se teď nedá uložit.');
});

async function setLearn(on) {
  const buttons = [$('learn-switch'), $('learn-off'), $('learn-keep')];
  for (const b of buttons) b.disabled = true;
  const r = await post('api/learn', { on });
  for (const b of buttons) b.disabled = false;
  if (r.ok && r.data.learn) { renderLearn(r.data.learn); return; }
  renderLearn(account.learn);
  $('learn-state').textContent = why(r, on ? 'Učení se teď nedá zapnout.' : 'Učení se teď nedá vypnout.');
}
$('learn-switch').addEventListener('change', () => {
  const on = $('learn-switch').checked;
  const l = account.learn;
  // něco už uložené je: nejdřív říct, že se to smaže
  if (!on && (l.chats || l.style)) {
    $('learn-ask').hidden = false;
    $('learn-off').focus({ preventScroll: true });
    return;
  }
  $('learn-ask').hidden = true;
  if (on !== l.on) setLearn(on);
});
$('learn-off').addEventListener('click', () => setLearn(false));
$('learn-keep').addEventListener('click', () => renderLearn(account.learn));

// ---------- start ----------
face('mood', 'premysli');
if (fromHome) banner('Na obrazovce nebyl chat, tak se otevřelo nastavení. Pro odpověď otevři konverzaci a&nbsp;podrž tlačítko.');

if (!token) {
  showLogin();
} else {
  const a = await load();
  if (done && a?.plus) paid();
  // webhook ze Stripu může přijít o pár vteřin později než návrat z platby
  if (done && a && !a.plus) {
    head('Ještě chvilku', 'Platba prošla, předplatné se zapíná…', 'premysli');
    for (const id of ['state', 'plan', 'tone', 'learn', 'again']) $(id).hidden = true; // ať nikdo neplatí podruhé
    let on = false;
    for (let i = 0; i < 15 && !on; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const again = await post('api/account');
      if (again.ok && again.data.plus) {
        render(again.data);
        on = true;
      }
    }
    if (on) paid();
    else {
      render(account);
      $('plan').hidden = true;
      $('state').hidden = true;
      head('Ještě to nedoběhlo', 'Platba prošla, ale předplatné se zatím nezapnulo. Za minutu stránku načti znovu. Znovu neplať.', 'sok');
    }
  }
}

function paid() {
  head('Hotovo, předplatné máš', 'Vrať se do chatu a podrž tlačítko.', 'smich');
}
