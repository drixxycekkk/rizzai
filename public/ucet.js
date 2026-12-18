// Stránka účtu. Otevírá ji zkratka (když dojdou odpovědi zdarma, nebo když člověk podrží tlačítko mimo chat)
// s lístkem v adrese: /ucet#t=…  Lístek si stránka zapamatuje, takže účet jde příště otevřít i z úvodu.
// Po platbě se Stripe vrátí na /ucet?hotovo=1#t=…
const $ = (id) => document.getElementById(id);
const KEY = 'codepsat_t';
const query = new URLSearchParams(location.search);
const done = query.has('hotovo');
const fromHome = query.get('z') === 'plocha';

const odpovedi = (n) => (n === 1 ? 'odpověď' : n >= 2 && n <= 4 ? 'odpovědi' : 'odpovědí');
const zbyva = (n) => (n >= 2 && n <= 4 ? 'Zbývají' : 'Zbývá');
const date = (iso) => new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
const nbsp = (s) => s.replace(/ (\S) /g, ' $1\u00a0');

let token = new URLSearchParams(location.hash.slice(1)).get('t');
try {
  if (token) localStorage.setItem(KEY, token);
  else token = localStorage.getItem(KEY);
} catch { /* soukromé okno: lístek jen z adresy */ }
// lístek z adresy schováme, ať nezůstane na snímku obrazovky ani v historii sdílení
if (location.hash) history.replaceState(null, '', location.pathname + location.search);

async function post(url, body) {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) };
  } catch {
    return { ok: false, status: 0, data: {} };
  }
}

function head(h, lead) {
  $('acc-h').textContent = h;
  $('acc-lead').textContent = nbsp(lead);
  $('acc-lead').hidden = !lead;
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

async function showLogin(h = 'Můj účet', lead = 'Účet otevřeš z iPhonu, kde máš zkratku.') {
  head(h, lead);
  for (const id of ['state', 'plan', 'tone']) $(id).hidden = true;
  $('login').hidden = false;
  try {
    const plan = await (await fetch('api/plan', { cache: 'no-store' })).json();
    if (plan?.portalUrl) {
      $('email-link').href = plan.portalUrl;
      $('email-login').hidden = false;
    }
  } catch { /* bez odkazu na e-mail */ }
}

// ---------- vykreslení účtu ----------
let account = null;

function render(a) {
  account = a;
  $('login').hidden = true;

  // nadpis
  if (a.plus) head('Můj účet', 'Předplatné máš. Tlačítko ti odepíše pokaždé, když ho podržíš.');
  else if (a.freeLeft > 0) head('Můj účet', 'Zkoušíš codepsat zdarma.');
  else if (a.status === 'canceled' || a.status === 'unpaid' || a.status === 'incomplete_expired') head('Předplatné skončilo', 'Obnovit ho můžeš tady, stačí pár klepnutí.');
  else head('Odpovědi zdarma došly', 'S předplatným ti tlačítko odepíše pokaždé, když ho podržíš.');

  // stav
  const big = $('state-big');
  big.className = 'plan-price';
  $('meter').hidden = true;
  if (a.plus && a.status === 'past_due') {
    big.textContent = 'Platba se nepovedla';
    big.classList.add('warn');
    $('state-small').textContent = 'Oprav platební kartu, jinak předplatné skončí.';
  } else if (a.plus) {
    big.textContent = a.ending && a.until ? `Předplatné do ${date(a.until)}` : 'Předplatné aktivní';
    const when = a.until ? (a.ending ? 'Je zrušené, takže se už neobnoví.' : `Obnoví se ${date(a.until)}.`) : '';
    $('state-small').textContent = nbsp(`${when} Odpovědí celkem: ${a.replies}.`.trim());
  } else {
    big.textContent = `${a.freeLeft} z ${a.free} zdarma`;
    $('state-small').textContent = a.freeLeft > 0
      ? nbsp(`${zbyva(a.freeLeft)} ti ${a.freeLeft} ${odpovedi(a.freeLeft)} zdarma. Pak předplatné${a.price ? ` za ${a.price}` : ''}.`)
      : 'Odpovědi zdarma ti došly.';
    $('meter').hidden = false;
    $('meter-fill').style.width = `${a.free ? Math.round((a.freeLeft / a.free) * 100) : 0}%`;
  }
  const due = a.plus && a.status === 'past_due';
  $('manage-btn').textContent = due ? 'Opravit platbu' : 'Spravovat předplatné';
  $('manage-btn').hidden = !a.canManage;
  $('manage-note').hidden = !a.canManage;
  // bez předplatného a bez odpovědí zdarma říká všechno nadpis, karta se stavem by se jen opakovala
  $('state').hidden = !a.plus && a.freeLeft === 0;

  // předplatné
  $('plan').hidden = a.plus;
  $('plan-price').textContent = a.price || '';
  $('plan-price').hidden = !a.price;
  $('plan-cancel').hidden = !a.manage;
  $('pay-btn').textContent = a.status === 'canceled' ? 'Obnovit předplatné' : 'Předplatit';

  // tón
  const box = $('tones');
  box.querySelectorAll('label').forEach((l) => l.remove());
  for (const t of a.tones || []) {
    const label = document.createElement('label');
    label.className = 'tone';
    label.innerHTML = '<input type="radio" name="tone"><span><b></b><small></small></span>';
    const input = label.querySelector('input');
    input.value = t.id;
    input.checked = t.id === a.tone;
    label.querySelector('b').textContent = t.label;
    label.querySelector('small').textContent = t.hint;
    box.append(label);
  }
  $('tone').hidden = !(a.tones || []).length;
}

async function load() {
  const r = await post('api/account', { t: token });
  if (r.ok) { render(r.data); return r.data; }
  if (r.status === 503) {
    head('Můj účet', 'Předplatné zatím nespouštíme. Odpovědi jsou teď zdarma.');
    return null;
  }
  if (r.status === 400) {
    forget();
    await showLogin('Odkaz na účet vypršel', 'Nový si otevřeš z iPhonu se zkratkou:');
    return null;
  }
  head('Můj účet', r.status === 0 ? 'Nejde se připojit. Zkontroluj internet a načti stránku znovu.' : 'Účet se teď nedá načíst. Zkus to za chvíli.');
  return null;
}

// ---------- akce ----------
$('pay-btn').addEventListener('click', async () => {
  const btn = $('pay-btn');
  const before = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Otevírám platbu…';
  const r = await post('api/checkout', { t: token });
  if (r.ok && r.data.url) { location.href = r.data.url; return; }
  btn.disabled = false;
  btn.textContent = before;
  if (r.data.code === 'already') { await load(); return; }
  if (r.data.code === 'bad_token') { forget(); await showLogin('Odkaz na účet vypršel', 'Nový si otevřeš z iPhonu se zkratkou:'); return; }
  $('pay-note').textContent = r.status === 0 ? 'Nejde se připojit. Zkontroluj internet a zkus to znovu.' : 'Platba se teď nedá otevřít. Zkus to za chvíli.';
});

$('manage-btn').addEventListener('click', async () => {
  const btn = $('manage-btn');
  btn.disabled = true;
  btn.textContent = 'Otevírám…';
  const r = await post('api/portal', { t: token });
  if (r.ok && r.data.url) { location.href = r.data.url; return; }
  btn.disabled = false;
  btn.textContent = account?.plus && account.status === 'past_due' ? 'Opravit platbu' : 'Spravovat předplatné';
  $('manage-note').textContent = 'Správa předplatného se teď nedá otevřít. Zkus to za chvíli.';
});

$('tones').addEventListener('change', async (e) => {
  const input = e.target;
  if (input.name !== 'tone') return;
  const before = account?.tone;
  const state = $('tone-state');
  state.textContent = 'Ukládám…';
  const r = await post('api/tone', { t: token, tone: input.value });
  if (r.ok) {
    account.tone = input.value;
    state.textContent = 'Uloženo. Platí od další odpovědi.';
    return;
  }
  const prev = $('tones').querySelector(`input[value="${before}"]`);
  if (prev) prev.checked = true;
  state.textContent = 'Tón se teď nedá uložit. Zkus to za chvíli.';
});

// ---------- start ----------
if (fromHome) banner('Na obrazovce nebyl chat, tak se otevřel tvůj účet. Pro odpověď otevři konverzaci a&nbsp;podrž tlačítko.');
if (done) banner('<b>Platba prošla.</b> Vrať se do chatu a podrž tlačítko.', 'ok');

if (!token) {
  showLogin();
} else {
  const a = await load();
  // webhook ze Stripu může přijít o pár vteřin později než návrat z platby
  if (done && a && !a.plus) {
    $('banner').hidden = true;
    head('Ještě chvilku', 'Platba prošla, předplatné se zapíná…');
    for (const id of ['state', 'plan']) $(id).hidden = true; // ať nikdo neplatí podruhé
    let on = false;
    for (let i = 0; i < 15 && !on; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const again = await post('api/account', { t: token });
      if (again.ok && again.data.plus) {
        render(again.data);
        on = true;
      }
    }
    if (on) banner('<b>Hotovo, předplatné máš.</b> Vrať se do chatu a podrž tlačítko.', 'ok');
    else {
      render(account);
      $('plan').hidden = true;
      banner('Platba prošla, ale předplatné se zatím nezapnulo. Za minutu stránku načti znovu, <b>znovu neplať</b>.');
    }
  }
}
