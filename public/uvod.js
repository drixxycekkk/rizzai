// Nová úvodní stránka, zatím k porovnání na /tech2. Záběr nahoře řídí tech2.js, tady je to, co pokračuje pod ním: tlačítka podle zařízení, menu v ostrůvku, zkouška,
// jazyky, studio s detailem tlačítka a cenou, pozvánka, otázky a závěr. O ceně, pozvánce a učení se píše, jen když je zapnuté placení.
import { film } from './tech2.js';
import { SCENES } from './ukazky.js';

const { L, R, END, calm, isl } = film;
const $ = (id) => document.getElementById(id);
const html = document.documentElement, css = getComputedStyle(html);
const SPRING = css.getPropertyValue('--spring').trim(), POP = css.getPropertyValue('--pop').trim();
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
const pop = (e) => { if (!calm) e.animate([{ transform: 'scale(0.4)', opacity: 0 }, { opacity: 1, offset: 0.14 }, { transform: 'none', opacity: 1 }], { duration: 614, easing: POP }); };
/** Provede změnu a prvky, které se při ní posunuly, na nové místo dojedou na pružině. */
function shift(list, change) {
  const was = calm ? [] : [...list].map((e) => [e, e.getBoundingClientRect()]);
  change();
  for (const [e, a] of was) {
    if (!e.isConnected) continue;
    const b = e.getBoundingClientRect(), y = a.top - b.top;
    if (Math.abs(y) > 0.5 && Math.abs(y) < innerHeight) e.animate([{ transform: `translateY(${y}px)` }, { transform: 'none' }], { duration: 572, easing: SPRING });
  }
}
/** Bublina vyletí z místa, kde byla nabídka nebo pole pro zprávu. */
function fly(e, from) {
  if (calm || !from) return;
  const b = e.getBoundingClientRect();
  e.animate([{ transform: `translate(${px(from.right - b.right)}, ${px(from.bottom - b.bottom)}) scale(${Math.min(1, from.width / b.width).toFixed(3)}, 1)`, transformOrigin: '100% 100%' }, { transform: 'none', transformOrigin: '100% 100%' }], { duration: 572, easing: SPRING });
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
const chips = (h) => [h.short && 'krátce', h.long && 'delší zpráva', h.small && 'malé písmeno na začátku', h.big && 'velké písmeno na začátku', h.bare && 'bez háčků', h.marks && 's háčky', h.dot && 'tečka na konci', h.laugh && `„${h.laugh}“`, h.emoji].filter(Boolean).slice(0, 4);
function sentence(h) {
  const how = [h.short && 'krátce', h.small && 'malými písmeny', h.bare && 'bez háčků', h.marks && 's háčky'].filter(Boolean);
  const list = how.length > 1 ? `${how.slice(0, -1).join(', ')} a\u00a0${how.at(-1)}` : how[0];
  const end = [list && `Píšeš ${list}.`, h.dot ? 'Na konci děláš tečku.' : h.open && 'Tečku na konci nedáváš.', h.laugh && `Směješ se ‚${h.laugh}‘.`, h.emoji && `Používáš ${h.emoji}.`].filter(Boolean);
  return end.slice(0, 3).join(' ');
}

const talk = $('talk');
const made = new Map(); // tón → slib odpovědi
const TONE = { auto: 'Podle chatu', flirt: 'Víc flirtu', humor: 'Víc humoru', short: 'Stručně', warm: 'Mile' };
let scene = 'kamarad', said = '', turn = 0, learns = false; // turn: když člověk začne znovu, staré odpovědi se zahodí
let mine = null; // bublina s napsanou odpovědí

function tails() { const b = [...talk.querySelectorAll('.b')]; b.forEach((e, k) => e.classList.toggle('notail', b[k + 1]?.classList.contains('me') === e.classList.contains('me'))); }
/** Přidá bublinu; `also` je změna pod chatem, která proběhne zároveň, takže se všechno posune jedním pohybem. */
function say(from, text, src, also) {
  const p = el('p', `b ${from}`, text ?? '');
  if (text === null) { p.classList.add('dots'); p.setAttribute('aria-label', 'píše'); p.append(el('i'), el('i'), el('i')); }
  shift(talk.children, () => { also?.(); talk.append(p); tails(); });
  if (src) fly(p, src); else pop(p);
  return p;
}
/** Co je pod chatem: pole s nabídkou, tlačítko, pole s vloženou odpovědí, nebo volba tónu. */
function only(id) { for (const x of ['starts', 'write', 'try-hold', 'glue', 'after']) $(x).hidden = !(x === id || (id === 'write' && x === 'starts')); }
const note = (text, head) => $('try-note').replaceChildren(...(head ? [el('b', '', head)] : []), text);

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
  if (!said) { $('try-text').focus(); return; }
  const my = ++turn, from = src.getBoundingClientRect(), h = habits(said), about = sentence(h);
  made.clear();
  $('try-text').blur();
  say('me', said, from, () => { only('glue'); $('glue-t').textContent = ''; });
  write('auto'); // ať je odpověď hotová, než člověk tlačítko podrží
  await wait(560);
  if (my !== turn) return;
  const seen = el('p', 'seen');
  seen.append(...chips(h).map((t) => el('span', '', t)));
  shift(talk.children, () => talk.append(seen));
  [...seen.children].forEach((c, k) => { if (!calm) c.animate([{ transform: 'scale(0.3)', opacity: 0 }, { opacity: 1, offset: 0.14 }, { transform: 'none', opacity: 1 }], { duration: 614, delay: k * 110, easing: POP, fill: 'backwards' }); });
  if (about) note(learns ? 'Tohle jde poznat z jedné tvojí zprávy. Po pár chatech ví víc a najdeš to v\u00a0nastavení. Učení tam i\u00a0vypneš.' : 'Tohle jde poznat z\u00a0jedné tvojí zprávy.', about);
  await wait(900);
  if (my !== turn) return;
  const dots = say('them', null);
  await wait(1200);
  if (my !== turn) return;
  dots.remove();
  say('them', SCENES[scene].chat[1]);
  await wait(300);
  if (my !== turn) return;
  only('try-hold');
  pop($('try-hold'));
}

async function answer(tone) {
  const my = turn, moods = [...$('moods').children], redo = mine;
  for (const b of moods) { b.setAttribute('aria-pressed', String(b.dataset.tone === tone)); b.disabled = true; }
  untoast();
  if (!redo) { only('glue'); $('glue-t').textContent = ''; }
  film.idleIsland();
  isl.classList.add('busy');
  const [d] = await Promise.all([write(tone), wait(redo ? 420 : 760)]);
  if (my !== turn) { film.idleIsland(); return; }
  if (!d) {
    film.idleIsland();
    for (const b of moods) b.disabled = false;
    note('Nejde se připojit. Zkontroluj internet a zkus to znovu.');
    if (!redo) only('try-hold');
    return;
  }
  isl.classList.add('done');
  await wait(400);
  film.idleIsland();
  if (my !== turn) return;
  toast('blynkr · Zkopírováno', d.reply, 4200);
  if (redo) {
    await wait(700);
    if (my !== turn) return;
    shift(talk.children, () => { redo.textContent = d.reply; });
    pop(redo);
  } else {
    // stejně jako v telefonu: podržíš prst v poli, Vložit, odeslat
    await wait(Math.min(2400, 1000 + d.reply.length * 16));
    if (my !== turn) return;
    untoast();
    const menu = $('glue-m');
    menu.classList.add('show');
    await wait(620);
    menu.classList.add('tap');
    await wait(130);
    menu.classList.remove('show', 'tap');
    if (my !== turn) return;
    shift(talk.children, () => { $('glue-t').textContent = d.reply; });
    await wait(760);
    const go = $('glue').querySelector('.go');
    go.classList.add('tap');
    await wait(120);
    go.classList.remove('tap');
    if (my !== turn) return;
    mine = say('me', d.reply, $('glue').getBoundingClientRect(), () => { $('glue-t').textContent = ''; });
    await wait(700);
    if (my !== turn) return;
    shift(talk.children, () => only('after'));
    [...$('moods').children, $('retry')].forEach((b, k) => { if (!calm) b.animate([{ transform: 'scale(0.4)', opacity: 0 }, { opacity: 1, offset: 0.14 }, { transform: 'none', opacity: 1 }], { duration: 614, delay: k * 50, easing: POP, fill: 'backwards' }); });
  }
  for (const b of moods) b.disabled = false;
  note(d.ready ? 'Připravená ukázka. Opravdové odpovědi píše umělá inteligence podle tvého chatu.' : 'Tohle napsala umělá inteligence podle tvojí zprávy. Nic z\u00a0toho se neukládá.');
}

const word = (text, data) => { const b = el('button', '', text); b.type = 'button'; Object.assign(b.dataset, data); return b; };
function again(first) {
  turn += 1; mine = null;
  untoast(); film.idleIsland();
  const s = SCENES[scene];
  talk.replaceChildren();
  talk.classList.toggle('mail', Boolean(s.mail));
  $('with').textContent = s.who; $('try-i').textContent = s.who[0]; $('try-to').textContent = s.to;
  $('starts').replaceChildren(...s.starts.map((t) => { const b = word(t); b.className = 'b me'; return b; }));
  $('moods').replaceChildren(...s.tones.map((t) => { const b = word(TONE[t], { tone: t }); b.setAttribute('aria-pressed', String(t === 'auto')); return b; }));
  $('try-text').value = '';
  only('write');
  note('Klepni na odpověď, nebo napiš vlastní. Nic se neukládá.');
  const p = el('p', 'b them', s.chat[0]);
  talk.append(p);
  if (!first) [p, ...$('starts').children].forEach((e, k) => { if (!calm) e.animate([{ transform: 'scale(0.4)', opacity: 0 }, { opacity: 1, offset: 0.14 }, { transform: 'none', opacity: 1 }], { duration: 614, delay: k * 60, easing: POP, fill: 'backwards' }); });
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
again(true);

// okraj telefonu se u akčního tlačítka vyboulí, jako když ho opravdu zmáčkneš
const edge = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
edge.setAttribute('class', 'edge'); edge.setAttribute('viewBox', '0 0 12 170'); edge.setAttribute('width', '12'); edge.setAttribute('height', '170'); edge.setAttribute('aria-hidden', 'true');
edge.append(Object.assign(document.createElementNS('http://www.w3.org/2000/svg', 'path')));
edge.firstChild.setAttribute('d', 'M0 0C0 34 11 40 11 85S0 136 0 170Z');
document.body.append(edge);
{
  const hold = $('try-hold');
  let timer = 0;
  const up = () => { hold.classList.remove('down'); edge.classList.remove('on'); };
  const go = () => { clearTimeout(timer); timer = 0; up(); navigator.vibrate?.(12); answer('auto'); };
  hold.addEventListener('pointerdown', () => { hold.classList.add('down'); if (phone) edge.classList.add('on'); timer = setTimeout(go, 450); });
  for (const t of ['pointerup', 'pointerleave', 'pointercancel']) hold.addEventListener(t, () => { if (timer) { clearTimeout(timer); timer = 0; up(); } });
  hold.addEventListener('click', () => { if (!hold.hidden) go(); }); // stačí i klepnout, nebo Enter
  hold.addEventListener('contextmenu', (e) => e.preventDefault());
}

// ---------- jazyky: koncept v češtině se označí a odejde přeložený ----------
const DRAFT = 'jo ale az vecer, rano mam brigadu';
const LANGS = [
  ['are you free on saturday? 🙂', 'yeah but only in the evening, got work in the morning', 'Česky → anglicky'],
  ['hast du am samstag zeit? 🙂', 'ja aber erst abends, morgens muss ich arbeiten', 'Česky → německy'],
  ['¿tienes tiempo el sábado? 🙂', 'sí pero por la noche, por la mañana trabajo', 'Česky → španělsky'],
];
const lq = $('lq'), la = $('la'), langs = [...$('langs').children];
const inLa = (t) => { const s = el('span', '', t); la.replaceChildren(s); };
let lang = 0, lTok = 0;
async function speak(k) {
  const my = ++lTok, ok = () => my === lTok;
  lang = k;
  langs.forEach((b, i) => b.setAttribute('aria-pressed', String(i === k)));
  const [q, a] = LANGS[k];
  lq.textContent = q; pop(lq);
  // pole pro zprávu je rovnou tak velké jako hotová bublina, takže se překlad vymění na místě
  la.className = 'b me gone'; la.style.width = la.style.height = ''; inLa(a);
  const size = la.getBoundingClientRect();
  la.style.width = px(size.width + 0.5); la.style.height = px(size.height);
  la.className = 'b me cz gone'; inLa(DRAFT);
  await wait(620); if (!ok()) return;
  la.classList.remove('gone'); pop(la);
  await wait(1500); if (!ok()) return;
  isl.classList.add('busy');
  la.classList.add('sel');
  await wait(900); if (!ok()) return;
  film.idleIsland();
  la.className = 'b me'; inLa(a);
  if (calm) return;
  la.animate([{ transform: 'scale(0.955)' }, { transform: 'none' }], { duration: 614, easing: POP });
  await wait(3800); if (!ok()) return;
  speak((k + 1) % LANGS.length);
}
langs.forEach((b, k) => b.addEventListener('click', () => { film.idleIsland(); speak(k); }));
let talking = false;
addEventListener('resize', () => { la.style.width = la.style.height = ''; });
new IntersectionObserver(([e]) => {
  if (e.isIntersecting && !talking) { talking = true; speak(lang); } else if (!e.isIntersecting && talking) { talking = false; lTok++; film.idleIsland(); }
}, { rootMargin: '0px 0px -18% 0px' }).observe(document.querySelector('.lang-c'));

// ---------- studio podruhé: detail tlačítka, pak cena ----------
const pinned = $('studio'), pin = $('pin'), tag = $('tag'), stA = $('stA'), stB = $('stB');
const K = { t: -2, T: -2, v: 0, on: false, raf: 0, last: 0, rest: false, press: 0, vp: 0, to: 0, kick: 0, vk: 0, lit: 0.12, vl: 0, next: 0, a: null, b: null, rows: [], price: false };
const rad = Math.PI / 180;
function studioLayout() {
  if (!film.studio) return;
  const { vw, vh, sh, m, U } = L;
  // telefon leží šikmo přes scénu, hrana s tlačítkem je nejblíž; při odjezdu se vysune ven po své délce
  if (m) {
    K.a = film.aim(film.pose(0, 0, 2 * U, 10, 88, -76), { x: -214, y: -273, z: 0 }, vw * 0.56, sh * 0.83);
    K.b = { ...K.a, x: K.a.x + vw * 2, y: K.a.y + sh * 0.5, ry: 60 * rad };
  } else {
    K.a = film.aim(film.pose(0, 0, 2.5 * U, 8, 58, -72), { x: -214, y: -273, z: 0 }, vw * 0.73, sh * 0.63);
    K.b = { ...K.a, x: K.a.x + vw * 1.15, y: K.a.y + sh * 0.5, ry: 36 * rad };
  }
  K.tagW = tag.offsetWidth;
  if (!K.price) return;
  if (!K.rows.length) K.rows = [$('n0'), $('n1')].filter((e) => e.textContent).map((e) => film.letters(e.textContent.replace(/\u00a0/g, ' ')));
  const [zero, paid] = K.rows, side = L.edge, wide = vw - 2 * side;
  const cost = stB.querySelectorAll('.cost');
  if (m) {
    // na mobilu jsou obě částky natřené na zdi pod sebou, popisek vždy hned pod svojí
    const head = stB.querySelector('h2'), top = head.offsetTop + head.offsetHeight, room = sh - top - 20, em = Math.min(wide / zero.wide, room * 0.3);
    K.rows.forEach((row, k) => {
      const e = Math.min(em, wide / row.wide), base = top + room * (k ? 0.53 : 0.04) + row.w.up * e + 6;
      film.hang(row, e, side, base);
      cost[k].style.setProperty('--b', 'auto'); cost[k].style.top = px(base + 0.1 * e);
    });
  } else {
    const gap = 0.55, em = Math.min(paid ? wide / (zero.wide + paid.wide + gap) : wide * 0.6, sh * 0.42);
    film.hang(zero, em, side);
    if (paid) film.hang(paid, em, side + (zero.wide + gap) * em);
    cost[0].style.setProperty('--b', px(sh * 0.065 + em * 0.86)); cost[1].style.setProperty('--b', px(sh * 0.065 + em * 0.86));
    cost[1].style.setProperty('--x', px((zero.wide + gap) * em));
  }
}
function pinStep(dt) {
  const w = 12, d = K.t - K.T, e = Math.exp(-w * dt), c = K.v + w * d;
  K.t = K.T + (d + c * dt) * e; K.v = (K.v - w * c * dt) * e;
  if (calm || (Math.abs(K.t - K.T) < 0.0004 && Math.abs(K.v) < 0.002)) { K.t = K.T; K.v = 0; }
  const pr = K.to ? 900 : 620, dr = K.to ? 44 : 30;
  K.vp += ((K.to - K.press) * pr - K.vp * dr) * dt; K.press += K.vp * dt;
  K.vk += (-K.kick * 190 - K.vk * 13 + (K.to - K.press) * 260) * dt; K.kick += K.vk * dt;
  const lit = K.T > -0.5 || K.bright ? 1 : 0.12; K.bright ||= lit === 1; // světla se rozsvítí, když scéna dojede, a zůstanou
  if (calm) K.lit = lit; else { K.vl += ((lit - K.lit) * 90 - K.vl * 15) * dt; K.lit += K.vl * dt; }
  film.ptr.x += (film.ptr.tx - film.ptr.x) * Math.min(1, dt * 5); film.ptr.y += (film.ptr.ty - film.ptr.y) * Math.min(1, dt * 5);
  K.busy = false;
  K.rows.forEach((row, k) => { const o = K.t - 1; if (Math.abs(o) < 1.2) { film.follow(row, Math.max(0, -o) * row.go * (1.15 + 0.5 * k), dt, K.last); K.busy ||= row.busy; } else row.cold = true; });
}
function pinDraw(now) {
  const { vw, vh, m } = L, t = K.t, go = K.price ? ease(seg(t, 0.28, 0.95)) : 0;
  const p = film.mix(K.a, K.b, go), idle = calm ? 0 : 1;
  // odlesky po hraně přeběhnou, jak scéna přijíždí a jak hne kurzorem
  p.ry += ((t < 0 ? t * 26 : t * 9) + film.ptr.x * 5 * idle + Math.sin(now * 0.0006) * 1.3 * idle + K.kick * 0.6) * rad;
  p.rx += (Math.cos(now * 0.0005) * 0.9 * idle - film.ptr.y * 3 * idle) * rad;
  p.y += Math.sin(now * 0.0009) * 3 * idle;
  p.press = K.press * 2.7; p.shadow = 1; p.sheen = 1; p.night = 0;
  const rows = K.price && t > -0.1 ? K.rows : [];
  film.shoot({ lit: clamp(K.lit, 0, 1.1), aim: [-0.14 * vw, -0.16 * L.sh] }, rows, go < 0.999 ? p : null);
  const a = clamp((K.lit - 0.3) * 2.2) * (K.price ? 1 - seg(t, 0.2, 0.42) : 1), b = seg(t, 0.62, 0.86);
  film.show(stA, a > 0); stA.style.opacity = a;
  film.show(stB, b > 0); stB.style.opacity = b;
  film.show(tag, a > 0.02);
  if (a > 0.02) {
    const [x, y] = film.project(p, { x: -219, y: -273, z: 0 }, vw, vh);
    tag.style.opacity = a; tag.style.transform = `translate(${px(x - K.tagW)}, ${px(y)})`;
  }
  return m;
}
function pinLoop(now) {
  K.raf = 0;
  if (!K.on) return;
  const gap = now - K.last, dt = Math.min(0.034, gap / 1000 || 0.016);
  K.last = now;
  film.pace(gap);
  const n = Math.ceil(dt / 0.009);
  for (let k = 0; k < n; k++) pinStep(dt / n);
  // tlačítko se samo zmáčkne, ať je vidět, že je skutečné
  if (!calm && K.t > -0.12 && K.t < 0.3 && now > K.next) { K.next = now + 3600; K.to = 1; setTimeout(() => { K.to = 0; }, 420); }
  const still = K.t === K.T && !K.busy && Math.abs(K.vp) < 0.01 && Math.abs(K.vk) < 0.05 && Math.abs(K.vl) < 0.002;
  K.rest = !calm && still && !K.rest; // v klidu stačí každý druhý snímek
  if (!K.rest) pinDraw(now);
  if (!calm || K.t !== K.T || Math.abs(K.vl) > 0.001) K.raf = requestAnimationFrame(pinLoop);
}
function pinWake() { if (K.on && !K.raf && !document.hidden) { if (performance.now() - K.last > 120) K.last = performance.now() - 16; K.raf = requestAnimationFrame(pinLoop); } }
document.addEventListener('visibilitychange', pinWake);
// Ostrý web prodává, proto má cena i pozvánka svoje místo hned. Když server odpoví jinak, zase zmizí.
function sells(on) {
  for (const e of document.querySelectorAll('[data-price]')) e.hidden = !on;
  pinned.style.setProperty('--n', film.studio ? (on ? '2.45' : '1.35') : '1');
}
sells(true); $('pozvi').hidden = false;

// ---------- scroll: která část je na řadě ----------
const parts = [
  { el: $('zkus'), name: 'Zkus to', bg: '#ffffff' }, { el: $('jazyky'), name: 'Jazyky', bg: '#000000' }, { el: pinned, name: 'Za minutu ho máš', bg: '#00C2F5' },
  { el: $('pozvi'), name: 'Pozvi kamaráda', bg: '#ffffff' }, { el: $('otazky'), name: 'Otázky', bg: '#ffffff' },
];
const box = $('endbox');
/** Když nad čtenářem něco přibude nebo zmizí, stránka se posune o stejný kus, takže čte dál na stejném místě. */
function keep(change) {
  const at = [...parts.map((p) => p.el), box].findLast((e) => e.getClientRects().length && e.getBoundingClientRect().top < innerHeight / 2), y = at?.getBoundingClientRect().top;
  change();
  const d = at?.getClientRects().length ? at.getBoundingClientRect().top - y : 0;
  if (Math.abs(d) > 0.5) scrollBy({ top: d, behavior: 'instant' });
}
let part = null, ended = false, queued = false, freeName = '5 odpovědí zdarma';
function scrolled() {
  queued = false;
  const y = scrollY, top = END * L.sh;
  html.classList.toggle('free', y > top + L.vh - 3); // pod záběrem se už nepřitahuje, list se posouvá volně
  const r = pinned.getBoundingClientRect();
  if (film.studio) {
    const on = r.top < L.vh && r.bottom > 0;
    K.T = -r.top / L.vh;
    if (on !== K.on) {
      K.on = on;
      if (on) { K.t = K.T; K.v = 0; K.next = 0; film.lend(pin); studioLayout(); pinDraw(performance.now()); } else if (y < top + L.vh) film.lend(null);
    }
    pinWake();
  }
  if (y < top + L.vh * 1.1 && !K.on) film.lend(null);
  // závěr odkryje odjíždějící list
  const e = box.getBoundingClientRect(), left = clamp((e.bottom - L.vh) / L.vh);
  film.show($('sEnd'), e.top < 2);
  if (e.top < 2) film.drawEnd(left, outC(1 - left));
  if (left < 0.12 && !ended) { ended = true; setTimeout(() => film.flash($('sEnd')), 500); } else if (left > 0.6) ended = false;
  // text ostrůvku a barva lišty prohlížeče
  let now = null;
  if (y > top + L.vh * 0.55) {
    now = left < 0.55 ? { name: freeName, bg: '#000000' } : parts.findLast((p) => !p.el.hidden && p.el.getBoundingClientRect().top < L.sh * 0.45) || parts[0];
    if (now.el === pinned && K.price && K.T > 0.6) now = { name: 'Cena', bg: '#00C2F5' };
  }
  film.over = !!now;
  html.classList.toggle('under', y > top + 2);
  html.classList.toggle('dim', now?.bg === '#000000');
  if (now?.name !== part?.name) { part = now; const a = now || film.scene(); if (a) { film.label(a.name || 'blynkr'); film.tint(a); } }
}
const onScroll = () => { if (!queued) { queued = true; requestAnimationFrame(scrolled); } };
addEventListener('scroll', onScroll, { passive: true });
film.after = () => { studioLayout(); part = null; scrolled(); };
film.begun.then(() => { studioLayout(); scrolled(); });

// ---------- otázky: odpověď vyskočí jako zpráva a další otázky uhnou ----------
$('qas').addEventListener('click', (e) => {
  const s = e.target.closest('summary');
  if (!s) return;
  e.preventDefault();
  const d = s.parentElement, on = !d.open;
  shift([...$('qas').children].filter((x) => x.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_PRECEDING), () => { d.open = on; });
  if (on) pop(d.querySelector('.qa-a .b'));
});

// ---------- pozvánka ----------
/** Kdo už v tomhle prohlížeči otevřel nastavení, má tu rovnou svůj kód. Ostatním QR kód otevře web. */
async function invite(terms) {
  keep(() => { $('inv-p').textContent = `Ty dostaneš ${terms.me}\u00a0${odpovedi(terms.me)} zdarma, kamarád ${terms.friend}\u00a0navíc.${terms.off ? ` S\u00a0předplatným máš k\u00a0tomu ${terms.off}\u00a0% slevu na další platbu.` : ''}`; });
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
  if (own) keep(() => { $('inv-state').textContent = 'Tohle je tvoje pozvánka. Odměna přijde, až ji kamarád začne používat.'; });
  b.addEventListener('click', async () => {
    if (navigator.share && phone) { try { await navigator.share({ text: 'Nevíš, co odepsat? blynkr to napíše tak, jak píšeš ty.', url: link }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(link); b.textContent = 'Odkaz je zkopírovaný'; setTimeout(() => { b.textContent = 'Poslat odkaz'; }, 2500); } catch { $('inv-state').textContent = link; }
  });
}

// ---------- cena a učení ----------
(async () => {
  const s = await json('api/status'), free = s?.billing ? s.free : 0;
  const gift = s?.invite && /(?:^|; )codepsat_p=/.test(document.cookie) ? s.invite.friend : 0; // přišel přes odkaz od kamaráda
  if (s) {
    const all = free + gift, first = `${free === 1 ? 'První' : free < 5 ? 'První' : 'Prvních'} ${free}\u00a0${odpovedi(free)}`;
    $('freeN').textContent = !free ? 'Bez registrace.' : gift ? `Od kamaráda máš ${gift}\u00a0${odpovedi(gift)} navíc. Celkem ${all} zdarma.` : `${first} ${free === 1 ? 'je' : free < 5 ? 'jsou' : 'je'} zdarma.`;
    $('endFree').textContent = `${all ? `${all}\u00a0${odpovedi(all)} zdarma. ` : ''}Přidáš za minutu, bez registrace.`;
    freeName = all ? `${all} ${odpovedi(all)} zdarma` : 'Za minutu ho máš';
    if (gift) { film.begun.then(() => setTimeout(() => toast('Dárek od kamaráda', `${gift}\u00a0${odpovedi(gift)} navíc. Celkem ${all} zdarma.`, 6500), 1600)); }
    $('price-free').textContent = `${free === 1 ? 'První odpověď' : first}. Bez registrace a\u00a0bez karty.`;
  }
  const settle = () => film.begun.then(() => { studioLayout(); film.measureIsland(); onScroll(); });
  if (s?.invite) invite(s.invite); else keep(() => { $('pozvi').hidden = true; });
  if (!s?.billing) { keep(() => sells(false)); settle(); return; }
  learns = true;
  const plan = await json('api/plan');
  if (plan?.available) {
    const [amount, ...every] = plan.label.split(' '); // „10 Kč měsíčně“: uvnitř částky je pevná mezera
    const unit = every.join(' ');
    $('n1').textContent = amount;
    $('price-unit').textContent = unit.charAt(0).toUpperCase() + unit.slice(1);
    keep(() => { $('price').hidden = false; });
  }
  if (plan?.manage) $('price-plus').textContent += ' Zrušíš kdykoli v\u00a0nastavení.';
  K.price = true;
  settle();
})();

// Dřívější verze webu byla appka, která se ukládala do prohlížeče. Tady ji odhlásíme, ať neukazuje staré stránky.
navigator.serviceWorker?.getRegistrations().then((list) => list.forEach((r) => r.unregister())).catch(() => {});
