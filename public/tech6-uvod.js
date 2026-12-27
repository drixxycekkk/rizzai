// Úvodní stránka. Záběr nahoře řídí tech6.js, tady je to, co pokračuje pod ním: tlačítka podle zařízení, menu v ostrůvku, zkouška,
// studio s detailem tlačítka, cenou a pozvánkou, otázky a závěr. O ceně, pozvánce a učení se píše, jen když je zapnuté placení.
import { film } from './tech6.js';
import { SCENES } from './ukazky.js';
import { dav } from './tech6-dav.js';
import { ziva } from './ziva.js';

const { L, R, END, calm, curve, isl, sfx } = film;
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
    if (on) { isl.style.setProperty('--ih', px($('islM').offsetHeight + 52)); here(); }
    isl.classList.toggle('open', on);
    b.setAttribute('aria-expanded', String(on));
  };
  b.addEventListener('click', () => { if (!isl.classList.contains('busy')) { sfx.tick(); menu(!isl.classList.contains('open')); } });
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
    X.rest = !calm && !L.m && still && !X.rest;
    film.detail(still, () => { if (X.on && !X.raf) { film.crisp(); draw(performance.now()); } });
    if (!X.rest) draw(now);
    if (X.on && ((!calm && !L.m) || !still)) X.raf = requestAnimationFrame(frame);
  };
  X.wake = () => { X.rest = false; if (X.on && !X.raf && !document.hidden) { if (performance.now() - X.last > 120) X.last = performance.now() - 16; X.raf = requestAnimationFrame(frame); } };
  document.addEventListener('visibilitychange', X.wake); $('gl').addEventListener('webglcontextrestored', X.wake);
}
/** Kriticky tlumená pružina (čas scény) a tlačítko, které telefonem trochu cukne. */
function spring(X, dt, w = 12) {
  if (L.m) {
    X.t = X.T; X.v = 0;
  } else {
    const d = X.t - X.T, e = Math.exp(-w * dt), c = X.v + w * d;
    X.t = X.T + (d + c * dt) * e; X.v = (X.v - w * c * dt) * e;
    if (calm || (Math.abs(X.t - X.T) < 0.0004 && Math.abs(X.v) < 0.002)) { X.t = X.T; X.v = 0; }
  }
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
// ostrůvek, který pracuje: v telefonu ten jeho, bez telefonu ostrůvek stránky
const own = () => tel || L.m; // chat má svůj telefon: na počítači 3D, na mobilu nakreslený
const work = (on) => { if (own()) { $('try-isl').classList.remove('done'); $('try-isl').classList.toggle('busy', on); } else { film.idleIsland(); isl.classList.toggle('busy', on); } };
const banner = (text) => { // odpověď přijde jako oznámení; z telefonu vyskočí ven k tobě
  if (!own()) { if (text) toast('blynkr · Zkopírováno', text, 4200); else untoast(); return; }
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
    if (!own() || calm) { await wait(redo ? 420 : 760); return; }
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
  (own() ? $('try-isl') : isl).classList.add('done');
  await wait(420);
  if (!ok()) return;
  work(false);
  sfx.chime();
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
    if (own()) await wait(320);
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

function clock() {
  const d = new Date(), nowStr = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  $('try-clock').textContent = $('qr-clock').textContent = nowStr;
  const hc = $('hero-clock'); if (hc) hc.textContent = nowStr;
} // na telefonu je opravdu tolik, kolik je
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
  sfx.tick();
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
  field.addEventListener('keydown', (e) => {
    if (!tel) return;
    if (e.key.length === 1 || e.key === 'Backspace') { sfx.key(); Z.vk += 1.5; Z.wake(); }
    const k = plain(e.key);
    flash(at(NAMED[e.key] || (/^[a-z]$/.test(k) ? `[data-k=${k}]` : e.key.length === 1 ? '.n' : '#nic')));
  });
  field.addEventListener('focus', () => { if (L.m) html.classList.add('jump'); });
  field.addEventListener('blur', () => { if (L.m) html.classList.remove('jump'); });
  kb.addEventListener('pointerdown', (e) => { // pole si nechá kurzor, jako když ťukáš na skutečnou
    e.preventDefault();
    const i = e.target.closest('i');
    if (!i || below !== 'write') return;
    sfx.key();
    if (tel) { Z.vk += 1.5; Z.wake(); }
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
  hold.addEventListener('pointerdown', (e) => { if (e.button) return; sfx.click(true); push(true); timer = setTimeout(go, 450); });
  for (const t of ['pointerup', 'pointerleave', 'pointercancel']) hold.addEventListener(t, () => { if (timer) { clearTimeout(timer); timer = 0; sfx.click(false); push(false); } });
  hold.addEventListener('click', () => { if (!hold.hidden) go(); }); // stačí i klepnout, nebo Enter
  hold.addEventListener('contextmenu', (e) => e.preventDefault());
}

// studio kolem zkoušky: na zemi stojí obří „Zkus to.“ a vpravo telefon, na mobilu je slovo na zdi nad chatem
const Z = { t: -1, T: -1, v: 0, on: false, raf: 0, last: 0, rest: false, press: 0, vp: 0, to: 0, kick: 0, vk: 0, a: null, b: null, c: null, row: null, holdW: 0 };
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
  (m ? $('scene') : trySec).append($('try-lift')); // oznámení: na mobilu je na displeji, na počítači z něj vystoupí
  if (m) {
    $('try-lift').style.transform = '';
    trySec.style.removeProperty('--ty');
    return;
  }
  Z.row ||= film.letters('Zkus to', film.BLACK);
  Z.a = film.pose(vw * 0.255, sh * 0.012, 0.97 * U, 1.5, 17, 2.2);
  Z.b = film.pose(vw * 0.365, sh * 0.1, 0.97 * U, -8, 74, 12);
  Z.c = film.pose(vw * 0.33, sh * -0.075, 0.9 * U, 14, -24, -5);
  const em = Math.min((vw * 0.555 - side) / Z.row.wide, sh * 0.3);
  film.hang(Z.row, em, side);
  trySec.style.setProperty('--wy', px(vh - Z.row.y1 + 0.76 * em + sh * 0.035));
  Z.holdW = hold.offsetWidth || Z.holdW;
}
actor(Z, (dt) => {
  spring(Z, dt, 9);
  if (Z.row) film.follow(Z.row, (Z.t < 0 ? Z.t * 0.62 : Z.t * 0.38) * Z.row.go, dt, Z.last);
}, (now) => {
  const { vw, vh, m } = L, idle = calm || m ? 0 : 1, look = { white: 1, aim: [m ? 0 : -0.05 * vw, -0.18 * L.sh] };
  if (m || !tel) { film.shoot(look, [Z.row], null); return; }
  const p = Z.t < 0 ? film.mix(Z.b, Z.a, ease(clamp(1 + Z.t))) : film.mix(Z.a, Z.c, ease(clamp(Z.t)));
  p.ry += ((film.ptr.x - 0.3) * 4 * idle + Math.sin(now * 0.0006) * 0.7 * idle + Z.kick * 0.8) * rad;
  p.rx += (Math.cos(now * 0.0005) * 0.5 * idle - film.ptr.y * 2.2 * idle) * rad;
  p.y += Math.sin(now * 0.0009) * 2.5 * idle;
  p.press = Z.press * 2.7; p.shadow = 1 - Math.max(0, Z.t) * 0.55; p.sheen = 0.8; p.night = 0;
  film.shoot(look, [Z.row], p);
  $('scene').style.transform = $('try-lift').style.transform = film.matrix(p, vw, vh);
  if (!hold.hidden) {
    const [x, y] = film.project(p, { x: -218, y: -256, z: 0 }, vw, vh);
    Z.holdW ||= hold.offsetWidth;
    hold.style.transform = `translate(${px(x - Z.holdW)}, ${px(y)})`;
  }
}, () => Z.t === Z.T && !Z.row?.busy && !pressed(Z));
again(true);

// ---------- studio podruhé: detail tlačítka, cena, pozvánka ----------
const pinned = $('studio'), pin = $('pin'), tag = $('tag'), stA = $('stA'), stB = $('stB'), stC = $('stC'), qrS = $('qrS');
// price a inv říkají, kolikátý obraz to je (0 = není)
const K = { t: -2, T: -2, v: 0, on: false, raf: 0, last: 0, rest: false, press: 0, vp: 0, to: 0, kick: 0, vk: 0, day: true, hit: false, beam: film.makeBeam(), bx: 0, by: 0, next: 0, a: null, b: null, c: null, d: null, rows: [], gain: [], plus: [10, 5], price: 0, inv: 0, end: 1 };
/** Čísla vedle sebe na zemi; popisek je vždy nad svým číslem. Vrací velikost písma. */
function onFloor(rows, notes, wide, max) {
  const gap = 0.55, side = L.edge, em = Math.min(rows[1] ? wide / (rows[0].wide + rows[1].wide + gap) : wide * 0.6, max);
  film.hang(rows[0], em, side);
  if (rows[1]) film.hang(rows[1], em, side + (rows[0].wide + gap) * em);
  rows.forEach((row, k) => { notes[k].style.top = ''; notes[k].style.setProperty('--b', px(L.sh * (1 - L.low) + em * 0.86)); notes[k].style.setProperty('--x', px(k ? (rows[0].wide + gap) * em : 0)); });
}
// Cena: lidé z tvého telefonu stojí ve studiu zády k tobě. Pět vpředu usmíříš zadarmo, dav za nimi je za desetikorunu. Co ti kdo píše a jak to dopadne, je v #lide.
const lide = $('lide'), rec = $('rec');
const LIDE = [
  { zle: 'strach', rad: 'radost', tvar: [1.0, 0.98] }, { zle: 'zlost', rad: 'klid', tvar: [0.94, 1.16] }, { zle: 'nuda', rad: 'laska', tvar: [0.98, 0.9] },
  { zle: 'sok', rad: 'radost', tvar: [1.0, 1.08] }, { zle: 'zlost', rad: 'nuda', tvar: [0.96, 0.97] },
];
let D = null, davUz = false, stavba = null, crowdOn = false, crowdTok = 0, tapAt = 0, recTok = 0;
const kdoTu = () => [...lide.children].filter((e) => !e.hidden).slice(0, LIDE.length);
/** Plátno s lidmi se připraví v klidu u tlačítka, ne uprostřed přejezdu. */
function lidi() {
  if (davUz || !film.studio) return;
  davUz = true; D = dav($('dav'), LIDE);
  if (D && stavba) D.rozestav(stavba);
}
/** Co člověk říká: bublina vyskočí nad ním. Jméno a zpráva jsou v první nebo druhé kartě seznamu. */
function rekni(i, druha) {
  const my = ++recTok, c = D?.pet[i];
  if (!c) { rec.classList.remove('on'); return; }
  const span = kdoTu()[i].children[druha ? 1 : 0].querySelector('span');
  const pis = () => {
    if (my !== recTok) return;
    rec.querySelector('b').textContent = span.firstChild.textContent; rec.querySelector('span').textContent = span.lastChild.textContent;
    const w = rec.offsetWidth, x = clamp(c.x - w * 0.5, L.edge - 6, L.vw - L.edge + 6 - w), y = c.zem - c.h - (L.m ? 13 : 18);
    rec.style.transform = `translate(${px(x)}, ${px(y - rec.offsetHeight)})`; rec.style.setProperty('--rx', px(clamp(c.x - x, 24, w - 24))); rec.classList.add('on');
  };
  if (rec.classList.contains('on')) { rec.classList.remove('on'); setTimeout(pis, 90); } else pis();
}
/** Jeden z pěti: ohlédne se a připomene se, ty odepíšeš a on se otočí. */
async function usmir(i, ceka) {
  const c = D.pet[i]; if (!c?.je || c.smir || c.ceka) return;
  c.ceka = true;
  if (ceka) { D.zavolej(i, ceka); rekni(i, false); await wait(ceka); }
  c.ceka = false; if (!K.on || !D.smir(i)) return;
  sfx.tick(); rekni(i, true);
  if (D.smireno) { await wait(520); if (!K.on || !D.smireno) return; film.wave(K.rows[0], 0, 1.3); K.wake(); await wait(620); if (K.on && !D.davSmiren) vsem(L.m ? L.vw / 2 : D.pet[0].x); }
}
/** Dav se otočí ve vlně a cena pod ním poskočí. */
function vsem(x) { D.vlna(x); if (K.rows[1]) { film.wave(K.rows[1], 0, 1.3); K.wake(); } setTimeout(() => { if (performance.now() - tapAt > 1200) rekni(-1); }, 1500); }
async function crowd(on) {
  if (!D || on === crowdOn) return;
  crowdOn = on; const my = ++crowdTok, ok = () => my === crowdTok;
  if (!on) { rekni(-1); return; }
  if (calm) { D.hned(); return; }
  await wait(520);
  for (let n = 0; ok(); n += 1) { // komu neodepíšeš klepnutím, na toho dojde samo
    if (performance.now() - tapAt < 2600) { await wait(300); continue; }
    const i = D.pet.findIndex((c) => c.je && !c.smir && !c.ceka); if (i < 0) break;
    await usmir(i, n === 0 ? 760 : n === 1 ? 420 : 0); if (!ok()) return;
    await wait(n === 0 ? 900 : 760);
  }
}
/** Rozestavění lidí: dal = kde se zeď láme do podlahy, u = pata první řady (podíly výšky), spolu = dav stojí za pěticí, ne vedle ní. Podlaha se kvůli nim zvedne, jako když kamera vyjede blíž k zemi. */
function postav({ dal, u, pred, spolu, kde, odkud }) {
  const { vw, vh, sh, m } = L, pc = L.f / (L.f + R.wall - R.cove), F = K.fl = (sh * dal - vh / 2) / pc, p1 = (sh * u - vh / 2) / F, S = pred / p1, n = kdoTu().length;
  const prvni = Array.from({ length: n }, (_, i) => ({ x: kde[0] + (kde[1] - kde[0]) * (i + 0.5) / n, p: p1 * (1 + (i % 2 ? 0.028 : -0.022)) }));
  let dalsi = null;
  if (K.rows[1]) { // řady davu: každá je o kousek blíž a o stejný díl větší, aby bylo vidět všem do očí
    const p0 = pc * 1.05, pk = spolu ? Math.min(p1 * 0.8, p1 - pred * 0.62 / F) : p1, r = 1 + 0.6 * S / F, k = Math.max(2, Math.round(Math.log(pk / p0) / Math.log(r)) + 1);
    dalsi = { od: odkud, kam: vw + pred * 0.5, rady: Array.from({ length: k }, (_, i) => p0 * (pk / p0) ** (i / (k - 1))) };
  }
  K.horni = vh / 2 + F * pc * 1.05 - S * pc * 1.2; // kam sahají hlavy nejvzdálenější řady
  const od = Math.max(0, Math.floor(Math.min(K.horni, sh * dal) - pred * 1.1)), d = Math.min(devicePixelRatio || 1, m ? 2 : 2.5);
  stavba = { vw, vh, od, kam: vh, d, S, prvni, dalsi };
  const c = $('dav'); c.style.top = px(od); c.style.height = px(vh - od);
  D?.rozestav(stavba);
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
    if (!K.rows.length) K.rows = [$('n0'), $('n1')].filter((e) => e.textContent).map((e) => film.letters(e.textContent.replace(/\u00a0/g, ' ')));
    const [zero] = K.rows, cost = [...stB.querySelectorAll('.cost')].filter((e) => !e.hidden), h2 = stB.querySelector('h2');
    const vedle = !m || vw > sh * 1.25, gap = 0.55; stB.classList.toggle('vedle', vedle);
    const pod = h2.offsetTop + h2.offsetHeight;
    if (vedle) { // částky visí na zdi vedle sebe, pod nulou stojí pětice a pod desetikorunou dav
      const em = Math.min(K.rows[1] ? wide / (zero.wide + K.rows[1].wide + gap) : wide * 0.6, sh * 0.275), base = pod + sh * 0.034 + Math.max(...K.rows.map((r) => r.w.up)) * em, x = [0, (zero.wide + gap) * em];
      K.rows.forEach((row, k) => { film.hang(row, em, side + x[k], base); const c = cost[k].style; c.setProperty('--x', px(x[k])); c.setProperty('--b', 'auto'); c.top = px(base + 0.11 * em); c.maxWidth = px(k || !K.rows[1] ? wide - x[k] : x[1] - 0.1 * em); });
      const siroko = zero.wide * em, text = base + 0.11 * em + Math.max(...cost.map((c) => c.offsetHeight)) + sh * 0.02;
      for (let dal = 0.705; dal < 0.86; dal += 0.02) { postav({ dal, u: 0.93, pred: Math.min(sh * 0.136, siroko / 4.6), kde: [side, side + siroko], odkud: side + x[1] - sh * 0.03 }); if (K.horni > text) break; } // hlavy vzadu nesmí sahat do textu
    } else { // na mobilu jsou pod sebou, popisek vždy hned pod svojí, a lidé stojí dole pod prstem
      const sirka = vw - 2 * Math.min(14, side), nizko = clamp((740 - sh) / 187); postav({ dal: 0.665 + 0.095 * nizko, u: 0.94, pred: Math.min(sirka / 5.3, sh * 0.13), spolu: true, kde: [(vw - sirka) / 2, (vw + sirka) / 2], odkud: -20 });
      const n = K.rows.length, pol = Math.max(...cost.map((c) => c.offsetHeight)), up = Math.max(...K.rows.map((r) => r.w.up)), mezi = sh * 0.024, room = K.horni - pod - sh * 0.03 - 14;
      const em = Math.min(wide / Math.max(...K.rows.map((r) => r.wide)), (room - n * pol - (n - 1) * mezi) / (n * (up + 0.1)), sh * 0.17); let y = pod + sh * 0.03;
      K.rows.forEach((row, k) => { const base = y + up * em; film.hang(row, em, side, base); const c = cost[k].style; c.setProperty('--b', 'auto'); c.setProperty('--x', '0px'); c.maxWidth = ''; c.top = px(base + 0.1 * em); y = base + 0.1 * em + pol + mezi; });
    }
  }
  if (K.inv) {
    const text = stC.firstElementChild, under = text.offsetTop + text.offsetHeight;
    if (m) { // telefon vykukuje zdola, kód na něm musí být vidět celý
      K.gain = [];
      const k = clamp(Math.min((sh - under - 18) / 536, (vw * 0.9) / 434), 0.34, 1);
      K.c = film.aim(film.pose(0, 0, k, -4, -7, -1.5), { x: 0, y: -451, z: 0 }, vw * 0.5, under + 18);
    } else {
      K.c = film.stands(vw * 0.262, sh * 0.075, -14, vw * 0.3);
      K.gain = K.gain.length ? K.gain : K.plus.map((n) => film.letters(`+${n}`));
      onFloor(K.gain, stC.querySelectorAll('.gain'), vw * 0.575 - side, Math.max(sh * 0.14, Math.min(sh * 0.36, (sh * L.low - under - 62) / 0.86)));
    }
    K.d = m ? { ...K.c, x: K.c.x + vw * 0.1, y: K.c.y + sh * 1.15, ry: -64 * rad, rz: -16 * rad } : { ...K.c, x: K.c.x + vw * 0.62, y: K.c.y - sh * 0.1, z: K.c.z + 260 * U, ry: -78 * rad, rz: -9 * rad }; // odkud telefon přijede: na počítači zprava a dosedne na podlahu
  }
}
// Do scény se vjede potmě a detail telefonu kreslí jen světlo po hraně. Když nadpis dosedne, tlačítko se zmáčkne a od něj se rozsvítí studio.
function dusk(on) { K.day = !on; pinned.classList.toggle('night', on); if (K.on && film.over) film.tint({ bg: on ? '#000E20' : '#00C2F5' }); }
if (film.studio && !calm) dusk(true);
const lines = [...stA.querySelectorAll('h2, .sub, .btn, .tlink, .tiny')];
function pinLight() {
  if (K.day) { if (K.T < -0.45 && !calm) dusk(true); return; }
  if (K.hit || K.beam.on) return;
  if (K.T > 0.4) { dusk(false); return; } // přišel odkazem rovnou na cenu nebo zdola
  if (!film.isSettled() || Math.abs(K.T) >= 0.18) return;
  K.hit = true; K.to = 1; K.next = K.last + 4600;
  setTimeout(() => {
    K.hit = false; if (K.day) return;
    K.beam.start(K.bx, K.by, lines, () => dusk(false));
    pinned.classList.remove('night');
    K.wake();
  }, 110);
  setTimeout(() => { K.to = 0; K.wake(); }, 420);
}
const TAG_REPLIES = [
  'jsem za rohem, dej mi 5\u00a0min',
  'promiň, porada se protáhla (v\u00a0posteli)',
  'jo jasně, zítra v\u00a07 jsem tam',
  'neboj, už jsem na cestě',
  'dneska ne, ale v\u00a0pátek to platí',
];
let tagIdx = 0, tagDown = false;
function pressMacro() {
  if (tagDown || !K.on || tag.classList.contains('off') || K.t < -0.3 || K.t > 0.38) return;
  tagDown = true;
  tag.classList.add('down');
  K.hit = true; K.to = 1; K.next = performance.now() + 9000;
  sfx.click(true);
  if (film.studio && !calm) dusk(true);
  K.wake();
}
function fireMacro() {
  if (!tagDown) return;
  tagDown = false;
  tag.classList.remove('down');
  K.to = 0; K.hit = false; K.vk += 3.2;
  sfx.click(false); sfx.shutter();
  K.beam.start(K.bx, K.by, lines, () => dusk(false));
  pinned.classList.remove('night');
  K.wake();
  setTimeout(() => { if (K.t > 0.3) return; sfx.chime(); visi = true; toast('blynkr · Zkopírováno', TAG_REPLIES[tagIdx++ % TAG_REPLIES.length], 3400); }, 220);
}
tag.addEventListener('pointerdown', (e) => { if (!e.button) { e.preventDefault(); pressMacro(); } });
tag.addEventListener('pointerup', fireMacro);
/** Prst jen projel přes tlačítko a posouvá stránku: tlačítko se vrátí a nic neodepíše. */
function pustMacro() { if (!tagDown) return; tagDown = false; tag.classList.remove('down'); K.to = 0; K.hit = false; dusk(false); K.wake(); }
tag.addEventListener('pointercancel', pustMacro);
tag.addEventListener('pointerleave', fireMacro);
tag.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) { pressMacro(); setTimeout(fireMacro, 180); } } });
pinned.addEventListener('pointerdown', (e) => {
  if (e.button || e.target.closest('a, button') || tag.classList.contains('off') || !K.on || K.t < -0.3 || K.t > 0.38) return;
  if (Math.hypot(e.clientX - K.bx, e.clientY - K.by) < 68) { e.preventDefault(); pressMacro(); }
});
// klepnutí na člověka je odpověď; kdo už je v klidu, poskočí. Všichni klidní koukají za prstem i za kurzorem.
let visi = false;
const uCeny = () => D && K.on && K.price && Math.abs(K.t - K.price) < 0.2;
pinned.addEventListener('click', (e) => {
  if (!uCeny() || e.target.closest('a, button')) return;
  const c = D.kde(e.clientX, e.clientY); D.kurzor(e.clientX, e.clientY); if (!c) return;
  tapAt = performance.now();
  if (c.smir && c.otocen) { D.poskoc(c); sfx.tick(); if (!c.dav) rekni(c.i, true); } else if (c.dav) { sfx.tick(); vsem(e.clientX); } else usmir(c.i, 300);
});
pinned.addEventListener('pointermove', (e) => { if (uCeny()) D.kurzor(e.clientX, e.clientY); }, { passive: true });
pinned.addEventListener('pointerdown', (e) => { if (uCeny()) D.kurzor(e.clientX, e.clientY); }, { passive: true });
addEventListener('pointerup', () => { if (tagDown) fireMacro(); });
addEventListener('pointercancel', pustMacro);
function pinStep(dt) {
  spring(K, dt); pinLight();
  K.busy = K.hit || K.beam.on || film.sun.busy;
  // čísla: každé přijede zprava, a když se jde dál, odjede doleva
  for (const [rows, at] of [[K.rows, K.price], [K.gain, K.inv]]) rows.forEach((row, k) => {
    const o = K.t - at, go = o < 0 ? 1.15 + 0.5 * k : 1.65 - 0.5 * k;
    if (at && Math.abs(o) < 1.2) { film.follow(row, -(o < 0 ? Math.max(o, -1.2) : clamp(o - 0.08, 0, 1.2)) * row.go * go, dt, K.last); K.busy ||= row.busy; } else row.cold = true;
  });
  // tlačítko se samo zmáčkne, ať je vidět, že je skutečné
  if (!calm && !L.m && K.day && K.t > -0.12 && K.t < 0.3 && K.last > K.next) { K.next = K.last + 3600; K.to = 1; setTimeout(() => { K.to = 0; }, 420); }
}
function pinDraw(now) {
  const { vw, vh } = L, t = K.t, next = K.price || K.inv, idle = calm || L.m ? 0 : 1;
  const off = next ? ease(seg(t, 0.28, 0.95)) : 0, on = K.inv ? ease(seg(t, K.inv - 0.74, K.inv - 0.04)) : 0;
  const p = on > 0 ? film.mix(K.d, K.c, on) : film.mix(K.a, K.b, off);
  // odlesky po hraně přeběhnou, jak scéna přijíždí a jak hne kurzorem
  p.ry += ((on > 0 ? 0 : t < 0 ? t * 26 : t * 9) + film.ptr.x * (on > 0 ? 3 : 5) * idle + Math.sin(now * 0.0006) * 1.3 * idle + K.kick * 0.6) * rad;
  const free = on > 0 && !L.m ? 1 - ease(seg(on, 0.6, 1)) : 1; // co stojí na zemi, se nehoupe
  p.rx += (Math.cos(now * 0.0005) * 0.9 * idle - film.ptr.y * 3 * idle) * rad * free;
  p.y += Math.sin(now * 0.0009) * 3 * idle * free;
  p.press = K.press * 2.7; p.ground = L.m ? 0 : ease(seg(on, 0.8, 1)); p.shadow = 1 - p.ground; p.paper = on > 0 ? 1 : 0; p.sheen = on > 0 ? 0.7 : 1; p.night = 0;
  if (visi && t > 0.3) { visi = false; untoast(); } // oznámení patří ke scéně s tlačítkem, přes cenu nevisí
  const o = K.price ? t - K.price : 9, vidi = Math.abs(o) < 0.8 && !!stavba, e = K.price && stavba ? ease(seg(t, K.price - 0.72, K.price - 0.06)) * (1 - ease(seg(t, K.price + 0.08, K.price + 0.62))) : 0; // u ceny kamera sjede níž, podlaha se zvedne
  const podlaha = R.floor + (K.fl - R.floor) * e;
  if (vidi && !D) lidi();
  if (D) { film.show($('dav'), vidi); if (vidi) { D.cam.podlaha = podlaha; D.cam.posun = -clamp(o / 0.78, -1, 1) * (o < 0 ? D.cam.vpravo : D.cam.vlevo); } D.bez(vidi); if (vidi) D.kresli(now); else if (Math.abs(o) > 0.9 && D.uz) { D.uz = false; D.zpet(); } if (vidi) D.uz = true; }
  const rows = [];
  if (K.price && t > K.price - 1.1 && t < K.price + 1.1) rows.push(...K.rows);
  if (K.inv && t > K.inv - 1.1) rows.push(...K.gain);
  film.shoot({ wave: K.beam.frame(now), lit: K.day ? 1 : 0, deep: film.DEEP, aim: [-0.14 * vw, -0.16 * L.sh], ...(e > 0 ? { floor: podlaha } : 0) }, rows, off < 0.999 || on > 0 ? p : null);
  film.show(qrS, on > 0);
  if (on > 0) qrS.style.transform = film.matrix(p, vw, vh);
  const text = (e, a) => { film.show(e, a > 0); e.style.opacity = a; }, a = next ? 1 - seg(t, 0.2, 0.42) : 1;
  text(stA, a);
  text(stB, K.price ? seg(t, 0.62, 0.86) * (K.inv ? 1 - seg(t, 1.14, 1.34) : 1) : 0);
  text(stC, K.inv ? seg(t, K.inv - 0.36, K.inv - 0.12) : 0);
  if (Math.abs(o) < 0.12 && film.isSettled()) crowd(true); else if (Math.abs(o) > 0.3) crowd(false);
  if (rec.classList.contains('on') && Math.abs(o) > 0.03) rekni(-1);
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
const faq = $('otazky');
const parts = [
  { el: trySec, name: 'Zkus to', bg: '#F3F9FC' }, { el: pinned, name: 'Akční tlačítko', bg: '#00C2F5' },
  { el: faq, name: 'Otázky', bg: '#ffffff' },
];
const last = $('endbox');
// zastávky pro šipky na klávesnici a pro menu v ostrůvku
const stops = [
  { id: 'top', at: 0 }, { id: 'jak', at: 1 }, { id: 'cte', at: 2, in: 'jak' }, { id: 'pise', at: 3, in: 'jak' }, { id: 'posli', at: 4, in: 'jak' }, { id: 'v-realu', at: 5, in: 'jak' }, { id: 'kdekoliv', at: 6, in: 'jak' }, { id: 'prace', at: 7, in: 'jak' }, { id: 'jako-ty', at: 8, in: 'jak' }, { id: 'komu', at: 9 },
  { id: 'zkus', el: trySec }, { id: 'pridat', el: $('pridat') }, { id: 'cena', el: $('cena'), need: () => plan.price }, { id: 'pozvi', el: $('pozvi'), need: () => plan.inv, in: 'cena' },
  { id: 'otazky', el: faq }, { id: 'endbox', el: last },
];
const stopTop = (c) => (c.el ? c.el.getBoundingClientRect().top + scrollY + (c.el === last ? L.vh : 0) : c.at * L.sh);
/** Zastávky, které na stránce zrovna jsou, a pořadí té, u které čtenář je. */
function around() {
  const list = stops.filter((c) => !c.need || c.need()), y = scrollY + L.sh * 0.42;
  return [list, Math.max(0, list.findLastIndex((c) => stopTop(c) <= y))];
}
function here() {
  const [list, n] = around(), { id, in: part } = list[n];
  for (const a of $('islM').children) { const h = a.hash?.slice(1); a.classList.toggle('on', !!h && (h === id || h === part)); }
}
addEventListener('keydown', (e) => {
  if (L.m || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || document.activeElement?.closest('input, textarea, select, [contenteditable]')) return;
  const [list, n] = around(), c = list[n + (e.key === 'ArrowDown' ? 1 : -1)];
  if (!c) return;
  e.preventDefault();
  film.go(c.el || c.at);
});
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
  const y = scrollY, top = END * L.sh, q = trySec.getBoundingClientRect();
  if (!L.m) {
    if (y > top + L.vh + 48) html.classList.add('free');
    else if (y < top + L.vh - 48) html.classList.remove('free');
  } else {
    html.classList.remove('free');
  }
  if (film.studio) { // plátno patří scéně, která je zrovna vidět; mezi nimi zůstane, kde bylo
    const r = pinned.getBoundingClientRect(), seen = (c) => c.top < L.vh - 24 && c.bottom > 0;
    K.T = -r.top / L.vh; Z.T = clamp(-q.top / L.vh, -1, 1);
    const own = L.m
      ? (seen(r) && K.T < K.end + 0.01 && q.top <= 4 ? K : null)
      : (seen(r) && K.T < K.end + 0.01 ? K : seen(q) ? Z : null); // za K.end už studio celé zakryl list s otázkami
    film.dy = own === Z ? q.top : own ? Math.max(0, r.top) : 0;
    if (own || (L.m ? q.top > 4 || y < top + L.vh * 0.85 : y < top + 40)) film.lend(own === K ? pin : own ? trySec : null);
    for (const X of [K, Z]) {
      const on = own === X;
      if (on && !X.on) {
        X.on = true;
        X.t = X === Z && !calm && Z.T > -0.35 && Z.T < 0.35 ? -0.85 : X.T;
        X.v = 0; X.next = 0;
        if (X === K) { studioLayout(); pinDraw(performance.now()); setTimeout(lidi, 700); }
        else if (X.row) X.row.cold = true;
      }
      X.on = on; X.wake();
      if (!on && X === K && D) { crowd(false); D.bez(false); film.show($('dav'), false); D.zpet(); } // i když se ze scény skočí odkazem pryč
    }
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
  if (now?.name !== part?.name || !now) { part = now; const a = now || film.scene(); if (a) { film.label(a.name || 'blynkr'); film.tint(a); } }
}
const onScroll = () => { if (!queued) { queued = true; requestAnimationFrame(scrolled); } };
addEventListener('scroll', onScroll, { passive: true });
/** Při změně velikosti okna nebo otočení telefonu zůstane čtenář u toho, co zrovna čte. */
film.held = () => spot;
film.spot = (a) => { if (a) scrollTo({ top: a.e.getBoundingClientRect().top + scrollY + a.k * (a.e === pinned ? L.vh : a.e.offsetHeight), behavior: 'instant' }); return !!a; };
film.syncOver = scrolled;
film.onSettle = () => { if (K.on) { pinLight(); K.wake(); } };
film.after = () => { tryLayout(); studioLayout(); part = null; scrolled(); };
film.begun.then(() => { tryLayout(); studioLayout(); scrolled(); });

// ---------- otázky: odpovídá blynkr, živá modrá bublina (ziva.js) ----------
{
  const list = [...$('qas').children].map((d) => ({ q: d.querySelector('summary .b').textContent, a: d.querySelector('.qa-a .b'), jak: d.dataset.t })), kdo = $('kdo'), T = $('kdoT'), q = $('kdoQ'), pills = $('askQ'), h2 = $('faq-h');
  const B = ziva($('kdoP')), tv = B.tv, klid = () => tv.nalada('klid'), rovne = () => tv.kouka(0, 0), mrk = () => { klid(); rovne(); tv.spiklenec(720); };
  let tok = 0, ted = null, slysi = false;
  /** Bublina má velikost podle stránky. Oči dostanou místo, které nad textem zbude. */
  function mer(hned) {
    const m = innerWidth <= 900, t = slysi ? null : ted ? T : m ? h2 : null, a = kdo.getBoundingClientRect(), b = t?.getBoundingClientRect(), o = m ? 34 : 64;
    const roh = m ? 76 : clamp(kdo.offsetWidth * 0.22, 100, 176); kdo.style.setProperty('--o', px(o)); kdo.style.setProperty('--r', px(roh));
    B.rozmer({ sirka: kdo.offsetWidth, vyska: kdo.offsetHeight, roh, okraj: o, dpr: Math.min(devicePixelRatio || 1, 3), pod: b ? { x: parseFloat(getComputedStyle(t).paddingLeft), y: b.top - a.top } : null, hned });
  }
  const text = (x) => { T.replaceChildren(...[...x.a.children].map((p) => p.cloneNode(true))); T.classList.toggle('dl', T.innerText.length > 300); };
  /** Jak se u které odpovědi zatváří. */
  const TVARE = {
    klid() { klid(); tv.kouka(-0.9, 0.1); B.potom(330, () => tv.kouka(0.9, 0.1)); B.potom(760, rovne); },
    radost() { tv.nalada('radost'); rovne(); B.poskoc(); B.potom(1200, klid); },
    nuda() { tv.nalada('nuda'); tv.kouka(0.3, 0.1); B.potom(2000, mrk); },
    litost() { tv.nalada('litost'); tv.kouka(0, 0.4); B.potom(1200, mrk); },
    lest() { tv.nalada('lest'); tv.kouka(-1, 0); B.potom(700, () => tv.kouka(1, 0)); B.potom(1450, rovne); B.potom(2300, mrk); },
    dvakrat() { klid(); rovne(); for (const t of [240, 470]) B.potom(t, () => { sfx.tick(); B.uder(kdo.offsetWidth / 2, 0, 1100, kdo.offsetWidth * 0.3); B.zmackni(0.9); tv.mrkni(); }); B.potom(1200, () => tv.nalada('radost')); B.potom(2200, klid); },
    pycha() { tv.nalada('pycha'); tv.kouka(0, -0.5); B.potom(2200, mrk); },
    vzpomina() { klid(); tv.kouka(-0.7, -1); B.potom(900, () => { tv.nalada('radost'); rovne(); B.poskoc(0.6); }); B.potom(2100, klid); },
    strach() { tv.nalada('strach'); tv.kouka(1, 0.2); B.potom(800, () => tv.kouka(-1, 0.2)); B.potom(1500, mrk); },
    kyve() { klid(); for (const t of [0, 320]) { B.potom(t, () => { tv.kouka(0, 0.95); B.zmackni(0.7); }); B.potom(t + 160, () => tv.kouka(0, -0.3)); } B.potom(760, () => { tv.nalada('radost'); rovne(); }); B.potom(1800, klid); },
    spal() { rovne(); tv.zavri(true); B.potom(900, () => { tv.zavri(false); tv.nalada('sok'); B.poskoc(1.2); }); B.potom(1450, () => tv.nalada('radost')); B.potom(2500, klid); },
    psi() { tv.nalada('uprimne'); rovne(); B.potom(2400, klid); },
  };
  async function ask(k) {
    const my = ++tok, x = list[k], from = x.b.getBoundingClientRect();
    ted = x; slysi = true; faq.classList.add('pta');
    for (const y of list) y.b.setAttribute('aria-pressed', String(y === x));
    B.zapomen(); const spal = tv.jaka === 'sok' || B.vzbud(true); B.zapomen(); if (!spal) { tv.zavri(false); klid(); } B.koukni(from.left + from.width / 2, from.top);
    T.style.opacity = 0; q.textContent = x.q; q.hidden = false; fly(q, from); // otázka letí nahoru, blynkr ji sleduje
    await wait(140); if (my !== tok) return;
    mer(); // poslouchá: oči vyrostou
    const kde = () => { const r = q.getBoundingClientRect(); return [r, r.top + r.height / 2]; };
    await wait(150); if (my !== tok) return;
    klid(); B.uder(kdo.offsetWidth - q.offsetWidth * 0.5 - 14, 0, 700, q.offsetWidth * 0.62); B.zmackni(0.55); // náraz
    { const [r, y] = kde(); B.koukni(r.left, y); } await wait(130); if (my !== tok) return; // čte
    { const [r, y] = kde(); B.koukni(r.right, y); } await wait(210); if (my !== tok) return;
    tv.kouka(-0.6, -0.95); await wait(190); if (my !== tok) return; // přemýšlí
    slysi = false; shift([pills], () => text(x)); mer();
    T.style.opacity = ''; T.animate([{ opacity: 0 }, { opacity: 1 }], 170); TVARE[x.jak](); sfx.pop?.();
  }
  list.forEach((x, k) => { x.b = el('button', 'b', x.q); x.b.type = 'button'; x.b.setAttribute('aria-pressed', 'false'); x.b.addEventListener('click', () => { sfx.tick(); ask(k); }); });
  pills.append(...list.map((x) => x.b)); // otázky drží přesné pořadí na počítači i na mobilu
  B.napoveda = () => { const r = list[Math.floor(Math.random() * list.length)].b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }; // když se nikdo neptá, pokukuje po otázkách
  faq.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') B.kurzor(e.clientX, e.clientY); }, { passive: true });
  faq.addEventListener('pointerdown', (e) => B.kurzor(e.clientX, e.clientY), { passive: true });
  faq.addEventListener('touchmove', (e) => B.kurzor(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
  kdo.addEventListener('pointerdown', (e) => { const r = kdo.getBoundingClientRect(); B.uder(e.clientX - r.left, e.clientY - r.top, 700, r.width * 0.3); B.zmackni(0.35); }, { passive: true });
  kdo.addEventListener('click', () => { if (slysi || !String(getSelection())) { B.zapomen(); tv.nalada('tlak'); B.poskoc(0.7); B.potom(380, () => tv.nalada('radost')); B.potom(1300, klid); } });
  new IntersectionObserver(([e]) => { B.bez(e.isIntersecting); if (e.intersectionRatio > 0.45 && B.spi) setTimeout(() => B.vzbud(), 260); }, { threshold: [0, 0.5] }).observe(kdo);
  film.asked = () => { if (ted && !slysi) text(ted); mer(true); };
  faq.classList.add('ziva'); $('ask').hidden = false; $('qas').hidden = true;
  film.styled.then(() => film.asked());
  let bylo = '';
  addEventListener('resize', () => { const je = `${innerWidth} ${kdo.offsetHeight}`; if (je !== bylo) { bylo = je; film.asked(); } });
}

// ---------- pozvánka ----------
/** Kdo už v tomhle prohlížeči otevřel nastavení, má tu rovnou svůj kód. Ostatním QR kód otevře web. */
/** QR kód má oči: koukají za prstem nebo kurzorem a občas mrknou. V klidu jsou přesně tam, kde je foťák čeká. */
function kodOci(modulu) {
  const code = $('qrS').querySelector('.code'); if (!modulu || code.querySelector('.oko')) return;
  code.style.setProperty('--mo', `${100 / modulu}%`);
  const oci = [5, modulu - 8].map((x) => { const i = el('i', 'oko'), b = el('b'); i.style.left = `${x / modulu * 100}%`; i.style.top = `${5 / modulu * 100}%`; i.append(b); code.append(i); return i; });
  if (calm) return;
  const tady = () => K.on && K.inv && Math.abs(K.t - K.inv) < 0.3; let zpet = 0;
  const kouka = (x, y) => oci.forEach((i) => { i.firstChild.style.transform = `translate(${(x * 21).toFixed(1)}%, ${(y * 21).toFixed(1)}%)`; });
  const mrk = (i, t = 230) => i.animate([{ transform: 'none' }, { transform: 'scaleY(0.12)', offset: 0.42 }, { transform: 'scaleY(0.12)', offset: 0.6 }, { transform: 'none' }], { duration: t, easing: 'ease-in-out' });
  const za = (e) => { if (!tady()) return; const r = code.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height * 0.21, l = Math.hypot(x, y) || 1, s = Math.min(1, l / 90); kouka(x / l * s, y / l * s); clearTimeout(zpet); zpet = setTimeout(() => kouka(0, 0), 1300); };
  for (const co of ['pointermove', 'pointerdown']) pinned.addEventListener(co, za, { passive: true });
  let n = 0;
  (function zij() {
    setTimeout(() => { if (tady()) { n += 1; if (n % 3 === 1) mrk(oci[1], 420); else { mrk(oci[0]); mrk(oci[1]); } if (n % 3 === 2) { kouka(-0.9, -0.5); clearTimeout(zpet); zpet = setTimeout(() => kouka(0, 0), 700); } } zij(); }, 1500 + Math.random() * 1700);
  })();
}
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
    let n = 0; const bez = svg.replace(/<rect [^>]*width="3" height="3"[^>]*>/g, (r) => (n++ < 2 ? '' : r)); // dva horní čtverce jsou živé oči, kreslí je stránka
    $('inv-qr').src = URL.createObjectURL(new Blob([(n === 3 ? bez : svg).replace(/#0A2F86|#1552BD/g, '#000').replace(/<image[^>]*>/, '')], { type: 'image/svg+xml' }));
    if (n === 3) kodOci(Number(svg.match(/viewBox="0 0 (\d+)/)?.[1]));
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
  const s = await json('api/status'), free = s?.billing ? s.free : 0;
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
    if (free) { // počet odpovědí zadarmo určuje server
      [...lide.children].forEach((e, k) => { e.hidden = k >= free; });
      $('price-h').textContent = `${free === 1 ? 'Jednoho člověka' : `${free}\u00a0${free < 5 ? 'lidi' : 'lidí'}`} usmíříš zadarmo`;
      $('price-free').textContent = `${free === 1 ? 'Za\u00a0první odpověď' : `Za\u00a0${free < 5 ? 'první' : 'prvních'} ${free}\u00a0${odpovedi(free)}`}. Kartu ani registraci po\u00a0tobě nechceme.`;
    } else if (s.billing) { // server nedává nic zadarmo, tak se to ani neslibuje
      $('price-h').textContent = 'Klid má svou cenu';
      $('n0').textContent = ''; $('n0').parentElement.hidden = true;
      [...lide.children].forEach((e) => { e.hidden = true; });
    }
  }
  const settle = () => film.begun.then(() => { tryLayout(); studioLayout(); film.measureIsland(); onScroll(); });
  if (s?.invite) invite(s.invite);
  keep(() => { stages({ price: Boolean(s?.billing), inv: Boolean(s?.invite) }); film.asked(); });
  const show = () => { K.price = plan.price ? 1 : 0; K.inv = plan.inv ? K.price + 1 : 0; settle(); };
  if (!s?.billing) { show(); return; }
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
