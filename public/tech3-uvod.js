// Úvodní stránka. Záběr nahoře řídí tech2.js, tady je to, co pokračuje pod ním: tlačítka podle zařízení, menu v ostrůvku, zkouška,
// jazyky, studio s detailem tlačítka, cenou a pozvánkou, otázky a závěr. O ceně, pozvánce a učení se píše, jen když je zapnuté placení.
import { film } from './tech3.js';
import { SCENES } from './ukazky.js';

const { L, R, END, calm, curve, isl } = film;
const $ = (id) => document.getElementById(id);
const html = document.documentElement;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (x, a, b) => clamp((x - a) / (b - a));
const ease = (t) => t * t * (3 - 2 * t);
const outC = (t) => 1 - (1 - t) ** 3;
const px = (n) => `${n.toFixed(2)}px`;
const wait = (ms) => new Promise((r) => { setTimeout(r, calm ? Math.min(ms, 60) : ms); });
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const odpovedi = (n) => (n === 1 ? 'odpověď' : n >= 2 && n <= 4 ? 'odpovědi' : 'odpovědí');
async function json(url) { try { const r = await fetch(url, { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch { return null; } }

const ua = navigator.userAgent;
const iphone = /iPhone|iPod/.test(ua);
const phone = iphone || /Android/i.test(ua) || (/Macintosh|iPad/.test(ua) && navigator.maxTouchPoints > 1);
// prohlížeč uvnitř jiné appky (odkaz ze storky na Instagramu a podobně); zkratka se z něj přidat nedá
const inApp = /Instagram|FBAN|FBAV|FB_IAB|FBIOS|Messenger|TikTok|musical_ly|Bytedance|Snapchat|Twitter|LinkedInApp|Line\//i.test(ua);

// ---------- pohyb jako v iOS ----------
const pop = (e) => { if (!calm) e.animate([{ transform: 'scale(0.4)', opacity: 0 }, { opacity: 1, offset: 0.14 }, { transform: 'none', opacity: 1 }], { duration: 614, easing: curve('--pop') }); };
/** Kde prvek je. Displej 3D telefonu je nakloněný, tam se měří v jeho vlastních bodech. */
function box(e) {
  if (!e.closest('.tel .chat')) return e.getBoundingClientRect();
  let x = 0, y = 0;
  for (let o = e; o && o.id !== 'try-app'; o = o.offsetParent) { x += o.offsetLeft; y += o.offsetTop; }
  return { top: y, right: x + e.offsetWidth, bottom: y + e.offsetHeight, width: e.offsetWidth };
}
/** Provede změnu a prvky, které se při ní posunuly, na nové místo dojedou na pružině. */
function shift(list, change) {
  const was = calm ? [] : [...list].filter((e) => e.getClientRects().length).map((e) => [e, box(e)]);
  change();
  for (const [e, a] of was) {
    if (!e.isConnected || !e.getClientRects().length) continue;
    const b = box(e), y = a.top - b.top;
    if (Math.abs(y) > 0.5 && Math.abs(y) < innerHeight) e.animate([{ transform: `translateY(${y}px)` }, { transform: 'none' }], { duration: 572, easing: curve('--spring') });
  }
}
/** Bublina vyletí z místa, kde byla nabídka nebo pole pro zprávu. */
function fly(e, from) {
  if (calm || !from) return;
  const b = box(e);
  e.animate([{ transform: `translate(${px(from.right - b.right)}, ${px(from.bottom - b.bottom)}) scale(${Math.min(1, from.width / b.width).toFixed(3)}, 1)`, transformOrigin: '100% 100%' }, { transform: 'none', transformOrigin: '100% 100%' }], { duration: 572, easing: curve('--spring') });
}

// ---------- oznámení nahoře ----------
let toastT = 0;
function toast(title, text, ms) {
  clearTimeout(toastT);
  const pn = el('div', 'pn'), body = el('span'), logo = Object.assign(new Image(), { src: 'img/logo.webp', alt: '' });
  body.append(el('b', '', title), text);
  pn.append(logo, body);
  $('toast').replaceChildren(pn);
  void pn.offsetWidth;
  pn.classList.add('show');
  toastT = setTimeout(untoast, ms);
}
function untoast() { clearTimeout(toastT); $('toast').firstElementChild?.classList.remove('show'); }

// ---------- hlavní tlačítka podle zařízení ----------
const adds = [...document.querySelectorAll('[data-add]')];
if (phone && !iphone) { // Android a iPad akční tlačítko nemají, stačí jim snímek chatu
  for (const a of adds) { a.href = '/napsat'; a.textContent = a.dataset.short === '' ? 'Nahrát chat' : 'Nahrát screenshot chatu'; }
  }
if (phone) for (const a of document.querySelectorAll('[data-alt]')) a.hidden = true; // kdo je na telefonu, už svoji cestu má
if (iphone && inApp) {
  for (const a of adds) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      location.href = `x-safari-https://${location.host}/navod${location.search}`; // i s kódem od kamaráda
      // když se Safari neotevřelo, stránka je pořád vidět: ukážeme ruční cestu
      setTimeout(() => { if (document.visibilityState === 'visible') toast('Tahle appka tě do Safari nepustila', 'Klepni vpravo nahoře na ⋯ a vyber Otevřít v externím prohlížeči.', 12000); }, 900);
    });
  }
}

// ---------- menu v ostrůvku ----------
{
  const b = $('islT'), menu = (on) => {
    if (on) isl.style.setProperty('--ih', px($('islM').offsetHeight + 52));
    isl.classList.toggle('open', on);
    b.setAttribute('aria-expanded', String(on));
  };
  b.addEventListener('click', () => { if (!isl.classList.contains('busy')) menu(!isl.classList.contains('open')); });
  document.addEventListener('pointerdown', (e) => { if (!isl.contains(e.target)) menu(false); });
  $('islM').addEventListener('click', () => menu(false));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') menu(false); });
  addEventListener('scroll', () => { if (isl.classList.contains('open')) menu(false); }, { passive: true });
}

// ---------- scény pod záběrem, které si půjčují plátno ----------
/** Scéna běží, jen když je vidět. V klidu se kreslí každý druhý snímek. */
function actor(X, step, draw, quiet) {
  const frame = (now) => {
    X.raf = 0;
    if (!X.on) return;
    const gap = now - X.last, dt = Math.min(0.034, gap / 1000 || 0.016), n = Math.ceil(dt / 0.009);
    X.last = now;
    film.pace(gap);
    for (let k = 0; k < n; k++) step(dt / n);
    const still = quiet();
    X.rest = !calm && still && !X.rest;
    if (!X.rest) draw(now);
    if (!calm || !still) X.raf = requestAnimationFrame(frame);
  };
  X.wake = () => { if (X.on && !X.raf && !document.hidden) { if (performance.now() - X.last > 120) X.last = performance.now() - 16; X.raf = requestAnimationFrame(frame); } };
  document.addEventListener('visibilitychange', X.wake);
}
/** Kriticky tlumená pružina (čas scény) a tlačítko, které telefonem trochu cukne. */
function spring(X, dt, w = 12) {
  const d = X.t - X.T, e = Math.exp(-w * dt), c = X.v + w * d;
  X.t = X.T + (d + c * dt) * e; X.v = (X.v - w * c * dt) * e;
  if (calm || (Math.abs(X.t - X.T) < 0.0004 && Math.abs(X.v) < 0.002)) { X.t = X.T; X.v = 0; }
  const pr = X.to ? 900 : 620, dr = X.to ? 44 : 30;
  X.vp += ((X.to - X.press) * pr - X.vp * dr) * dt; X.press += X.vp * dt;
  X.vk += (-X.kick * 190 - X.vk * 13 + (X.to - X.press) * 260) * dt; X.kick += X.vk * dt;
  film.ptr.x += (film.ptr.tx - film.ptr.x) * Math.min(1, dt * 5); film.ptr.y += (film.ptr.ty - film.ptr.y) * Math.min(1, dt * 5);
}
const pressed = (X) => Math.abs(X.vp) > 0.01 || Math.abs(X.vk) > 0.05 || Math.abs(X.to - X.press) > 0.01;
const rad = Math.PI / 180;

// ---------- vyzkoušení ----------
const EMOJI = /\p{Extended_Pictographic}\uFE0F?/gu;
/** Co je na jedné zprávě opravdu vidět. */
function habits(text) {
  const words = text.match(/\p{L}+/gu) || [];
  const marks = /[a-z]\p{M}/iu.test(text.normalize('NFD'));
  const bare = !marks && /\b(uz|neni|mam|mas|jeste|neco|vikend|prace|praci|unaven\w*|muzu|vcera|vecer|spat|dobre|ucit|skola|bezi|tezk\w*|spatn\w*|skvel\w*|uplne|hrozn\w*|dnesk?a uz|ctu|trosk\w*|porad|litam|nestiham)\b/i.test(text);
  return {
    short: words.length > 0 && words.length <= 6,
    long: words.length >= 15,
    small: /^\p{Ll}/u.test(text),
    big: /^\p{Lu}/u.test(text),
    marks,
    bare,
    dot: /[^.]\.$/.test(text),
    open: /[\p{L}\d)]$/u.test(text),
    laugh: text.match(/(?:^|\s)(x+d+|:d+|:\)+|;\)|haha+h?|lol)(?=\s|$|[.!])/i)?.[1] || null,
    emoji: [...new Set(text.match(EMOJI) || [])].slice(0, 2).join(''),
  };
}
function sentence(h) {
  const how = [h.short && 'krátce', h.small && 'malými písmeny', h.bare && 'bez háčků', h.marks && 's háčky'].filter(Boolean);
  const list = how.length > 1 ? `${how.slice(0, -1).join(', ')} a\u00a0${how.at(-1)}` : how[0];
  const end = [list && `Píšeš ${list}.`, h.dot ? 'Na konci děláš tečku.' : h.open && 'Tečku na konci nedáváš.', h.laugh && `Směješ se „${h.laugh}“.`, h.emoji && `Používáš ${h.emoji}.`].filter(Boolean);
  return end.slice(0, 3);
}

const trySec = $('zkus'), talk = $('talk'), app = $('try-app'), hold = $('try-hold');
const made = new Map(); // tón → slib odpovědi
const TONE = { auto: 'Podle chatu', flirt: 'Víc flirtu', humor: 'Víc humoru', short: 'Stručně', warm: 'Mile' };
// čím se zkouška ozve u koho (jména a zprávy jsou v ukazky.js)
const CALL = {
  kamarad: 'Kuba se bojí, že nežiješ', rande: 'Hlavně nepiš „dobrý, a\u00a0ty?“', prace: 'Klára čeká na\u00a0prezentaci a\u00a0ty taky', nabidka: 'Martin prodává reklamu, neutíkej',
  rodina: 'Píše máma, tak radši\u00a0hned', bazar: 'Někdo\u00a0chce\u00a0tvoje\u00a0kolo. A\u00a0slevu', email: 'Teď slušně, píše pan\u00a0Novák',
};
let scene = 'kamarad', said = '', turn = 0; // turn: když člověk začne znovu, staré odpovědi se zahodí
let mine = null; // bublina s napsanou odpovědí
let tel = false; // chat je displej 3D telefonu (počítač), jinak je přes celou šířku

function tails() { const b = [...talk.querySelectorAll('.b')]; b.forEach((e, k) => e.classList.toggle('notail', b[k + 1]?.classList.contains('me') === e.classList.contains('me'))); }
/** Přidá bublinu; `also` je změna pod chatem, která proběhne zároveň, takže se všechno posune jedním pohybem. */
function say(from, text, src, also) {
  const p = el('p', `b ${from}`, text ?? '');
  if (text === null) { p.classList.add('dots'); p.setAttribute('aria-label', 'píše'); p.append(el('i'), el('i'), el('i')); }
  shift([...talk.children, $('act')], () => { also?.(); talk.append(p); tails(); });
  if (src) fly(p, src); else pop(p);
  return p;
}
/** Co je pod chatem: pole s nabídkou, tlačítko, pole s vloženou odpovědí, nebo volba tónu. V telefonu zůstává pole pořád a klávesnice vyjede, jen když se píše. */
let below = 'write';
function only(id) {
  below = id;
  const has = { starts: id === 'write', write: id === 'write', 'try-hold': id === 'try-hold', glue: tel ? id !== 'write' : id === 'glue', after: id === 'after' };
  for (const x in has) $(x).hidden = !has[x];
  trySec.classList.toggle('typing', id === 'write');
}
function note(text, head) {
  const n = $('try-note');
  n.replaceChildren(...(head ? [el('b', '', head)] : []), text);
  if (!calm) n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
}
// ostrůvek, který pracuje: v telefonu ten jeho, na mobilu ostrůvek stránky
const work = (on) => { if (tel) { $('try-isl').classList.remove('done'); $('try-isl').classList.toggle('busy', on); } else { film.idleIsland(); isl.classList.toggle('busy', on); } };
const banner = (text) => { // odpověď přijde jako oznámení; z telefonu vyskočí ven k tobě
  if (!tel) { if (text) toast('blynkr · Zkopírováno', text, 4200); else untoast(); return; }
  if (text) $('try-ntf-t').textContent = text;
  $('try-ntf').classList.toggle('show', Boolean(text));
};

function write(tone) {
  if (!made.has(tone)) {
    made.set(tone, fetch('api/try', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: said, tone, scene }) })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((d) => { if (!d?.reply) made.delete(tone); return d?.reply ? d : null; }));
  }
  return made.get(tone);
}

async function start(text, src) {
  said = text.replace(/\s+/g, ' ').trim().slice(0, 160);
  if (!said) { $('try-text').focus({ preventScroll: true }); return; }
  const my = ++turn, from = box(src), [about, ...rest] = sentence(habits(said));
  made.clear();
  $('try-text').blur();
  say('me', said, from, () => { only('glue'); $('glue-t').textContent = ''; });
  write('auto'); // ať je odpověď hotová, než člověk tlačítko podrží
  await wait(560);
  if (my !== turn) return;
  if (about) note([...rest, 'To všechno na tebe práskla jedna zpráva.'].join(' '), about.replace(/\.$/, ''));
  await wait(900);
  if (my !== turn) return;
  const dots = say('them', null);
  await wait(1200);
  if (my !== turn) return;
  dots.remove();
  say('them', SCENES[scene].chat[1]);
  await wait(420);
  if (my !== turn) return;
  only('try-hold');
  pop(hold.firstElementChild);
  note('Teď podrž tlačítko a\u00a0blynkr odepíše stejně.', about?.replace(/\.$/, '') || 'Teď blynkr');
}

async function answer(tone) {
  const my = turn, ok = () => my === turn, moods = [...$('moods').children], redo = mine;
  for (const b of moods) { b.setAttribute('aria-pressed', String(b.dataset.tone === tone)); b.disabled = true; }
  banner();
  if (!redo) { only('glue'); $('glue-t').textContent = ''; }
  if (tel) film.snap(app, $('try-flash'), $('try-st'));
  work(true);
  const look = async () => { // blynkr si chat přečte odshora
    if (!tel || calm) { await wait(redo ? 420 : 760); return; }
    await wait(420);
    talk.classList.add('read');
    for (const m of [...talk.querySelectorAll('.b')].slice(-6)) { m.classList.add('now'); await wait(190); m.classList.remove('now'); if (!ok()) break; }
    talk.classList.remove('read');
  };
  const [d] = await Promise.all([write(tone), look()]);
  if (!ok()) return;
  if (!d) {
    work(false);
    for (const b of moods) b.disabled = false;
    note('Zkontroluj internet a\u00a0zkus to znovu.', 'Nejde se připojit');
    if (!redo) only('try-hold');
    return;
  }
  (tel ? $('try-isl') : isl).classList.add('done');
  await wait(420);
  if (!ok()) return;
  work(false);
  banner(d.reply);
  if (Z.row) film.wave(Z.row, L.vw, 1.9);
  if (redo) {
    await wait(900);
    if (!ok()) return;
    shift(talk.children, () => { redo.textContent = d.reply; });
    pop(redo);
    await wait(1500);
    if (!ok()) return;
    banner();
  } else {
    // stejně jako v telefonu: podržíš prst v poli, Vložit, odeslat
    await wait(Math.min(2600, 1200 + d.reply.length * 16));
    if (!ok()) return;
    banner();
    if (tel) await wait(320);
    const menu = $('glue-m');
    menu.classList.add('show');
    await wait(620);
    menu.classList.add('tap');
    await wait(130);
    menu.classList.remove('show', 'tap');
    if (!ok()) return;
    shift([...talk.children, $('act')], () => { $('glue-t').textContent = d.reply; });
    await wait(820);
    const go = $('glue').querySelector('.go');
    go.classList.add('tap');
    await wait(120);
    go.classList.remove('tap');
    if (!ok()) return;
    mine = say('me', d.reply, box($('glue')), () => { $('glue-t').textContent = ''; });
    await wait(700);
    if (!ok()) return;
    shift([...talk.children, $('act')], () => only('after'));
    [...moods, $('take'), $('retry')].forEach((b, k) => { if (!calm) b.animate([{ transform: 'scale(0.4)', opacity: 0 }, { opacity: 1, offset: 0.14 }, { transform: 'none', opacity: 1 }], { duration: 614, delay: k * 50, easing: curve('--pop'), fill: 'backwards' }); });
  }
  for (const b of moods) b.disabled = false;
  if (d.ready) note('Tuhle odpověď máme napsanou dopředu. V\u00a0telefonu ji napíše AI podle tvého chatu.', 'Takhle nějak to vypadá');
  else note('Napsala to AI podle jediné tvojí zprávy, v\u00a0telefonu jich uvidí celou obrazovku. Nic jsme si neuložili.', 'Zní to jako ty?');
}

function clock() { const d = new Date(); $('try-clock').textContent = $('qr-clock').textContent = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; } // na telefonu je opravdu tolik, kolik je
clock(); setInterval(clock, 15000);
const word = (text, data) => { const b = el('button', '', text); b.type = 'button'; Object.assign(b.dataset, data); return b; };
function again(first) {
  turn += 1; mine = null;
  banner(); work(false); talk.classList.remove('read'); $('glue-m').classList.remove('show', 'tap'); app.parentElement.querySelector('.shot')?.remove();
  const s = SCENES[scene], write = () => {
    talk.replaceChildren(el('p', 'day', `Dnes ${$('try-clock').textContent}`), el('p', 'b them', s.chat[0]));
    talk.classList.toggle('mail', Boolean(s.mail));
    $('with').textContent = s.who; $('try-i').textContent = s.who[0];
    $('starts').replaceChildren(...s.starts.map((t) => { const b = word(t); b.className = 'b me'; return b; }));
    $('moods').replaceChildren(...s.tones.map((t) => { const b = word(TONE[t], { tone: t }); b.setAttribute('aria-pressed', String(t === 'auto')); return b; }));
    $('try-text').value = '';
    only('write');
  };
  if (first) write(); else shift([$('act')], write);
  note(tel ? 'Vyber odpověď v\u00a0telefonu, nebo něco napiš. Ta klávesnice fakt funguje.' : 'Vyber odpověď, nebo napiš vlastní.', CALL[scene] || `Odepiš ${s.to}`);
  if (!first) [...talk.children, ...$('starts').children].forEach((e, k) => { if (!calm) e.animate([{ transform: 'scale(0.4)', opacity: 0 }, { opacity: 1, offset: 0.14 }, { transform: 'none', opacity: 1 }], { duration: 614, delay: k * 60, easing: curve('--pop'), fill: 'backwards' }); });
}
$('write').addEventListener('submit', (e) => { e.preventDefault(); start($('try-text').value, $('write')); });
$('starts').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) start(b.textContent, b); });
$('moods').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !b.disabled) answer(b.dataset.tone); });
$('retry').addEventListener('click', () => { again(); if (!phone) $('try-text').focus({ preventScroll: true }); });
$('scenes').replaceChildren(...Object.entries(SCENES).map(([id, s]) => { const b = word(s.pick, { scene: id }); b.setAttribute('aria-pressed', String(id === scene)); return b; }));
$('scenes').addEventListener('click', (e) => {
  const p = e.target.closest('button');
  if (!p || p.dataset.scene === scene) return;
  scene = p.dataset.scene;
  for (const b of $('scenes').children) b.setAttribute('aria-pressed', String(b === p));
  again();
  $('scenes').scrollTo({ left: p.offsetLeft - 20, behavior: calm ? 'auto' : 'smooth' }); // na mobilu je vybrané vidět celé
});

// klávesnice v telefonu: ukazuje, co píšeš, a dá se na ni i klikat (stejné rozložení jako česká na iPhonu)
const kb = $('kb'), field = $('try-text');
{
  const key = (o) => { const i = el('i', o.c || '', o.t || ''); if (o.k) { i.dataset.k = o.k; i.textContent = o.k; } if (o.do) i.dataset.do = o.do; if (o.svg) i.innerHTML = o.svg; return i; };
  const icon = (d, w = 23, more = '') => `<svg viewBox="0 0 24 24" width="${w}" height="${w}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/>${more}</svg>`;
  const rows = [...['qwertzuiop', 'asdfghjkl'].map((r) => [...r].map((k) => ({ k }))),
    [{ c: 'w', do: 'shift', svg: icon('M12 4 4.5 12.4H8.4V19.4H15.6V12.4H19.5Z') }, ...[...'yxcvbnm'].map((k) => ({ k })), { c: 'd', t: '´ˇ', do: 'mark' }, { c: 'w', do: 'back', svg: icon('M8.4 5.4H20A1.6 1.6 0 0 1 21.6 7V17A1.6 1.6 0 0 1 20 18.6H8.4L2.4 12ZM11.4 9.2 17 14.8M17 9.2 11.4 14.8') }],
    [{ c: 'n', t: '123' }, { c: 's', do: 'space' }, { c: 'n', do: 'send', svg: icon('M20 5.5V11A3 3 0 0 1 17 14H4.5M8.6 9.8 4.4 14 8.6 18.2') }]];
  kb.append(...rows.map((r) => { const d = el('div'); d.append(...r.map(key)); return d; }));
  kb.insertAdjacentHTML('beforeend', icon('M8.4 14.2A4.4 4.4 0 0 0 15.6 14.2M9 9.4V9.8M15 9.4V9.8', 27, '<circle cx="12" cy="12" r="9.4"/>') + icon('M5.6 11.2V12A6.4 6.4 0 0 0 18.4 12V11.2M12 18.4V21.4M8.6 21.4H15.4', 27, '<rect x="8.6" y="2.4" width="6.8" height="12.6" rx="3.4"/>'));
  const at = (q) => kb.querySelector(q), MARK = { ú: 'ů', e: 'é', é: 'ě', a: 'á', i: 'í', o: 'ó', u: 'ú', y: 'ý', c: 'č', r: 'ř', s: 'š', z: 'ž', n: 'ň', d: 'ď', t: 'ť' };
  const flash = (i) => { if (!i) return; clearTimeout(i.t); i.classList.add('on'); i.t = setTimeout(() => i.classList.remove('on'), 130); };
  const plain = (c) => c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const NAMED = { Backspace: '[data-do=back]', Enter: '[data-do=send]', ' ': '[data-do=space]', Shift: '[data-do=shift]' };
  field.addEventListener('keydown', (e) => { if (!tel) return; const k = plain(e.key); flash(at(NAMED[e.key] || (/^[a-z]$/.test(k) ? `[data-k=${k}]` : e.key.length === 1 ? '.n' : '#nic'))); });
  kb.addEventListener('pointerdown', (e) => { // pole si nechá kurzor, jako když ťukáš na skutečnou
    e.preventDefault();
    const i = e.target.closest('i');
    if (!i || below !== 'write') return;
    flash(i);
    let t = field.value; const up = kb.classList.contains('up'), last = t.slice(-1);
    if (i.dataset.k) { t += up ? i.dataset.k.toUpperCase() : i.dataset.k; kb.classList.remove('up'); }
    else if (i.dataset.do === 'space') t += ' ';
    else if (i.dataset.do === 'back') t = [...t].slice(0, -1).join('');
    else if (i.dataset.do === 'mark') { const m = MARK[last.toLowerCase()]; if (m) t = t.slice(0, -1) + (last === last.toLowerCase() ? m : m.toUpperCase()); }
    else if (i.dataset.do === 'shift') kb.classList.toggle('up');
    else if (i.dataset.do === 'send') { start(t, $('write')); return; }
    if (t.length <= 160) field.value = t;
    field.focus({ preventScroll: true });
  });
}

// okraj telefonu se u akčního tlačítka vyboulí, jako když ho opravdu zmáčkneš
const edge = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
edge.setAttribute('class', 'edge'); edge.setAttribute('viewBox', '0 0 12 170'); edge.setAttribute('width', '12'); edge.setAttribute('height', '170'); edge.setAttribute('aria-hidden', 'true');
edge.append(document.createElementNS('http://www.w3.org/2000/svg', 'path'));
edge.firstChild.setAttribute('d', 'M0 0C0 34 11 40 11 85S0 136 0 170Z');
document.body.append(edge);
{
  let timer = 0;
  const push = (on) => { // tlačítko na 3D telefonu se zamáčkne a slovo na zemi se přikrčí
    hold.classList.toggle('down', on);
    if (phone) edge.classList.toggle('on', on);
    if (Z.row) film.squeeze(Z.row, L.vw, on ? -0.3 : 0);
    Z.to = on ? 1 : 0; Z.wake();
  };
  const go = () => { clearTimeout(timer); timer = 0; push(false); navigator.vibrate?.(12); answer('auto'); };
  hold.addEventListener('pointerdown', (e) => { if (e.button) return; push(true); timer = setTimeout(go, 450); });
  for (const t of ['pointerup', 'pointerleave', 'pointercancel']) hold.addEventListener(t, () => { if (timer) { clearTimeout(timer); timer = 0; push(false); } });
  hold.addEventListener('click', () => { if (!hold.hidden) go(); }); // stačí i klepnout, nebo Enter
  hold.addEventListener('contextmenu', (e) => e.preventDefault());
}

// studio kolem zkoušky: na zemi stojí obří „Zkus to.“ a vpravo telefon, na mobilu je slovo na zdi nad chatem
const Z = { t: -1, T: -1, v: 0, on: false, raf: 0, last: 0, rest: false, press: 0, vp: 0, to: 0, kick: 0, vk: 0, a: null, b: null, row: null, holdW: 0 };
function tryLayout() {
  const was = tel, { vw, vh, sh, m, U, edge: side } = L;
  tel = Boolean(film.studio) && !m;
  if (tel !== was) {
    trySec.classList.toggle('tel', tel);
    hold.className = tel ? 'hold' : 'press'; hold.removeAttribute('style');
    if (tel) { trySec.append(hold); $('try-note').after($('after')); } else { $('glue').before(hold); $('act').append($('after')); $('scene').style.transform = ''; }
    again(true);
  }
  if (!film.studio) return;
  Z.row ||= film.letters('Zkus to', film.BLACK);
  if (m) {
    const em = Math.min((vw - 2 * side) / Z.row.wide, sh * 0.13), base = 68 + 0.74 * em;
    film.hang(Z.row, em, side, base);
    trySec.style.setProperty('--ty', px(base + 0.2 * em));
    return;
  }
  Z.a = film.pose(vw * 0.255, sh * 0.012, 0.97 * U, 1.5, 17, 2.2);
  Z.b = film.pose(vw * 0.365, sh * 0.1, 0.97 * U, -8, 74, 12);
  const em = Math.min((vw * 0.555 - side) / Z.row.wide, sh * 0.3);
  film.hang(Z.row, em, side);
  trySec.style.setProperty('--wy', px(vh - Z.row.y1 + 0.76 * em + sh * 0.035));
  Z.holdW = hold.offsetWidth || Z.holdW;
}
actor(Z, (dt) => {
  spring(Z, dt, 9);
  if (Z.row) film.follow(Z.row, Math.min(0, Z.t) * Z.row.go * 0.62, dt, Z.last);
}, (now) => {
  langStill();
  const { vw, vh, m } = L, idle = calm ? 0 : 1, look = { white: 1, aim: [m ? 0 : -0.05 * vw, -0.18 * L.sh] };
  if (m || !tel) { film.shoot(look, [Z.row], null); return; }
  const p = film.mix(Z.b, Z.a, ease(clamp(1 + Z.t)));
  p.ry += ((film.ptr.x - 0.3) * 4 * idle + Math.sin(now * 0.0006) * 0.7 * idle + Z.kick * 0.8) * rad;
  p.rx += (Math.cos(now * 0.0005) * 0.5 * idle - film.ptr.y * 2.2 * idle + Math.max(0, Z.t) * 9) * rad;
  p.y += Math.sin(now * 0.0009) * 2.5 * idle;
  p.press = Z.press * 2.7; p.shadow = 1; p.sheen = 0.8; p.night = 0;
  film.shoot(look, [Z.row], p);
  $('scene').style.transform = $('try-lift').style.transform = film.matrix(p, vw, vh);
  if (!hold.hidden) {
    const [x, y] = film.project(p, { x: -218, y: -256, z: 0 }, vw, vh);
    Z.holdW ||= hold.offsetWidth;
    hold.style.transform = `translate(${px(x - Z.holdW)}, ${px(y)})`;
  }
}, () => Z.t === Z.T && !Z.row?.busy && !pressed(Z));
again(true);

// ---------- jazyky: v poli je český koncept, blynkr ho přeloží a zkopíruje ----------
const LANGS = [
  ['Hi, did you settle in okay?\u00a0🙂', "All good, just can't get the hot water working"],
  ['Hallo, hat mit dem Check-in alles geklappt?\u00a0🙂', 'Alles super, nur das warme Wasser läuft nicht'],
  ['Hola, ¿todo bien con el apartamento?\u00a0🙂', 'Todo genial, solo que no sale agua caliente'],
];
const lq = $('lq'), la = $('la'), laT = $('laT'), langs = [...$('langs').children];
// neviditelné kopie drží výšku nejdelšího jazyka, takže při přepnutí nic neposkočí
for (const [q, a] of LANGS) {
  const sq = el('p', 'b them lang-ghost', q), sa = el('span', 'lang-ghost', a);
  sq.setAttribute('aria-hidden', 'true'); sa.setAttribute('aria-hidden', 'true');
  $('lqS').append(sq); $('laS').append(sa);
}
let lang = 0, lTok = 0;
// Tři pozdravy stojí ve stejném modrém studiu jako zbytek stránky. Bílý je ten, na který se zrovna odpovídá, ostatní jsou natřené do modra. Plátno mají scény jen jedno, tahle si z něj bere hotový obraz.
const jaz = $('jazyky'), jCv = $('jCv');
const J = { t: 0, T: 0, v: 0, on: false, raf: 0, last: 0, rest: false, press: 0, vp: 0, to: 0, kick: 0, vk: 0, rows: [], at: [], em: 0, z: 1, base: 0, busy: false, still: false, stale: false };
const along = (f) => { const i = clamp(Math.floor(J.t), 0, J.at.length - 2), a = f(J.at[i]); return a + (f(J.at[i + 1]) - a) * (J.t - i); };
const langPan = () => (L.m ? L.edge - along((a) => a.left) : 0); // na mobilu je vidět jedno slovo, kamera popojede
function langLayout() {
  if (!film.studio || !jCv) return;
  const { vw, sh, m, edge } = L, wide = vw - 2 * edge, gap = 0.55;
  if (!J.rows.length) J.rows = langs.map((b) => film.letters(b.lastElementChild.textContent));
  const sizes = J.rows.map((r) => r.wide), fl = sh * (m ? 0.075 : 0.09), em = J.em = m ? Math.min(wide / Math.max(...sizes), sh * 0.135) : Math.min(wide / (sizes.reduce((a, b) => a + b) + gap * 2), sh * 0.22);
  for (const [n, v] of [['--pb', fl + em * 1.22], ['--fl', fl], ['--em', em]]) jaz.style.setProperty(n, px(v));
  // slova stojí kousek od spodní hrany, aby měly stíny kam dopadnout; o to se studio oddálí
  film.hang(J.rows[0], em, edge);
  const half = L.vh / 2, z = J.z = (sh * (1 - fl / sh) - half) / (J.rows[0].y1 - half), mid = vw / 2;
  J.base = half + (J.rows[0].y1 - half) * z;
  let left = edge;
  J.at = J.rows.map((row, k) => {
    film.hang(row, em / z, mid + (left - mid) / z);
    const w = row.wide * em, a = { left };
    row.g ??= k === J.T ? 1 : 0; // 1 = bílé, 0 = natřené do modra
    langs[k].style.setProperty('--x', px(left)); langs[k].style.setProperty('--w', px(w));
    left += w + gap * em;
    return a;
  });
  jCv.style.height = px(L.vh); jCv.style.top = px(jaz.offsetHeight - fl - J.base);
  J.stale = true;
}
function langDraw() {
  const { vw, sh, m } = L, pan = langPan();
  for (const row of J.rows) row.ink = [row.g, 0.6 + 0.4 * row.g, 0.79 + 0.21 * row.g, 0];
  film.shoot({ zoom: J.z, lit: 1, aim: [-0.14 * vw, -0.16 * sh] }, J.rows, null);
  const g = $('gl');
  if (jCv.width !== g.width || jCv.height !== g.height) { jCv.width = g.width; jCv.height = g.height; }
  jCv.getContext('2d').drawImage(g, 0, 0);
  if (m) $('langs').style.setProperty('--pan', px(pan));
}
/** Obraz pro chvíle, kdy plátno drží sousední scéna. Ta si hned potom kreslí svoje, takže nic neproblikne. */
function langStill() {
  if (!J.stale || !J.rows.length) return;
  J.stale = false;
  J.rows.forEach((row, k) => { row.cold = true; row.g = k === J.T ? 1 : 0; film.follow(row, langPan() / row.p / J.z, 0.001, 0); });
  langDraw();
}
function langTo(k) {
  J.T = k; J.still = false;
  if (J.on) J.wake(); else { J.t = k; J.v = 0; J.stale = true; }
}
actor(J, (dt) => {
  if (!J.at.length) return;
  spring(J, dt, 6.5); film.swing();
  J.busy = J.t !== J.T || film.sun.busy;
  J.rows.forEach((row, k) => {
    const to = k === J.T ? 1 : 0;
    row.g = Math.abs(to - row.g) < 0.004 ? to : row.g + (to - row.g) * (1 - Math.exp(-dt * 11));
    film.follow(row, langPan() / row.p / J.z, dt, J.last); J.busy ||= row.busy || row.g !== to;
  });
}, () => { if (J.at.length && (J.busy || J.stale || !J.still)) { J.still = !J.busy; J.stale = false; langDraw(); } }, () => !J.busy);
async function speak(k, fast) {
  const my = ++lTok, ok = () => my === lTok;
  lang = k;
  langs.forEach((b, i) => b.setAttribute('aria-pressed', String(i === k)));
  langTo(k);
  const [q, a] = LANGS[k];
  lq.textContent = q;
  if (calm) {
    laT.textContent = a;
    la.classList.remove('gone');
    return;
  }
  if (!fast) {
    // při prvním příchodu už anglická ukázka stojí hotová, další jazyk přijde po chvilce
    laT.textContent = a;
    la.classList.remove('gone');
    await wait(3400); if (!ok()) return;
    speak((k + 1) % LANGS.length, true);
    return;
  }
  lq.getAnimations().forEach((x) => x.cancel());
  la.getAnimations().forEach((x) => x.cancel());
  pop(lq);
  la.classList.add('gone');
  await wait(360); if (!ok()) return;
  isl.classList.add('busy');
  await wait(480); if (!ok()) return;
  isl.classList.add('done');
  await wait(240); if (!ok()) return;
  film.idleIsland();
  laT.textContent = a;
  la.classList.remove('gone');
  pop(la);
  if (J.on && J.rows[k]) film.wave(J.rows[k], L.edge, 1.15); // odpověď je tu, slovo poskočí
  await wait(4200); if (!ok()) return;
  speak((k + 1) % LANGS.length, true);
}
langs.forEach((b, k) => b.addEventListener('click', () => { film.idleIsland(); speak(k, true); }));
let talking = false;
new IntersectionObserver(([e]) => {
  if (e.isIntersecting && !talking) { talking = true; speak(lang, false); }
  else if (!e.isIntersecting && talking) { talking = false; lTok++; laT.textContent = LANGS[lang][1]; la.classList.remove('gone'); film.idleIsland(); }
}, { rootMargin: '0px 0px -18% 0px' }).observe(document.querySelector('.lang-c'));

// ---------- studio podruhé: detail tlačítka, cena, pozvánka ----------
const pinned = $('studio'), pin = $('pin'), tag = $('tag'), stA = $('stA'), stB = $('stB'), stC = $('stC'), qrS = $('qrS');
// price a inv říkají, kolikátý obraz to je (0 = není)
const K = { t: -2, T: -2, v: 0, on: false, raf: 0, last: 0, rest: false, press: 0, vp: 0, to: 0, kick: 0, vk: 0, day: true, hit: false, beam: film.makeBeam(), bx: 0, by: 0, next: 0, a: null, b: null, c: null, d: null, rows: [], gain: [], plus: [10, 5], price: 0, inv: 0, end: 1 };
/** Čísla vedle sebe na zemi; popisek je vždy nad svým číslem. Vrací velikost písma. */
function onFloor(rows, notes, wide, max) {
  const gap = 0.55, side = L.edge, em = Math.min(rows[1] ? wide / (rows[0].wide + rows[1].wide + gap) : wide * 0.6, max);
  film.hang(rows[0], em, side);
  if (rows[1]) film.hang(rows[1], em, side + (rows[0].wide + gap) * em);
  rows.forEach((row, k) => { notes[k].style.top = ''; notes[k].style.setProperty('--b', px(L.sh * 0.065 + em * 0.86)); notes[k].style.setProperty('--x', px(k ? (rows[0].wide + gap) * em : 0)); });
}
// Cena: pět lidí čeká na odpověď a jeden po druhém se uklidní. Karta spadne na hromádku a starší pod ní ustoupí. Na mobilu a v nízkém okně je hromádka jedna (`one`), jinak má každý svou.
const lide = $('lide'), cards = [...lide.querySelectorAll('.pn')];
let crowdOn = false, crowdTok = 0;
const piled = () => lide.classList.contains('one');
function pileUp(one) { if (one !== piled()) { crowd(false); lide.classList.toggle('one', one); } }
function land(c) {
  const pile = (piled() ? cards : [...c.parentElement.children]).filter((e) => e.classList.contains('in'));
  c.style.setProperty('--d', 0); c.classList.add('in');
  pile.forEach((e, k) => { const d = pile.length - k; e.style.setProperty('--d', Math.min(d, 2)); e.classList.toggle('deep', d > 2); });
}
async function crowd(on) {
  if (on === crowdOn) return;
  crowdOn = on; const my = ++crowdTok, ok = () => my === crowdTok, who = [...lide.children].filter((e) => !e.hidden).map((e) => e.children);
  if (!on) { cards.forEach((c) => c.classList.remove('in', 'deep')); return; }
  if (calm) { who.forEach((w) => [...w].forEach(land)); return; }
  if (piled()) for (const w of who) { land(w[0]); await wait(760); if (!ok()) return; land(w[1]); await wait(1000); if (!ok()) return; }
  else {
    for (const w of who) { land(w[0]); await wait(95); if (!ok()) return; }
    await wait(900);
    for (const w of who) { if (!ok()) return; land(w[1]); await wait(620); }
    if (!ok()) return;
  }
  film.wave(K.rows[0], 0, 1.3); K.wake(); // všichni v klidu a stálo to 0 Kč
}
function studioLayout() {
  if (!film.studio) return;
  const { vw, vh, sh, m, U } = L, side = L.edge, wide = vw - 2 * side;
  // telefon leží šikmo přes scénu, hrana s tlačítkem je nejblíž; při odjezdu se vysune ven po své délce
  if (m) {
    K.a = film.aim(film.pose(0, 0, 2 * U, 10, 88, -76), { x: -214, y: -273, z: 0 }, vw * 0.56, sh * 0.83);
    K.b = { ...K.a, x: K.a.x + vw * 2, y: K.a.y + sh * 0.5, ry: 60 * rad };
  } else {
    const slim = clamp((1.6 - vw / sh) / 0.3); // okno skoro do čtverce: telefon ustoupí textu
    K.a = film.aim(film.pose(0, 0, (2.5 - 0.35 * slim) * U, 8, 58, -72), { x: -214, y: -273, z: 0 }, vw * (0.73 + 0.05 * slim), sh * (0.63 + 0.06 * slim));
    K.b = { ...K.a, x: K.a.x + vw * 1.15, y: K.a.y + sh * 0.5, ry: 36 * rad };
  }
  K.tagW = tag.offsetWidth;
  if (K.price) {
    lide.hidden = false;
    if (!K.rows.length) K.rows = [$('n0'), $('n1')].filter((e) => e.textContent).map((e) => film.letters(e.textContent.replace(/\u00a0/g, ' ')));
    const [zero] = K.rows, cost = [...stB.querySelectorAll('.cost')].filter((e) => !e.hidden);
    if (m) {
      // na mobilu jsou obě částky natřené na zdi pod sebou, popisek vždy hned pod svojí
      const head = stB.querySelector('h2'), under = head.offsetTop + head.offsetHeight;
      pileUp(true); lide.style.setProperty('--lt', px(under + 14));
      const pile = lide.offsetHeight * 1.24 + 20; // i s okraji starších karet
      lide.hidden = sh - under - pile < 300;
      const top = under + (lide.hidden ? 0 : pile), room = sh - top - 20, em = Math.min(wide / zero.wide, room * 0.3);
      K.rows.forEach((row, k) => {
        const e = Math.min(em, wide / row.wide), base = top + room * (k ? 0.53 : 0.04) + row.w.up * e + 6;
        film.hang(row, e, side, base);
        cost[k].style.setProperty('--b', 'auto'); cost[k].style.setProperty('--x', '0px'); cost[k].style.top = px(base + 0.1 * e);
      });
    } else {
      onFloor(K.rows, cost, wide, sh * 0.42);
      // nadpis stojí hned nad popisky, ať k cenám patří
      const hb = parseFloat(cost[0].style.getPropertyValue('--b')) + cost[0].offsetHeight + 1.96 * parseFloat(getComputedStyle(stB.querySelector('h2')).fontSize) / 6.2;
      stB.style.setProperty('--hb', px(hb));
      // pět zpráv vedle něj nad druhou částkou; do nízkého okna se vejdou jen na jedné hromádce
      const x = K.rows[1] ? parseFloat(cost[1].style.getPropertyValue('--x')) : wide * 0.52, lf = Math.min(18 * U, (sh - hb - 88) / 24.6, (wide - x) / 22.5);
      pileUp(lf < 12.5); lide.style.setProperty('--x', px(x)); lide.style.setProperty('--lf', px(piled() ? Math.max(14, 18 * U) : lf));
    }
  }
  if (K.inv) {
    const text = stC.firstElementChild, under = text.offsetTop + text.offsetHeight;
    if (m) { // telefon vykukuje zdola, kód na něm musí být vidět celý
      K.gain = [];
      const k = clamp(Math.min((sh - under - 18) / 536, (vw * 0.9) / 434), 0.34, 1);
      K.c = film.aim(film.pose(0, 0, k, -4, -7, -1.5), { x: 0, y: -451, z: 0 }, vw * 0.5, under + 18);
    } else {
      K.c = film.pose(vw * 0.255, sh * 0.012, 0.915 * U, -2, -15, -2);
      K.gain = K.gain.length ? K.gain : K.plus.map((n) => film.letters(`+${n}`));
      onFloor(K.gain, stC.querySelectorAll('.gain'), vw * 0.575 - side, Math.max(sh * 0.14, Math.min(sh * 0.4, (sh * 0.935 - under - 62) / 0.86)));
    }
    K.d = { ...K.c, x: K.c.x + vw * (m ? 0.1 : 0.16), y: K.c.y + sh * 1.15, ry: -64 * rad, rz: -16 * rad }; // odkud telefon přijede
  }
}
// Do scény se vjede potmě a detail telefonu kreslí jen světlo po hraně. Když nadpis dosedne, tlačítko se zmáčkne a od něj se rozsvítí studio.
function dusk(on) { K.day = !on; pinned.classList.toggle('night', on); if (K.on && film.over) film.tint({ bg: on ? '#000E20' : '#00C2F5' }); }
if (film.studio && !calm) dusk(true);
const lines = [...stA.querySelectorAll('h2, .sub, .btn, .tlink, .tiny')];
function pinLight() {
  if (K.day) { if (K.T < -0.9 && !calm) dusk(true); return; }
  if (K.hit || K.beam.on) return;
  if (K.T > 0.4) { dusk(false); return; } // přišel odkazem rovnou na cenu nebo zdola
  if (K.t < -0.04) return;
  K.hit = true; K.to = 1; K.next = K.last + 4600;
  setTimeout(() => { K.hit = false; if (K.day) return; pinned.classList.remove('night'); K.beam.start(K.bx, K.by, lines, () => dusk(false)); K.wake(); }, 110);
  setTimeout(() => { K.to = 0; K.wake(); }, 420);
}
function pinStep(dt) {
  spring(K, dt); pinLight();
  K.busy = K.hit || K.beam.on || film.sun.busy;
  // čísla: každé přijede zprava, a když se jde dál, odjede doleva
  for (const [rows, at] of [[K.rows, K.price], [K.gain, K.inv]]) rows.forEach((row, k) => {
    const o = K.t - at, go = o < 0 ? 1.15 + 0.5 * k : 1.65 - 0.5 * k;
    if (at && Math.abs(o) < 1.2) { film.follow(row, -(o < 0 ? Math.max(o, -1.2) : clamp(o - 0.08, 0, 1.2)) * row.go * go, dt, K.last); K.busy ||= row.busy; } else row.cold = true;
  });
  // tlačítko se samo zmáčkne, ať je vidět, že je skutečné
  if (!calm && K.day && K.t > -0.12 && K.t < 0.3 && K.last > K.next) { K.next = K.last + 3600; K.to = 1; setTimeout(() => { K.to = 0; }, 420); }
}
function pinDraw(now) {
  langStill();
  const { vw, vh } = L, t = K.t, next = K.price || K.inv, idle = calm ? 0 : 1;
  const off = next ? ease(seg(t, 0.28, 0.95)) : 0, on = K.inv ? ease(seg(t, K.inv - 0.74, K.inv - 0.04)) : 0;
  const p = on > 0 ? film.mix(K.d, K.c, on) : film.mix(K.a, K.b, off);
  // odlesky po hraně přeběhnou, jak scéna přijíždí a jak hne kurzorem
  p.ry += ((on > 0 ? 0 : t < 0 ? t * 26 : t * 9) + film.ptr.x * (on > 0 ? 3 : 5) * idle + Math.sin(now * 0.0006) * 1.3 * idle + K.kick * 0.6) * rad;
  p.rx += (Math.cos(now * 0.0005) * 0.9 * idle - film.ptr.y * 3 * idle) * rad;
  p.y += Math.sin(now * 0.0009) * 3 * idle;
  p.press = K.press * 2.7; p.shadow = 1; p.sheen = on > 0 ? 0.7 : 1; p.night = 0;
  const rows = [];
  if (K.price && t > K.price - 1.1 && t < K.price + 1.1) rows.push(...K.rows);
  if (K.inv && t > K.inv - 1.1) rows.push(...K.gain);
  film.shoot({ wave: K.beam.frame(now), lit: K.day ? 1 : 0, deep: film.DEEP, aim: [-0.14 * vw, -0.16 * L.sh] }, rows, off < 0.999 || on > 0 ? p : null);
  film.show(qrS, on > 0);
  if (on > 0) qrS.style.transform = film.matrix(p, vw, vh);
  const text = (e, a) => { film.show(e, a > 0); e.style.opacity = a; }, a = next ? 1 - seg(t, 0.2, 0.42) : 1;
  text(stA, a);
  text(stB, K.price ? seg(t, 0.62, 0.86) * (K.inv ? 1 - seg(t, 1.14, 1.34) : 1) : 0);
  text(stC, K.inv ? seg(t, K.inv - 0.36, K.inv - 0.12) : 0);
  const shown = K.price && !lide.hidden; // bez pozvánky je cena poslední obraz a karty na ní zůstanou
  if (shown && t > 0.8 && (t < 1.3 || !K.inv)) crowd(true); else if (!shown || t < 0.62 || (K.inv && t > 1.36)) crowd(false);
  film.show(tag, a > 0.02);
  if (a > 0.02) {
    const [x, y] = film.project(p, { x: -219, y: -273, z: 0 }, vw, vh);
    K.bx = x; K.by = y;
    tag.style.opacity = a; tag.style.transform = `translate(${px(x - K.tagW)}, ${px(y)})`;
  }
}
actor(K, pinStep, pinDraw, () => K.t === K.T && !K.busy && !pressed(K));
if (!film.studio) { stC.append(qrS); stB.prepend($('cena')); stC.prepend($('pozvi')); } // bez 3D jsou části pod sebou a kód je vedle textu
// Ostrý web prodává, proto má cena i pozvánka svoje místo hned. Když server odpoví jinak, zase zmizí.
const plan = { price: true, inv: true };
function stages(o) {
  Object.assign(plan, o);
  for (const e of document.querySelectorAll('[data-price], [data-billing]')) e.hidden = !plan.price;
  for (const e of document.querySelectorAll('[data-inv]')) e.hidden = !plan.inv;
  const n = 1 + plan.price + plan.inv;
  pinned.style.setProperty('--n', film.studio ? (n > 1 ? n + 0.42 : 1.3) : 1);
  pinned.style.setProperty('--iv', plan.price ? 2 : 1);
  K.end = n > 1 ? n + 0.42 : 1.3;
}
stages({ price: true, inv: true });

// ---------- scroll: která část je na řadě ----------
const parts = [
  { el: trySec, name: 'Zkus to', bg: '#F3F9FC' }, { el: $('jazyky'), name: 'Jazyky', bg: '#000000' }, { el: pinned, name: 'Akční tlačítko', bg: '#00C2F5' },
  { el: $('otazky'), name: 'Otázky', bg: '#ffffff' },
];
const last = $('endbox');
/** Když nad čtenářem něco přibude nebo zmizí, stránka se posune o stejný kus, takže čte dál na stejném místě. */
function keep(change) {
  const at = [...parts.map((p) => p.el), last].findLast((e) => e.getClientRects().length && e.getBoundingClientRect().top < innerHeight / 2), y = at?.getBoundingClientRect().top;
  change();
  const d = at?.getClientRects().length ? at.getBoundingClientRect().top - y : 0;
  if (Math.abs(d) > 0.5) scrollBy({ top: d, behavior: 'instant' });
}
let part = null, ended = false, queued = false, freeName = '5 odpovědí zadarmo';
let spot = null; // kde čtenář je: část a jak hluboko v ní
function scrolled() {
  queued = false;
  const y = scrollY, top = END * L.sh;
  html.classList.toggle('free', y > top + L.vh - 3); // pod záběrem se už nepřitahuje, list se posouvá volně
  if (film.studio) { // plátno patří scéně, která je zrovna vidět; mezi nimi zůstane, kde bylo
    const r = pinned.getBoundingClientRect(), q = trySec.getBoundingClientRect(), seen = (c) => c.top < L.vh - 24 && c.bottom > 0;
    K.T = -r.top / L.vh; Z.T = clamp(-q.top / L.vh, -1, 1);
    const own = seen(r) && K.T < K.end + 0.01 ? K : seen(q) ? Z : null; // za K.end už studio celé zakryl list s otázkami
    film.dy = own === Z ? q.top : own ? Math.max(0, r.top) : 0;
    if (own || y < top + 40) film.lend(own === K ? pin : own ? trySec : null);
    for (const X of [K, Z]) {
      const on = own === X;
      if (on && !X.on) { X.on = true; X.t = X.T; X.v = 0; X.next = 0; if (X === K) { studioLayout(); pinDraw(performance.now()); } else if (X.row) X.row.cold = true; }
      X.on = on; X.wake();
      if (!on && X === K) crowd(false); // i když se ze scény skočí odkazem pryč
    }
    J.on = !own && J.at.length > 0 && seen(jaz.getBoundingClientRect()); J.wake();
  }
  const set = $('set');
  if (set.clientWidth === L.vw && Math.abs(set.clientHeight - L.vh) < 2) { // po změně velikosti okna platí ještě poslední místo z předtím
    const e = y > top + 2 && [...parts.map((p) => p.el), last].findLast((x) => x.getClientRects().length && x.getBoundingClientRect().top < 2);
    spot = e ? { e, k: -e.getBoundingClientRect().top / (e === pinned ? L.vh : e.offsetHeight) } : null;
  }
  // závěr odkryje odjíždějící list
  const e = last.getBoundingClientRect(), left = clamp((e.bottom - L.vh) / L.vh);
  film.show($('sEnd'), e.top < 2);
  if (e.top < 2) film.drawEnd(left, outC(1 - left));
  if (left < 0.12 && !ended) { ended = true; setTimeout(() => film.flash($('sEnd')), 500); setTimeout(() => $('sEnd').classList.toggle('lit', ended), 1380); } else if (left > 0.6 && ended) { ended = false; $('sEnd').classList.remove('lit'); } // auta mrknou a zůstanou svítit
  // text ostrůvku a barva lišty prohlížeče
  let now = null;
  if (y > top + L.vh * 0.55) {
    now = left < 0.55 ? { name: freeName, bg: '#000000' } : parts.findLast((p) => !p.el.hidden && p.el.getBoundingClientRect().top < L.sh * 0.45) || parts[0];
    if (now.el === pinned && K.inv && K.T > K.inv - 0.4) now = { name: 'Pozvi kamaráda', bg: '#00C2F5' };
    else if (now.el === pinned && K.price && K.T > 0.6) now = { name: 'Cena', bg: '#00C2F5' };
  }
  film.over = !!now;
  html.classList.toggle('under', y > top + 2);
  html.classList.toggle('dim', now?.bg === '#000000');
  if (now?.name !== part?.name) { part = now; const a = now || film.scene(); if (a) { film.label(a.name || 'blynkr'); film.tint(a); } }
}
const onScroll = () => { if (!queued) { queued = true; requestAnimationFrame(scrolled); } };
addEventListener('scroll', onScroll, { passive: true });
/** Při změně velikosti okna nebo otočení telefonu zůstane čtenář u toho, co zrovna čte. */
film.spot = () => { if (spot) scrollTo({ top: spot.e.getBoundingClientRect().top + scrollY + spot.k * (spot.e === pinned ? L.vh : spot.e.offsetHeight), behavior: 'instant' }); return !!spot; };
film.after = () => { tryLayout(); langLayout(); studioLayout(); part = null; scrolled(); };
film.begun.then(() => { tryLayout(); langLayout(); studioLayout(); scrolled(); });

// ---------- otázky: chat, ve kterém odpovídá blynkr sám za sebe ----------
{
  const list = [...$('qas').children].map((d) => ({ q: d.querySelector('summary .b').textContent, a: d.querySelector('.qa-a .b') })), log = $('askL'), pills = $('askQ');
  /** Otázka, odpověď a kdo odpovídá. */
  const talk = (x) => {
    const d = el('div'), a = el('div', 'b them');
    a.append(...[...x.a.children].map((p) => p.cloneNode(true)));
    d.append(el('p', 'b me', x.q), a, Object.assign(new Image(), { src: 'img/logo.webp', alt: '', className: 'ask-av' }));
    return d;
  };
  list.forEach((x, k) => { x.b = el('button', 'b me', x.q); x.b.type = 'button'; x.b.addEventListener('click', () => ask(k)); });
  pills.append(...list.map((x) => x.b)); // otázky drží přesné pořadí na počítači i na mobilu
  /** Co se do chatu nevejde, nahoře zmizí, jako když se odroluje. Bubliny, které v něm zrovna jsou, zešednou. */
  function trim() {
    const gap = parseFloat(getComputedStyle(log).rowGap) || 0, room = log.clientHeight + 2, one = innerWidth <= 900;
    let h = 0;
    for (const d of [...log.children].filter((e) => !e.classList.contains('out')).reverse()) {
      h += d.offsetHeight;
      if ((one || h > room) && d !== log.lastElementChild) {
        if (calm) d.remove(); else {
          d.style.top = px(d.offsetTop); d.classList.add('out');
          d.animate([{ opacity: 1 }, { transform: 'translateY(-36px)', opacity: 0 }], { duration: 240, easing: 'ease-out', fill: 'forwards' }).finished.then(() => d.remove(), () => d.remove());
        }
      }
      h += gap;
    }
    for (const x of list) x.b.setAttribute('aria-pressed', String(!!x.d?.isConnected && !x.d.classList.contains('out')));
  }
  let tok = 0, finish = null, asked = false;
  async function ask(k) {
    const my = ++tok, x = list[k], d = talk(x), [q, a, av] = d.children, from = x.b.getBoundingClientRect();
    finish?.(); // rozepsaná odpověď se ukáže hned
    asked = true;
    // odpověď má svoje místo rovnou, takže se chat posune jen jednou
    shift(log.children, () => { x.d?.remove(); x.d = d; log.append(d); trim(); });
    if (calm) return;
    fly(q, from);
    const dots = el('div', 'b them dots'), hide = (on) => { a.style.visibility = av.style.visibility = on ? 'hidden' : ''; };
    dots.append(el('i'), el('i'), el('i'));
    dots.style.top = px(a.offsetTop);
    hide(true);
    finish = () => { finish = null; dots.remove(); hide(false); av.style.transform = ''; };
    await wait(420); if (my !== tok) return;
    d.append(dots); pop(dots);
    av.style.visibility = ''; av.style.transform = `translateY(${px(dots.offsetTop + dots.offsetHeight - d.offsetHeight)})`; // obličej sedí u té bubliny, která je zrovna vidět
    await wait(680); if (my !== tok) return;
    finish(); pop(a);
  }
  /** Výška chatu je podle nejdelší odpovědi a vejdou se do něj aspoň první dvě. Na mobilu stačí jedna, aby se pod ni vešla všechna tlačítka. */
  film.asked = () => {
    const one = innerWidth <= 900;
    const two = el('div', 'two');
    two.append(...list.slice(0, 2).map(talk));
    $('askS').replaceChildren(...(one ? [] : [...list.map(talk), two]));
    if (asked) { trim(); return; }
    log.replaceChildren();
    if (one) {
      const x = list[0]; x.d = talk(x); log.append(x.d);
      trim();
      return;
    }
    for (const x of list) { x.d = talk(x); log.append(x.d); if (log.childElementCount > 1 && log.lastElementChild.offsetTop + x.d.offsetHeight - log.firstElementChild.offsetTop > log.clientHeight + 2) { x.d.remove(); break; } }
    trim();
  };
  $('ask').hidden = false; $('qas').hidden = true;
  film.styled.then(() => film.asked()); // měří bubliny, bez stylů by se jich do chatu vešly všechny
  let wide = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; film.asked(); } });
}

// ---------- pozvánka ----------
/** Kdo už v tomhle prohlížeči otevřel nastavení, má tu rovnou svůj kód. Ostatním QR kód otevře web. */
async function invite(terms) {
  $('inv-n').textContent = `Dostaneš ${terms.me}\u00a0${odpovedi(terms.me)} zadarmo. Kamarád ${terms.friend}\u00a0navíc a\u00a0už žádnou výmluvu.`;
  $('inv-off').textContent = terms.off ? `S\u00a0předplatným máš k\u00a0tomu slevu ${terms.off}\u00a0% na další platbu.` : '';
  K.plus = [terms.me, terms.friend]; K.gain = [];
  let own = null;
  try {
    const post = (url, o) => fetch(url, { method: 'POST', ...o }).then((r) => (r.ok ? r.json() : null));
    let t = localStorage.getItem('codepsat_t');
    const web = localStorage.getItem('codepsat_web');
    if (!t && web) t = (await post('api/link', { headers: { 'X-Codepsat-Id': web } }))?.t;
    if (t) own = (await post('api/account', { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t }) }))?.invite;
  } catch { /* soukromé okno nebo bez připojení */ }
  const link = own?.url || `${location.origin}/`, b = $('inv-send');
  const qr = own ? `/qr.svg?p=${own.code}` : '/qr.svg?k=web';
  try { // kód kreslí server; tady je černý a uprostřed má dnešního maskota
    const svg = await (await fetch(qr)).text();
    $('inv-qr').src = URL.createObjectURL(new Blob([svg.replace(/#0A2F86|#1552BD/g, '#000').replace(/<image[^>]*>/, '')], { type: 'image/svg+xml' }));
  } catch { $('inv-qr').src = qr; }
  if (own) { $('inv-state').classList.add('own'); $('inv-state').textContent = 'Tohle je tvoje pozvánka. Odpovědi ti přičteme, až kamarád začne blynkr používat.'; film.begun.then(() => { studioLayout(); onScroll(); }); }
  b.addEventListener('click', async () => {
    if (navigator.share && phone) { try { await navigator.share({ text: 'Tohle tlačítko za tebe odepíše. Výmluvy ti právě došly 😄', url: link }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(link); b.textContent = 'Odkaz je zkopírovaný'; setTimeout(() => { b.textContent = 'Poslat odkaz'; }, 2500); } catch { $('inv-state').textContent = link; }
  });
  const qrScreen = $('qrS');
  if (qrScreen && !qrScreen.dataset.tap) {
    qrScreen.dataset.tap = '1';
    qrScreen.addEventListener('click', () => {
      if (!calm) qrScreen.querySelector('.code')?.animate([{ transform: 'scale(0.955)' }, { transform: 'scale(1)' }], { duration: 380, easing: curve('--spring') });
      b.click();
    });
  }
}

// ---------- cena a učení ----------
(async () => {
  const s = await json('api/status'), free = s?.billing ? s.free : 5;
  const gift = s?.invite && /(?:^|; )codepsat_p=/.test(document.cookie) ? s.invite.friend : 0; // přišel přes odkaz od kamaráda
  if (s) {
    const all = free + gift, first = `${free === 1 ? 'První' : free < 5 ? 'První' : 'Prvních'} ${free}\u00a0${odpovedi(free)}`;
    // nabídku nese tlačítko; na Androidu vede na nahrání screenshotu, tak ji tam řekne text
    const add = iphone || !phone, copy = document.querySelector('.hero-copy'), was = copy.offsetHeight;
    if (add) for (const a of document.querySelectorAll('[data-free]')) a.textContent = all ? `Chci ${all}\u00a0${odpovedi(all)} zadarmo` : 'Přidat do iPhonu';
    if (gift) $('freeN').textContent = `Od kamaráda máš ${gift}\u00a0${odpovedi(gift)} navíc, dohromady ${all}\u00a0zadarmo.`;
    else if (!free) $('freeN').textContent = 'Bez registrace';
    else if (!add) $('freeN').textContent = `${first} máš zadarmo`;
    if (!all) $('endFree').textContent = 'Přidání zabere minutu a\u00a0registrovat se nemusíš.';
    else if (!add) $('endFree').textContent = `${first} máš zadarmo, bez karty a\u00a0registrace.`;
    if (copy.offsetHeight !== was) film.begun.then(film.fit);
    freeName = all ? `${all} ${odpovedi(all)} zadarmo` : 'Hotovo';
    if (gift) { film.begun.then(() => setTimeout(() => toast('Kamarád ti něco naznačuje', `Dává ti ${gift}\u00a0${odpovedi(gift)} navíc, dohromady ${all}\u00a0zadarmo.`, 6500), 1600)); }
    if (free) { // počet odpovědí zadarmo určuje server (lokálně bez placení 5)
      [...lide.children].forEach((e, k) => { e.hidden = k >= free; });
      $('price-h').textContent = `${free === 1 ? 'Jednoho člověka' : `${free}\u00a0${free < 5 ? 'lidi' : 'lidí'}`} usmíříš zadarmo`;
      $('price-free').textContent = `${free === 1 ? 'Za\u00a0první odpověď' : `Za\u00a0${free < 5 ? 'první' : 'prvních'} ${free}\u00a0${odpovedi(free)}`}. Kartu ani registraci po\u00a0tobě nechceme.`;
    } else if (s.billing) { // server nedává nic zadarmo, tak se to ani neslibuje
      $('price-h').textContent = 'Klid má svou cenu';
      $('n0').textContent = ''; $('n0').parentElement.hidden = true;
      [...lide.children].forEach((e) => { e.hidden = true; });
    }
  }
  const settle = () => film.begun.then(() => { tryLayout(); langLayout(); studioLayout(); film.measureIsland(); onScroll(); });
  invite(s?.invite || { me: 10, friend: 5, off: 50 });
  keep(() => { stages({ price: true, inv: true }); film.asked(); });
  const show = () => { K.price = plan.price ? 1 : 0; K.inv = plan.inv ? K.price + 1 : 0; settle(); };
  if (!s?.billing) {
    $('n1').textContent = '199\u00a0Kč';
    $('price-unit').textContent = 'Měsíčně';
    keep(() => { $('price').hidden = false; });
    show();
    return;
  }
  const paid = await json('api/plan');
  if (paid?.available) {
    const [amount, ...every] = paid.label.split(' '); // „10 Kč měsíčně“: uvnitř částky je pevná mezera
    const unit = every.join(' ');
    $('n1').textContent = amount;
    $('price-unit').textContent = unit.charAt(0).toUpperCase() + unit.slice(1);
    keep(() => { $('price').hidden = false; });
  }
  if (paid?.manage) $('price-plus').textContent += ' Zrušíš to kdykoliv v\u00a0nastavení.';
  show();
})();

// Dřívější verze webu byla appka, která se ukládala do prohlížeče. Tady ji odhlásíme, ať neukazuje staré stránky.
navigator.serviceWorker?.getRegistrations().then((list) => list.forEach((r) => r.unregister())).catch(() => {});

// ---------- hmatové detaily: magnetická tlačítka, odlesk skla a kopírování překladu ----------
if (matchMedia('(hover: hover)').matches && !calm) {
  for (const b of document.querySelectorAll('.btn')) {
    b.addEventListener('pointermove', (e) => {
      const r = b.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - 0.5;
      const ny = (e.clientY - r.top) / r.height - 0.5;
      b.style.setProperty('--mx', px(e.clientX - r.left));
      b.style.setProperty('--my', px(e.clientY - r.top));
      b.style.setProperty('--tx', px(clamp(nx * 9, -4.5, 4.5)));
      b.style.setProperty('--ty', px(clamp(ny * 5.6, -2.8, 2.8)));
    });
    b.addEventListener('pointerleave', () => {
      b.style.setProperty('--tx', '0px');
      b.style.setProperty('--ty', '0px');
    });
  }
  const langCard = document.querySelector('.lang-c');
  if (langCard) {
    langCard.addEventListener('pointermove', (e) => {
      const r = langCard.getBoundingClientRect();
      langCard.style.setProperty('--lx', px(e.clientX - r.left));
      langCard.style.setProperty('--ly', px(e.clientY - r.top));
      langCard.classList.add('lit-glass');
    });
    langCard.addEventListener('pointerleave', () => langCard.classList.remove('lit-glass'));
  }
}
{
  const laCard = $('la');
  if (laCard) {
    let copyT = 0;
    laCard.addEventListener('click', async () => {
      const txt = $('laT')?.textContent?.trim();
      const head = laCard.querySelector('b');
      if (!txt || !head) return;
      try { await navigator.clipboard?.writeText(txt); } catch { /* soukromé okno bez oprávnění */ }
      if (!calm) laCard.animate([{ transform: 'scale(0.96)' }, { transform: 'scale(1)' }], { duration: 420, easing: curve('--spring') });
      head.textContent = 'blynkr · Zkopírováno ✓';
      clearTimeout(copyT);
      copyT = setTimeout(() => { head.textContent = 'blynkr · Zkopírováno'; }, 1600);
    });
  }
}
