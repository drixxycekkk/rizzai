// Stránka nastavení. Otevírá ji zkratka (když dojdou odpovědi zdarma, nebo když člověk podrží tlačítko mimo chat)
// s lístkem v adrese: /ucet#t=…  Lístek si stránka zapamatuje, takže nastavení jde příště otevřít i z úvodu.
// Po platbě se Stripe vrátí na /ucet?hotovo=1#t=…
// Kdo používá stránku /napsat místo zkratky, dostane lístek podle čísla uloženého v prohlížeči.
import { maskot } from './maskot.js';
import { sfx } from './tech3-audio.js';
import { story } from './pozvanka.js';
const $ = (id) => document.getElementById(id);
const KEY = 'codepsat_t';
const query = new URLSearchParams(location.search);
const done = query.has('hotovo');
const fromHome = query.get('z') === 'plocha';

const odpovedi = (n) => (n === 1 ? 'odpověď' : n >= 2 && n <= 4 ? 'odpovědi' : 'odpovědí');
const zbyva = (n) => (n >= 2 && n <= 4 ? 'Zbývají' : 'Zbývá');
const dayMonth = (iso) => new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'long' }).format(new Date(iso));
const date = (iso) => new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
/** Pevné mezery: po jednopísmenných slovech a po číslech, ať nezůstanou na konci řádku. */
const nbsp = (s) => s.replace(/(^|\s)(\S) /g, '$1$2\u00a0').replace(/(\d\.?) (?=\S)/g, '$1\u00a0');

// Maskot nahoře: kolébá se, poskočí, nebo zavrtí hlavou podle toho, co se děje.
const live = maskot($('mood'), { start: 'premysli' });
addEventListener('pointermove', (e) => live.lookAt(e.clientX, e.clientY, 1400), { passive: true });

let token = new URLSearchParams(location.hash.slice(1)).get('t');
try {
  if (token) localStorage.setItem(KEY, token);
  else token = localStorage.getItem(KEY);
} catch { /* soukromé okno: lístek jen z adresy */ }
let web = null; // číslo stránky /napsat v tomhle prohlížeči
try { web = localStorage.getItem('codepsat_web'); } catch { /* soukromé okno */ }
const viaWeb = query.get('z') === 'web' || (!token && Boolean(web));
if (!token && web) {
  try { token = (await (await fetch('api/link', { method: 'POST', headers: { 'X-Codepsat-Id': web } })).json()).t || null; } catch { /* bez připojení */ }
}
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
  $('acc-h').classList.remove('sr-only');
  $('acc-lead').textContent = nbsp(lead);
  $('acc-lead').hidden = !lead;
  live.mood(mood);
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
  for (const id of ['state', 'plan', 'samples', 'starts', 'tone', 'about', 'learn', 'invite', 'newer', 'again', 'to-shot']) $(id).hidden = true;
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

/** Velké slovo na lesklé podlaze: odraz je kopie stejného textu (site.css). */
function big(el, text) {
  el.textContent = nbsp(text);
  el.dataset.t = el.textContent;
  el.hidden = !text;
  el.classList.toggle('low', /[gjpqy,]/.test(text));
}
/** Velké slovo vyplní šířku sloupce, krátké ale nepřeroste. */
function fitBig() {
  for (const el of document.querySelectorAll('.bal')) {
    el.style.fontSize = '100px';
    const wide = el.offsetWidth; // 0 = schované
    el.style.fontSize = wide ? `${Math.min(96, Math.floor((el.parentElement.clientWidth / wide) * 1000) / 10)}px` : '';
  }
}
addEventListener('resize', fitBig);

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
  $('again').hidden = viaWeb;
  $('to-shot').hidden = !viaWeb;
  const over = !a.plus && a.freeLeft === 0;
  const due = a.plus && a.status === 'past_due';
  const ended = over && ['canceled', 'unpaid', 'incomplete_expired'].includes(a.status);

  // Nadpis, velké slovo a text pod ním se čtou jako jedna věta: „Všechny další dohromady stojí“ „10 Kč“ „měsíčně“.
  const [amount, ...every] = (a.price || '').split(' '); // „10 Kč měsíčně“: uvnitř částky je pevná mezera
  const often = every.join(' ');
  const gone = a.replies ? `${a.replies} ${odpovedi(a.replies)} zadarmo ${zbyva(a.replies) === 'Zbývají' ? 'jsou' : 'je'} pryč.` : 'Odpovědi zadarmo jsou pryč.';
  const wrote = a.replies ? ` Zatím za tebe odepsal ${a.replies === 1 ? 'jednou' : `${a.replies}krát`}.` : '';
  const say = (h, word, small, mood = 'klid') => {
    head(h, '', mood);
    big($('state-big'), word);
    $('state-small').textContent = nbsp(small);
  };
  $('state').hidden = over;
  if (ended) head('Předplatné skončilo', `Od teď zase odepisuješ ručně.${amount ? ' Zpátky to vrátíš za' : ''}`, 'sok');
  else if (over) head('Tak tě to chytlo', `${gone} ${amount ? 'Všechny další dohromady stojí' : 'Dál to jede s předplatným.'}`, 'sok');
  else if (due) say('Platba se nepovedla', '', 'Oprav platební kartu, jinak předplatné skončí.', 'sok');
  else if (a.plus && a.ending && a.until) say('Předplatné běží do', dayMonth(a.until), `Je zrušené, samo se neobnoví.${wrote}`);
  else if (a.plus) say('Předplatné', 'Běží', `${a.until ? `Obnoví se ${date(a.until)}.` : ''}${wrote}`.trim());
  else say(`Zadarmo ti ${zbyva(a.freeLeft).toLowerCase()}`, `${a.freeLeft} ${odpovedi(a.freeLeft)}`, amount ? `Pak všechny další dohromady stojí ${a.price}.` : 'Pak to jede s předplatným.');
  if (a.plus && a.canManage) go(due ? 'Opravit platbu' : 'Spravovat předplatné', 'Zrušení, karta a faktury ve Stripu.', 'portal');
  else if (a.plus) go();
  else go('Předplatit už teď', '', 'pay');

  // co zbývá zdarma, jeden dílek za každou odpověď
  const meter = $('meter');
  meter.hidden = a.plus || over || a.free > 12 || a.freeLeft > a.free;
  meter.replaceChildren(...Array.from({ length: meter.hidden ? 0 : a.free }, (_, i) => {
    const part = document.createElement('i');
    if (i < a.freeLeft) part.className = 'on';
    return part;
  }));

  // předplatné
  $('plan').hidden = !over;
  big($('price-big'), amount);
  $('price-unit').textContent = nbsp([often && `${often}.`, a.manage && 'Zrušíš to kdykoliv tady v nastavení.'].filter(Boolean).join(' '));
  $('pay-btn').textContent = `${ended ? 'Obnovit' : 'Předplatit'}${amount ? ` za ${amount}` : ''}`;

  fitBig();
  $('newer').hidden = viaWeb || !query.has('nova');
  if (query.get('nova') === '2') { $('newer-what').textContent = 'Je rychlejší.'; $('newer-a').href = '/navod?nova=2'; } // už má blynkr, jen starší
  if (a.invite !== undefined) renderInvite(a.invite, over);
  renderSamples(a.vzory);
  renderTones(a);
  renderAbout(a);
  renderLearn(a.learn);
}

/** Pozvánka. i = null, když ji server ještě neumí. */
let invite = null;
const kamaradi = (n) => (n === 1 ? 'kamarád' : n >= 2 && n <= 4 ? 'kamarádi' : 'kamarádů');
function renderInvite(i, over) {
  invite = i;
  $('invite').hidden = !i;
  $('plan-inv').hidden = !i || !over;
  if (!i) return;
  $('plan-inv').firstElementChild.textContent = nbsp(`Nebo pozvi kamaráda a máš ${i.me} zadarmo`);
  $('inv-h').textContent = nbsp(over ? 'Nebo to pošli někomu, kdo ti dluží odpověď' : 'Pošli to někomu, kdo ti dluží odpověď');
  $('inv-p').textContent = nbsp(`Dostaneš ${i.me} ${odpovedi(i.me)} zadarmo. Kamarád ${i.friend} navíc a už žádnou výmluvu.${i.off ? ` S předplatným máš k tomu slevu ${i.off} % na další platbu.` : ''}`);
  if (!$('inv-qr').src) $('inv-qr').src = `/qr.svg?p=${i.code}`;
  const got = [];
  if (i.claimed) got.push(`Od kamaráda máš ${i.friend} ${odpovedi(i.friend)} navíc.`);
  if (i.done) got.push(`Díky tobě ${i.done === 1 ? 'už píše' : i.done < 5 ? 'už píšou' : 'už píše'} ${i.done} ${kamaradi(i.done)}.`);
  if (i.waiting) got.push(`Čeká se na ${i.waiting === 1 ? 'jednoho, až dostane' : `${i.waiting}, až dostanou`} ${i.after} ${odpovedi(i.after)}.`);
  if (!got.length) got.push(`Odměnu dostaneš, až bude mít kamarád ${i.after} ${odpovedi(i.after)}. Platí nejvýš pro ${i.max} lidí.`);
  $('inv-state').textContent = nbsp(got.join(' '));
}
$('inv-send').addEventListener('click', async () => {
  const text = `Nevíš, co odepsat? blynkr to napíše tak, jak píšeš ty. Ode mě máš ${invite.friend} ${odpovedi(invite.friend)} navíc.`;
  if (navigator.share) { try { await navigator.share({ text, url: invite.url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(invite.url); sfx.chime(); $('inv-send').textContent = 'Odkaz je zkopírovaný'; setTimeout(() => { $('inv-send').textContent = 'Poslat odkaz'; }, 2500); } catch { $('inv-state').textContent = invite.url; }
});
let picture = null; // obrázek do storky; sdílení ho potřebuje mít hotový hned při klepnutí
const draw = () => (picture ||= story({ qr: `/qr.svg?p=${invite.code}`, friend: invite.friend }).catch((e) => { picture = null; throw e; }));
$('inv-story').addEventListener('pointerdown', () => { draw().catch(() => {}); });
$('inv-story').addEventListener('click', async () => {
  try {
    const file = await draw();
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  } catch (e) { if (e.name !== 'AbortError') $('inv-state').textContent = 'Obrázek se nepovedl. Zkus to znovu, nebo pošli odkaz.'; }
});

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

/**
 * Vlastní vzory. Každý návrh, který nesedl, je kousek chatu: co mu napsali, co navrhl blynkr a prázdná bublina na to, jak by to znělo od něj.
 * Po uložení se zpráva rovnou zkopíruje, takže ji jde hned vložit do chatu. v = null, když to server ještě neumí.
 */
let olderFixes = false;
const el = (tag, name, text) => { const e = document.createElement(tag); if (name) e.className = name; if (text !== undefined) e.textContent = text; return e; };
/** Černá bublina, do které se píše. save(text) vrací, jestli se to povedlo. */
function writer(hint, label, save) {
  const box = el('form', 'psat');
  const text = el('textarea');
  text.rows = 1; text.maxLength = 200; text.placeholder = hint; text.enterKeyHint = 'send';
  text.setAttribute('aria-label', label);
  const go = el('button', 'poslat');
  go.type = 'submit'; go.disabled = true;
  go.setAttribute('aria-label', 'Uložit a zkopírovat');
  go.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 19V5.5M5.8 11.4 12 5.2l6.200 6.200" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const fit = () => { text.style.height = 'auto'; text.style.height = `${text.scrollHeight}px`; go.disabled = !text.value.trim(); };
  text.addEventListener('input', fit);
  text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!go.disabled) box.requestSubmit(); } });
  box.addEventListener('submit', async (e) => {
    e.preventDefault();
    const said = text.value.replace(/\s+/g, ' ').trim();
    if (!said || box.classList.contains('jede')) return;
    // kopírovat jde jen hned při klepnutí, po odpovědi serveru už by to Safari nedovolilo
    const copied = navigator.clipboard?.writeText(said).then(() => true, () => false) ?? Promise.resolve(false);
    box.classList.add('jede');
    text.readOnly = true; go.disabled = true;
    if (!await save(said, copied)) { box.classList.remove('jede'); text.readOnly = false; fit(); }
  });
  box.append(text, go);
  return box;
}
function fromGame() {
  try { const a = JSON.parse(localStorage.getItem('blynkr_ty') || '[]'); return Array.isArray(a) && a.length === 5 && a.every((x) => typeof x === 'string' && x.trim()) ? a : []; } catch { return []; }
}
const learned = async (copied, more) => nbsp(`${await copied ? 'Uloženo a zkopírováno. V chatu to stačí vložit.' : 'Uloženo.'} ${more}`);
function renderSamples(v) {
  $('samples').hidden = $('starts').hidden = !v;
  if (!v) return;
  account.vzory = v;
  const mine = v.moje.filter((m) => !m.prvni);
  const fixes = [...v.navrhy.filter((n) => !n.poslal), ...v.navrhy.filter((n) => n.poslal)]; // nahoře ty, se kterými jde něco udělat
  $('samples').hidden = !fixes.length && !mine.length && !fromGame().length;
  $('samples-h').textContent = fixes.length ? 'Nesedla ti odpověď?' : mine.length ? 'Co ho máš naučené' : 'Nauč ho psát jako ty';
  $('samples-lead').textContent = nbsp(fixes.length ? 'Napiš ji po svém. Příště se toho chytí.' : mine.length ? 'Tohle jsou tvoje odpovědi, kterých se drží.' : 'Čím víc od tebe uvidí, tím míň kdo pozná rozdíl.');
  const list = $('fix-list');
  list.replaceChildren();
  for (const n of olderFixes ? fixes : fixes.slice(0, 1)) {
    const box = el('div', 'kus');
    if (n.na) box.append(el('p', 'bub oni', n.na));
    else if (n.moje) box.append(el('p', 'bub ja', n.moje));
    else box.append(el('p', 'chvile', 'První zpráva do prázdného chatu'));
    const idea = el('p', 'bub blynkr', n.navrh);
    box.append(idea);
    if (n.poslal) box.append(el('p', 'chvile', 'Tohle šlo ven místo toho, z toho už se učí:'), el('p', 'bub ja', n.poslal));
    else box.append(writer('Po tvém…', `Napiš po svém odpověď místo: ${n.navrh}`, async (said, copied) => {
      const r = await post('api/vzor', { navrh: n.id, text: said });
      if (!r.ok) { $('fix-state').textContent = why(r, 'Teď se to nedá uložit.'); return false; }
      sfx.chime();
      live.mood('smich');
      idea.classList.add('pryc');
      $('fix-state').textContent = await learned(copied, 'Na podobné zprávy teď odepíše podobně.');
      setTimeout(() => renderSamples({ ...r.data.vzory, navrhy: r.data.vzory.navrhy.filter((x) => x.id !== n.id) }), 700);
      return true;
    }));
    list.append(box);
  }
  $('fix-more').hidden = olderFixes || fixes.length < 2;
  $('fix-more').textContent = `Ukázat i starší (${fixes.length - 1})`;
  // odpovědi ze hry na /ty: kdo ji hrál, než si blynkr přidal, je má schované v prohlížeči
  const game = fromGame();
  if (game.length) {
    const box = el('div', 'kus');
    const take = el('button', 'btn', 'Naučit z nich blynkr');
    take.type = 'button';
    take.addEventListener('click', async () => {
      take.disabled = true;
      const r = await post('api/vzor', { hra: game });
      if (!r.ok) { take.disabled = false; $('fix-state').textContent = why(r, 'Teď se to nedá uložit.'); return; }
      try { localStorage.removeItem('blynkr_ty'); } catch { /* nic */ }
      sfx.chime(); live.mood('smich');
      $('fix-state').textContent = nbsp('Hotovo. Od další odpovědi píše podle nich.');
      renderSamples(r.data.vzory);
    });
    box.append(el('p', 'chvile', 'Máš tu pět odpovědí ze hry Poznají tě kamarádi?'), take);
    list.append(box);
  }
  if (mine.length) {
    const box = el('div', 'kus vzory');
    if (fixes.length) box.append(el('p', 'chvile', 'Tohle už ví od tebe'));
    for (const m of mine) box.append(taught(m, 'fix-state'));
    list.append(box);
  }
  // první zprávy
  const starts = v.moje.filter((m) => m.prvni);
  $('start-list').replaceChildren(...starts.map((m) => taught(m, 'start-state')), ...(starts.length >= 3 ? [] : [writer(starts.length ? 'Ještě jedna…' : 'Po tvém…', 'Napiš svoji první zprávu', async (said, copied) => {
    const r = await post('api/vzor', { text: said });
    if (!r.ok) { $('start-state').textContent = why(r, 'Teď se to nedá uložit.'); return false; }
    sfx.chime();
    $('start-state').textContent = await learned(copied, 'Takhle bude začínat i za tebe.');
    renderSamples(r.data.vzory);
    return true;
  })]));
}
/** Uložený vzor: na co a jak, s možností ho smazat. */
function taught(m, state) {
  const box = el('div', 'vzor');
  if (m.na) box.append(el('p', 'bub oni', m.na));
  const line = el('div', 'radek');
  const off = el('button', 'forget', 'Smazat');
  off.type = 'button';
  off.setAttribute('aria-label', `Smazat vzor: ${m.text}`);
  off.addEventListener('click', async () => {
    off.disabled = true;
    const r = await post('api/vzor', { smazat: m.id });
    if (r.ok) { sfx.tick(); $(state).textContent = 'Smazáno.'; renderSamples(r.data.vzory); return; }
    off.disabled = false;
    $(state).textContent = why(r, 'Teď to smazat nejde.');
  });
  line.append(off, el('p', 'bub ja', m.text));
  box.append(line);
  return box;
}
$('fix-more').addEventListener('click', () => { sfx.tick(); olderFixes = true; renderSamples(account.vzory); });

/** Pár věcí o mně: AI to použije, když se někdo zeptá na něco, co ví jen uživatel. */
function renderAbout(a) {
  $('about').hidden = typeof a.about !== 'string'; // starší server pole nemá
  if (!$('about').hidden && document.activeElement !== $('about-text')) $('about-text').value = a.about;
}
$('about-save').addEventListener('click', async () => {
  const btn = $('about-save');
  const state = $('about-state');
  btn.disabled = true;
  state.textContent = 'Ukládám…';
  const r = await post('api/about', { about: $('about-text').value });
  btn.disabled = false;
  if (r.ok) {
    sfx.chime();
    account.about = r.data.about;
    $('about-text').value = r.data.about;
    state.textContent = nbsp(r.data.about ? 'Uloženo. Platí od další odpovědi.' : 'Smazáno. AI teď o tobě nic dalšího neví.');
    return;
  }
  state.textContent = why(r, 'Teď se to nedá uložit. Zkus to za chvíli.');
});

/** Učení. l = null, když ho server ještě neumí (starší databáze). */
const LEARN_ON = 'Ukládá se celý chat i se jmény a snímkem obrazovky a ke každému člověku pár poznámek, na co jde navázat. Čteme to i my, abychom blynkr zlepšovali. Chaty o zdraví, sexu, víře a politice a chaty s hesly nebo kartami se neukládají. Po roce se všechno smaže samo.';
const LEARN_OFF = 'Teď se neukládá nic. Když učení zapneš, budou se ukládat celé chaty i se jmény a snímkem obrazovky a poznámky o lidech, se kterými si píšeš.';
const REACTS = { vtip: 'Na vtip', smutne: 'Když si někdo stěžuje', radost: 'Na dobrou zprávu', flirt: 'Na flirt', domluva: 'Když se domlouváte', bezne: 'Když jen tak kecáte' };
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
  // jak na co reaguje: každý druh zprávy jeden řádek, co ještě nevíme, tu není
  $('learn-reacts').replaceChildren(...(l.reacts || []).filter((x) => REACTS[x.na]).flatMap((x) => {
    const [dt, dd] = [document.createElement('dt'), document.createElement('dd')];
    dt.textContent = REACTS[x.na];
    dd.textContent = nbsp(x.jak.charAt(0).toUpperCase() + x.jak.slice(1));
    return [dt, dd];
  }));
  $('learn-reacts').hidden = !$('learn-reacts').childElementCount;
  $('learn-state').textContent = nbsp(l.on ? LEARN_ON : LEARN_OFF);
  renderPeople(l.people || []);
  // Poznámky z posledního chatu se píšou až po něm. Kdo sem přijde hned, uvidí je za chvilku bez načítání stránky.
  clearTimeout(later);
  if (!l.writing || looks >= 4) return;
  $('people').hidden = false;
  $('people-state').textContent = nbsp('Z posledního chatu si zrovna píšu poznámky, za chvilku tu budou.');
  later = setTimeout(async () => {
    looks += 1;
    const r = await post('api/account');
    if (!r.ok || !r.data.learn || $('learn-switch').disabled || $('people-list').querySelector('.sure')) return;
    renderLearn(r.data.learn);
  }, 5000);
}

/** Zápisník: koho si pamatuje a co o něm ví. Vymazat jde každý zvlášť. */
const PEOPLE = 'Zapisuje si jen to, na co jde za pár dní navázat, třeba pohovor v pondělí nebo co jste si slíbili. Kdo se dva měsíce neozve, zmizí odsud sám.';
const FEW = 4; // kolik lidí je vidět, než si je člověk rozbalí všechny
let later; // čekání na čerstvé poznámky
let looks = 0;
let everyone = false;
function renderPeople(people) {
  $('people').hidden = !people.length;
  $('people-list').replaceChildren(...(everyone ? people : people.slice(0, FEW)).map((p) => {
    const make = (tag, text, name) => { const e = document.createElement(tag); e.textContent = text; if (name) e.className = name; return e; };
    const [li, about, off] = [make('li', '', 'row person'), make('span', ''), make('button', 'Zapomenout', 'forget')];
    about.append(make('b', p.kdo));
    if (p.kde.length) about.append(make('small', p.kde.join(', ').replace(/, ([^,]+)$/, ' a $1')));
    for (const v of p.veci) about.append(make('span', nbsp(v.charAt(0).toUpperCase() + v.slice(1)), 'thing'));
    off.type = 'button';
    off.setAttribute('aria-label', `Zapomenout, co víš o: ${p.kdo}`);
    off.addEventListener('click', () => dropPerson(p, off));
    li.append(about, off);
    return li;
  }));
  $('people-all').hidden = everyone || people.length <= FEW;
  $('people-all').textContent = `Ukázat všechny (${people.length})`;
  $('people-state').textContent = nbsp(PEOPLE);
}
$('people-all').addEventListener('click', () => { everyone = true; renderPeople(account.learn.people); });
/** První klepnutí se zeptá, druhé vymaže. Smazané poznámky vrátit nejde. */
async function dropPerson(p, btn) {
  if (!btn.classList.contains('sure')) {
    btn.classList.add('sure');
    btn.textContent = 'Opravdu smazat?';
    setTimeout(() => { if (btn.isConnected && !btn.disabled) { btn.classList.remove('sure'); btn.textContent = 'Zapomenout'; } }, 4000);
    return;
  }
  btn.disabled = true;
  const r = await post('api/forget', { id: p.id });
  if (r.ok && r.data.learn) { sfx.tick(); renderLearn(r.data.learn); $('people-state').textContent = nbsp(`Hotovo. O člověku ${p.kdo} už nic nevím.`); return; }
  renderPeople(account.learn.people);
  $('people-state').textContent = why(r, 'Teď to smazat nejde.');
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
  sfx.tick();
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
  sfx.tick();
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

// ---------- návod pro přidání zkratky a spuštění ----------
{
  const tabs = [...document.querySelectorAll('[data-setup-tab]')];
  const setTab = (kind) => {
    for (const b of tabs) b.setAttribute('aria-selected', String(b.dataset.setupTab === kind));
    $('panel-akcni').hidden = kind !== 'akcni';
    $('panel-zada').hidden = kind !== 'zada';
  };
  for (const b of tabs) b.addEventListener('click', () => setTab(b.dataset.setupTab));
  // na starším iPhonu bez akčního tlačítka rovnou otevřeme záložku pro klepnutí na záda
  if (/iPhone|iPod/.test(navigator.userAgent)) {
    const size = `${Math.min(screen.width, screen.height)}x${Math.max(screen.width, screen.height)}`;
    if (!['402x874', '440x956', '420x912', '393x852', '430x932', '390x844'].includes(size)) setTab('zada');
  }
  fetch('api/status', { cache: 'no-store' }).then((r) => r.json()).then((s) => {
    for (const el of document.querySelectorAll('#setup [data-billing]')) el.hidden = !s.billing;
    const add = $('setup-add');
    if (s.shortcut && !/iPhone|iPod/.test(navigator.userAgent)) { // na počítači ukáže průvodce QR kód
      add.href = '/navod';
      add.textContent = 'Přidat do iPhonu';
      $('setup-add-note').textContent = 'Přidává se v\u00A0iPhonu. Ukážu ti kód, který jím naskenuješ.';
    } else if (s.shortcut === 'icloud' && s.shortcutUrl) {
      add.href = s.shortcutUrl;
      add.textContent = 'Přidat zkratku';
    } else if (!s.shortcut) {
      add.removeAttribute('href');
      add.setAttribute('aria-disabled', 'true');
      add.textContent = 'Zkratku právě chystáme';
    }
  }).catch(() => {});
}

// ---------- start ----------
live.mood('premysli');
if (fromHome) banner('Na obrazovce nebyl chat, tak se otevřelo nastavení. Pro odpověď otevři konverzaci a&nbsp;podrž tlačítko.');

if (!token) {
  showLogin();
} else {
  const a = await load();
  if (done && a?.plus) paid();
  // webhook ze Stripu může přijít o pár vteřin později než návrat z platby
  if (done && a && !a.plus) {
    head('Ještě chvilku', 'Platba prošla, předplatné se zapíná…', 'premysli');
    for (const id of ['state', 'plan', 'samples', 'starts', 'tone', 'about', 'learn', 'invite', 'newer', 'again', 'to-shot']) $(id).hidden = true; // ať nikdo neplatí podruhé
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
  sfx.chime();
  head('Předplatné máš', '', 'smich');
  big($('state-big'), 'Hotovo');
  $('state-small').textContent = nbsp(`${viaWeb ? 'Nahraj další screenshot.' : 'Vrať se do chatu a podrž tlačítko.'} Někdo tam pořád čeká.`);
  go(); // spravovat ho jde kdykoliv jindy, teď je na řadě chat
  if (account.canManage) $('go-note').textContent = nbsp('Zrušit to jde kdykoliv tady v nastavení.');
  fitBig();
}
