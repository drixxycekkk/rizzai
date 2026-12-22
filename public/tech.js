// blynkr /tech – celá stránka je jeden záběr. Plátno stojí, scroll jen posouvá čas `s`:
// 0 úvod · 1 podrž · 2 čte · 3 píše · 4 hotovo · 5 benzínka · 6 kdekoliv · 7 práce · 8 zní jako ty · 9–10,6 komukoliv · 11,6 závěr
// Mezi zastávkami vede pohyb scroll (kamera, okna), na zastávce se přehraje, co by udělal skutečný iPhone.
import { createPhone, screenMatrix, project, SCREEN, ACTION } from './tech-phone.js';

const $ = (id) => document.getElementById(id);
const html = document.documentElement, body = document.body;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const css = getComputedStyle(html);
const SPRING = css.getPropertyValue('--spring').trim(), POP = css.getPropertyValue('--pop').trim();
html.classList.add('on', 'jump'); // přitahování k zastávkám se zapne, až když jsou zastávky na místě

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const seg = (x, a, b) => clamp((x - a) / (b - a));
const ease = (t) => t * t * (3 - 2 * t);
const outC = (t) => 1 - (1 - t) ** 3;
const rad = Math.PI / 180;
const sleep = (ms) => new Promise((r) => { setTimeout(r, calm ? Math.min(ms, 40) : ms); });
const show = (el, on) => el.classList.toggle('off', !on);
const px = (n) => `${n.toFixed(2)}px`;

// ---------- prvky ----------
const set = $('set'), canvas = $('gl'), screen = $('screen'), app = $('app'), lift = $('lift'), frame = $('frame');
const thr = $('thr'), field = $('field'), send = $('send'), paste = $('paste'), island = $('island'), ntf = $('ntf'), flash = $('flash'), squish = $('squish');
const hold = $('hold'), isl = $('isl'), islT = $('islT'), linksBox = document.querySelector('.links');
const words = [...$('giant').children], caps = [...document.querySelectorAll('.cap')], steps = [...document.querySelectorAll('.steps-l li')];
const st = screen.querySelector('.st'), homebar = screen.querySelector('.homebar');
const stops = [...document.querySelectorAll('.stop')].map((el) => ({ el, at: +el.dataset.at }));
const END = stops.at(-1).at, NAMES = 9, STEP = 0.4;

// stíny dvou karet, které jsou zároveň okny (výřez by jejich vlastní stín uřízl)
const shadowOf = (win) => { const i = document.createElement('i'); i.className = 'cs off'; win.before(i); return i; };
const winB = { el: $('wBenz'), cam: $('wBenz').firstElementChild, word: $('benzW'), sh: shadowOf($('wBenz')), W: 1680, H: 2240 };
const winP = { el: $('wPrace'), cam: $('wPrace').firstElementChild, word: $('lockC'), sh: shadowOf($('wPrace')), W: 1500, H: 2667 };
const winE = { el: $('sEnd'), cam: $('sEnd').querySelector('.cam'), word: $('endW'), W: 1500, H: 2667 };

let phone = null;
try { phone = createPhone(canvas); } catch { phone = null; }
if (!phone) html.classList.add('no3d');

// ---------- chaty v telefonu ----------
// t = zprávy, r = odpověď od blynkr, n = čeho si při čtení všimne (0 je profilovka, pak zprávy v pořadí)
const chats = [
  { n: 'Saša', i: 'S', t: [['day', 'Dnes 20:41'], ['pic', 'img/foto/zapad.webp'], ['them', 'koukej na ten západ 😄'], ['me', 'ty jo parada, ja jeste v praci xd'], ['them', 'jak dopadla ta prezentace?'], ['me', 'dobry, sef byl v klidu'], ['me', 'hlavne ze uz to mam za sebou'], ['them', 'tak to gratuluju 🎉'], ['them', 'a co víkend, máš něco v plánu?']],
    r: 'zatim nic, ale jestli mas tip tak se necham premluvit xd', notes: { 0: 'kamarád', 5: 'bez háčků', 8: 'ptá se na víkend' } },
  { n: 'Kája', i: 'K', t: [['day', 'Dnes 18:02'], ['them', 'hele, nejsi ty z té lezecké stěny?'], ['me', 'jo 😄 jak to víš?'], ['them', 'máš to na profilovce'], ['them', 'takže taky lezeš?'], ['me', 'jo, hlavně boulder'], ['me', 'začalo to jako vtip a teď jsem tam 3x týdně'], ['them', 'tak to mi musíš ukázat'], ['me', 'klidně, ale varuju, první den bolí ruce'], ['them', 'to zvládnu 💪'], ['them', 'kam chodíš?']],
    r: 've čtvrtek jdu na smíchov, pojď se mnou a uvidíš', notes: { 0: 'seznamujete se', 2: 's humorem', 10: 'chce jít s tebou' } },
  { n: 'Petr z práce', i: 'P', t: [['day', 'Dnes 9:12'], ['them', 'Ahoj, máš prosím chvilku?'], ['me', 'Ahoj, jasně.'], ['them', 'Klient přesunul schůzku na pátek ráno.'], ['them', 'Stihneš do té doby prezentaci?'], ['me', 'Ano, už na ní dělám.'], ['them', 'Super, díky.'], ['them', 'Chce vidět i výsledky kampaně.'], ['me', 'Dobře, dám je hned na začátek.'], ['them', 'Přidáš tam i čísla za listopad?']],
    r: 'Jasně, doplním je a ve čtvrtek ti ji pošlu ke kontrole.', notes: { 0: 'kolega', 2: 'spisovně, s tečkou', 9: 'chce čísla' } },
];
function bubble(who, text, more = '') {
  const p = document.createElement('p');
  p.className = who === 'day' ? 'day' : `m ${who === 'pic' ? 'them pic' : who}${more}`;
  if (who === 'pic') p.append(Object.assign(new Image(), { src: text, alt: '' })); else p.textContent = text;
  return p;
}
const blank = () => Object.assign(document.createElement('span'), { className: 'ph-t', textContent: 'iMessage' });
let chat = chats[0];
function load(c) {
  chat = c;
  $('whoN').textContent = c.n;
  $('whoI').textContent = c.i;
  const who = c.t.map(([w]) => (w === 'pic' ? 'them' : w));
  thr.replaceChildren(...c.t.map(([w, t], k) => bubble(w, t, `${who[k - 1] !== who[k] ? ' g' : ''}${who[k + 1] !== who[k] ? ' last' : ''}`)));
  field.replaceChildren(blank());
  send.classList.remove('ready', 'tap');
}

// zprávy, které při čtení vystoupí z displeje (kopie nad sklem na stejném místě), a čeho si u nich blynkr všimne
let lifted = [], liftOf = null;
function buildLift() {
  if (liftOf === chat) return;
  liftOf = chat;
  lifted.forEach((l) => l.el.remove());
  lifted = [$('whoI'), ...thr.querySelectorAll('.m')].map((m, k, all) => {
    const el = m.cloneNode(true), me = m.classList.contains('me');
    el.removeAttribute('id');
    el.style.left = px(m.offsetLeft); el.style.top = px(m.offsetTop + (k ? thr.offsetTop : 0)); el.style.width = px(m.offsetWidth + 0.5);
    if (chat.notes[k]) {
      const n = Object.assign(document.createElement('em'), { className: 'note' });
      n.append(document.createElement('i'), Object.assign(document.createElement('span'), { textContent: chat.notes[k] }));
      el.append(n);
    }
    lift.insertBefore(el, ntf);
    return { el, note: el.querySelector('.note'), z: k ? 58 + (all.length - 1 - k) * 11 : 44, dx: me ? 18 : k ? -12 : 0, k, on: 0, p: 0 };
  });
}

// ---------- rozvržení ----------
const L = { vw: 1, vh: 1, sh: 1, m: false };
const P = []; // polohy telefonu na zastávkách 0–4
const F = {}; // telefonní a fotografické kompozice
const pose = (x, y, k, rx, ry, rz) => ({ x, y: y + L.cy, z: 0, k, rx: rx * rad, ry: ry * rad, rz: rz * rad, f: L.f });
function aim(p, pt, tx, ty) { // posune telefon tak, aby jeho bod padl na dané místo obrazovky (null = tenhle směr nech)
  const [x, y, w] = project({ ...p, x: 0, y: 0 }, pt, L.vw, L.vh);
  if (tx !== null) p.x = (tx - x) / w;
  if (ty !== null) p.y = (ty - y) / w;
  return p;
}
// fotka přes celou plochu: zvětšení a bod fotky (ax, ay), který má ležet na místě obrazovky (sx, sy);
// `fl` je pruh dole, kde fotka smí skončit (přejde tam do tmy pod texty)
function full(w, zoom, ax, ay, sx, sy, fl = 0) {
  const S = Math.max(L.vw / w.W, L.vh / w.H) * Math.max(zoom, 1.006);
  w.w = w.W * S; w.h = w.H * S;
  w.full = { x: clamp(sx * L.vw - ax * w.w, L.vw - w.w + 0.5, -0.5), y: clamp(sy * L.sh - ay * w.h, L.vh * (1 - fl) - w.h + 0.5, -0.5), s: 1 };
  w.floor = fl ? 1 : 0;
  w.cam.style.width = px(w.w); w.cam.style.height = px(w.h);
}
function cardPhoto(w, c, fx, fy) { // jak fotka sedí na kartě
  const s = Math.max(c.w / w.w, c.h / w.h);
  return { x: c.x - c.w / 2 + (c.w - w.w * s) * fx, y: c.y - c.h / 2 + (c.h - w.h * s) * fy, s };
}
const sizeDrop = (d) => { d.style.setProperty('--nh', px(d.querySelector('.new').offsetHeight + 8)); d.style.setProperty('--ih', px(d.querySelector('.inc').offsetHeight)); };
const probe = document.createElement('i');
probe.className = 'sc'; probe.setAttribute('aria-hidden', 'true');
set.append(probe);

function layout() {
  L.vw = set.clientWidth; L.vh = set.clientHeight; L.sh = probe.getBoundingClientRect().height || L.vh;
  L.m = L.vw <= 900;
  L.cy = (L.sh - L.vh) / 2;
  const { vw, vh, sh, m } = L;
  F.holdW = hold.offsetWidth;
  F.words = words.map((w) => w.offsetWidth);
  document.querySelector('main').style.height = px(END * sh + vh);
  stops.forEach((p) => { p.el.style.top = px(p.at * sh); });
  if (phone) phone.resize(vw, vh, devicePixelRatio || 1);

  if (m) {
    const U = Math.min(vw / 390, sh / 700);
    L.f = 1500 * U;
    const capB = Math.max(...caps.map((c) => c.offsetTop + c.offsetHeight)) + 14;
    const heroB = document.querySelector('.hero-copy').getBoundingClientRect().height + 66;
    const TOP = { x: 0, y: -451, z: 0 };
    P[0] = aim(aim(pose(0, 0, 0.74 * U, -7, 27, 6), TOP, null, heroB + 0.045 * sh), ACTION, F.holdW + 16, null);
    P[1] = aim(aim(pose(0, 0, 1.14 * U, -8, 57, 7), { x: -120, y: -451, z: 0 }, null, capB + 8), ACTION, vw * 0.31, null);
    // celý chat i s poslední poznámkou se musí vejít pod nadpis
    for (let k = 0.7 * U; k > 0.3; k *= 0.97) {
      P[2] = aim(pose(0, 0, k, 15, -27, -4), { x: 0, y: -451, z: 0 }, null, capB + 22);
      if (project(P[2], { x: -150, y: 346, z: 66 }, vw, vh)[1] < sh - 14) break;
    }
    P[3] = aim(pose(0, 0, 0.8 * U, -4, 15, 2.5), { x: 0, y: -451, z: 0 }, vw * 0.5, capB + 12);
    const k4 = clamp(Math.min((sh - capB - 16) / 902, (vw * 0.87) / 434), 0.42, 1.3);
    P[4] = pose(0, 0, k4, 0, 0, 0);
    P[4].y = capB + (sh - capB) / 2 - vh / 2 - 4;
  } else {
    const U = Math.min(sh / 900, vw / 1320);
    L.f = 1900 * U;
    P[0] = pose(vw * 0.225, sh * 0.055, 0.97 * U, -7, 28, 6);
    P[1] = aim(pose(0, 0, 1.6 * U, -8, 57, 7), ACTION, vw * 0.47, sh * 0.44);
    P[2] = pose(vw * 0.035, sh * 0.035, 0.86 * U, 16, -30, -4);
    P[3] = pose(vw * 0.01, sh * 0.075, 0.98 * U, -4, 17, 2.5);
    P[4] = pose(0, sh * 0.045, 0.9 * U, 0, 0, 0);
  }
  const persp = L.f / (L.f - 25 * P[4].k);
  P[5] = { ...P[4], x: 0, y: 0, k: (Math.max(vw / SCREEN.w, vh / SCREEN.h) * 1.16) / persp };

  // fotky s hloubkou
  const setWord = (w, size, x, y) => { w.word.style.fontSize = px(size); w.wx = x; w.wy = y; };
  const tall = m && vw < sh;
  const clockH = (b) => (winP.full.y + winP.h * b - (m ? 70 : 66)) / 1.01; // datum se musí vejít pod ostrůvek
  if (tall) {
    full(winB, 1.06, 0.72, 0.521, 0.56, 0.62);
    // slovo na dva řádky vyplní místo mezi oznámením a střechou auta
    setWord(winB, Math.min(vw * 0.47, (winB.full.y + winB.h * 0.553 - 168) / 1.56), -winB.full.x + vw * 0.035, winB.h * 0.553);
    full(winP, 1.34, 0.655, 0.571, 0.6, 0.3, 0.12);
    setWord(winP, Math.min(vw * 0.345, clockH(0.571)), -winP.full.x, winP.h * 0.571);
    full(winE, 1.26, 0.45, 0.42, 0.5, 0.29);
    setWord(winE, vw * 0.3, -winE.full.x + vw * 0.5, winE.h * 0.532);
  } else {
    full(winB, 1.035, 0.5, 0.521, 0.5, 0.436);
    setWord(winB, vw * 0.298, -winB.full.x + vw * 0.058, winB.h * 0.574);
    full(winP, 1.035, 0.5, 0.571, 0.5, 0.487);
    setWord(winP, Math.min(vw * 0.25, clockH(0.5715)), -winP.full.x, winP.h * 0.5715);
    full(winE, 1.035, 0.5, 0.42, 0.5, 0.25);
    setWord(winE, Math.min(vw * 0.299, sh * 0.52), -winE.full.x + vw * 0.5, winE.h * 0.5426);
  }
  $('lockC').style.width = px(vw);

  // vějíř
  const ch = m ? Math.min(vw * 1.03, sh * 0.525) : Math.min(sh * 0.48, vw * 0.34), cw = ch * 0.75;
  const head = document.querySelector('.fan-head'), top = Math.max(m ? sh * 0.582 - ch / 2 : sh * 0.335, head.offsetTop + head.offsetHeight + (m ? 30 : 24));
  const cy = top + ch / 2, sp = cw * (m ? 0.68 : 0.93);
  F.cards = [-2, -1, 0, 1, 2].map((d) => ({ x: vw / 2 + d * sp, y: cy + Math.abs(d) ** 1.7 * ch * 0.045, w: cw, h: ch, r: d * (m ? 6 : 5.5) }));
  ['c0', 'c1', 'c3'].forEach((id) => { $(id).style.width = px(cw); $(id).style.height = px(ch); $(id).style.setProperty('--cw', px(cw)); });
  [winB, winP].forEach((w) => { w.sh.style.width = px(cw); w.sh.style.height = px(ch); });
  winB.card = cardPhoto(winB, F.cards[2], 0.5, 0.5);
  winP.card = cardPhoto(winP, F.cards[4], 0.62, 0.62);
  winB.dx = tall ? winB.w * 0.075 - winB.wx : 0; // na malé kartě se slovo posune, ať ho nezakryje sousední karta

  // bublina, ze které vyroste modrá scéna
  let el = $('aiB'), x = 0, y = 0;
  const bw = el.offsetWidth, bh = el.offsetHeight, br = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 20;
  for (; el && el !== set; el = el.offsetParent) { x += el.offsetLeft; y += el.offsetTop; }
  F.bub = { x, y, w: bw, h: bh, r: br };

  document.querySelectorAll('.drop').forEach(sizeDrop);
  F.bubY = bubs.map((b) => { let y = b.offsetHeight / 2; for (let n = b; n && n !== set; n = n.offsetParent) y += n.offsetTop; return y; });
  lift.style.setProperty('--nf', px(clamp(14.5 / P[2].k, 15.5, 22)));
  F.wheel = parseFloat(getComputedStyle($('wheel')).fontSize);
}

// ---------- oči (víčka) ----------
const lids = $('lids'), lidsP = $('lidsP');
let lidNow = -1;
function setLids(open) { // 1 = otevřené, 0 = zavřené
  open = clamp(open);
  if (open === lidNow) return;
  lidNow = open;
  show(lids, open < 1);
  body.classList.toggle('shut', open < 0.5);
  const h = open * 214;
  lidsP.setAttribute('d', `M-5 -5H105V105H-5Z M-20 50Q50 ${(50 - h).toFixed(2)} 120 50Q50 ${(50 + h).toFixed(2)} -20 50Z`);
}

// ---------- vykreslení času ----------
let s = 0, S = 0, v = 0, DT = 0.016, booted = false;
const spr = { press: 0, vp: 0, to: 0, kick: 0, vk: 0 }; // zmáčknuté tlačítko a odskok telefonu
const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
let spin = 0; // úvodní otočka

const mix = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: 0, k: a.k * (b.k / a.k) ** t, rx: lerp(a.rx, b.rx, t), ry: lerp(a.ry, b.ry, t), rz: lerp(a.rz, b.rz, t), f: L.f });
const inset = (el, l, t, r, b, rd) => { el.style.clipPath = `inset(${px(t)} ${px(r)} ${px(b)} ${px(l)} round ${px(Math.max(0, rd))})`; };

function drawPhone(now) {
  const on = s < 4.97;
  show($('pScreen'), on); show(canvas, on);
  if (!on) { show($('pLift'), false); return null; }
  const i = Math.min(3, Math.floor(s)), t = s - i;
  let p;
  const dive = seg(s, 4, 5);
  if (dive > 0) { p = mix(P[4], P[5], ease(dive)); p.y = lerp(P[4].y, 0, ease(seg(dive, 0, 0.8))); }
  else p = mix(P[i], P[i + 1], ease(t));
  // drobný pohyb v klidu a natočení za kurzorem, u hotové odpovědi se srovná
  const A = calm ? 0 : 1 - ease(seg(s, 3, 3.9));
  p.ry += (Math.sin(now * 0.00068) * 1.9 + ptr.x * 5) * rad * A + (spin + spr.kick) * rad;
  p.rx += (Math.cos(now * 0.00052) * 1.1 - ptr.y * 3.4) * rad * A;
  p.y += Math.sin(now * 0.0009) * 3 * A;
  p.press = spr.press * 2.7;
  p.shadow = 1 - seg(dive, 0, 0.4);
  p.night = seg(dive, 0.1, 0.6);
  p.sheen = 1 - seg(dive, 0, 0.3);
  const M = screenMatrix(p, L.vw, L.vh);
  const front = Math.cos(p.ry) * Math.cos(p.rx) > 0.04;
  screen.style.transform = M;
  screen.style.visibility = front && dive < 0.62 ? '' : 'hidden';
  if (phone) phone.render(p); else { frame.style.transform = `${M} translate(-21px, -20px) scale(1.104, 1.046)`; frame.style.opacity = 1 - seg(dive, 0.02, 0.14); }

  // zprávy vystoupí z displeje, když je blynkr čte
  const e = calm ? 0 : ease(seg(s, 1.3, 1.98)) * (1 - ease(seg(s, 2.08, 2.8)));
  const out = e > 0.001;
  thr.classList.toggle('gone', out); app.classList.toggle('away', out); lift.classList.toggle('flat', e < 0.7);
  show($('pLift'), out || ntf.classList.contains('show') || now < ntfT);
  if (!$('pLift').classList.contains('off')) {
    lift.style.transform = M;
    lifted.forEach((l) => {
      l.el.style.visibility = out ? '' : 'hidden';
      if (!out) return;
      l.p += (l.on - l.p) * (1 - Math.exp(-DT * 13));
      const q = ease(clamp(e * 1.55 - (lifted.length - 1 - l.k) * 0.06));
      const f = Math.sin(now * 0.0011 + l.k * 0.55) * 3.5 * q;
      l.el.style.transform = `translate3d(${px(l.dx * q)}, ${px(f)}, ${px((l.z + l.p * 20) * q)})`;
      l.el.style.setProperty('--sh', q.toFixed(3));
    });
  }
  return { p, dive };
}

function drawWin(w, a, b, t, ca, cb) { // okno mezi dvěma výřezy a, b; fotka uvnitř mezi ca, cb
  const x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t), W = lerp(a.w, b.w, t), H = lerp(a.h, b.h, t), r = lerp(a.r || 0, b.r || 0, t);
  inset(w.el, x - W / 2, y - H / 2, L.vw - x - W / 2, L.vh - y - H / 2, lerp(a.rd, b.rd, t));
  w.el.style.transformOrigin = `${px(x)} ${px(y)}`;
  w.el.style.transform = r ? `rotate(${r.toFixed(3)}deg)` : '';
  w.cam.style.transform = `translate(${px(lerp(ca.x, cb.x, t))}, ${px(lerp(ca.y, cb.y, t))}) scale(${lerp(ca.s, cb.s, t).toFixed(5)})`;
}
// kurzor hne kamerou: fotka jede s ním, slovo za auty proti němu
const sway = (c, k) => ({ x: c.x + ptr.x * k * L.vw * 0.0075, y: c.y + ptr.y * k * L.sh * 0.006, s: c.s });
const setW = (w, dx = 0, dy = 0) => { w.word.style.transform = `translate(${px(w.wx + dx)}, ${px(w.wy + dy)}) translate(${w === winE ? '-50%' : '0'}, -100%)`; };

function draw(now) {
  const { vw, vh, sh } = L;
  const ph = drawPhone(now);
  const FULL = { x: vw / 2, y: vh / 2, w: vw, h: vh, rd: 0 };
  const CARD = (c) => ({ ...c, rd: 34 });

  // menu ustoupí rostoucímu telefonu a změní se na ostrůvek, jakmile fotka zaplní okno
  linksBox.style.opacity = 1 - seg(s, 4.01, 4.08);
  linksBox.classList.toggle('off', s > 4.08);
  body.classList.toggle('in', s > 4.64);

  // úvodní text a tlačítko „Podrž“ u skutečného tlačítka na telefonu
  const hero = 1 - seg(s, 0.04, 0.34);
  show($('sHero'), hero > 0);
  $('sHero').style.opacity = hero;
  if (hero > 0 && ph) {
    const [x, y] = project(ph.p, { x: ACTION.x - 5, y: ACTION.y, z: 0 }, vw, vh);
    hold.style.transform = `translate(${px(x - F.holdW)}, ${px(y)})`;
    hold.style.opacity = clamp(1 - Math.abs(spin) / 12);
  }

  // obří slova běží za telefonem
  show($('giant'), s < 5);
  if (s < 5) {
    const zoom = 1 + ease(seg(s, 4, 4.8)) * 1.6;
    words.forEach((w, k) => {
      const o = Math.min(s, 4) - (k + 1);
      w.style.visibility = Math.abs(o) < 1.02 ? '' : 'hidden';
      w.style.transform = `translateX(calc(-50% + ${px(-o * (vw * 0.53 + F.words[k] / 2))})) scale(${k === 3 ? zoom : 1})`;
    });
  }
  show($('sSteps'), s > 0.4 && s < 4.3);

  // průlet displejem na benzínku
  const inB = s > 3.98 && s < 6.98;
  show(winB.el, inB);
  if (inB) {
    if (s < 5 && ph) {
      const [cx, cy, w] = project(ph.p, { x: 0, y: 0, z: 25 }, vw, vh);
      const hw = 201 * ph.p.k * w + 1, hh = 437 * ph.p.k * w + 1, e = ease(ph.dive), z = lerp(1.42, 1, outC(ph.dive));
      inset(winB.el, cx - hw, cy - hh, vw - cx - hw, vh - cy - hh, 62 * ph.p.k * w);
      winB.el.style.transform = '';
      const c = sway(winB.full, e);
      winB.cam.style.transform = `translate(${px(vw / 2 + (c.x - vw / 2) * z)}, ${px(sh * 0.45 + (c.y - sh * 0.45) * z)}) scale(${z.toFixed(5)})`;
      setW(winB, (1 - e) * vw * 0.36 - ptr.x * e * vw * 0.013, -ptr.y * e * sh * 0.009);
      // chat odletí jako při gestu „domů“
      const a = seg(ph.dive, 0.02, 0.42);
      app.style.transform = `translateY(${px(-ease(seg(a, 0.12, 1)) * 1010)}) scale(${lerp(1, 0.84, ease(seg(a, 0, 0.4))).toFixed(4)})`;
      app.style.borderRadius = a > 0 ? '54px' : '';
      st.style.opacity = homebar.style.opacity = island.style.opacity = 1 - seg(ph.dive, 0.2, 0.42);
    } else {
      const e = ease(seg(s, 5.04, 5.86));
      drawWin(winB, FULL, CARD(F.cards[2]), e, sway(winB.full, 1), winB.card);
      setW(winB, winB.dx * e - ptr.x * (1 - e) * vw * 0.013, -ptr.y * (1 - e) * sh * 0.009);
    }
  }
  if (s <= 4 && app.style.transform) { app.style.transform = app.style.borderRadius = ''; st.style.opacity = homebar.style.opacity = island.style.opacity = ''; }

  // vějíř
  const inF = s > 5.02 && s < 7;
  show($('sFan'), inF);
  [$('c0'), $('c1'), $('c3'), winB.sh].forEach((c) => show(c, inF && s > 5.3));
  if (inF) {
    const away = ease(seg(s, 6.05, 7)) * -0.09 * vw;
    $('fanW').style.transform = `translateX(${px(vw * 0.03 - (s - 5.4) * vw * 0.62)})`;
    const put = (el, d, g, from) => {
      const c = F.cards[d + 2];
      el.style.transform = `translate(${px(lerp(from.x, c.x, g) - c.w / 2 + away)}, ${px(lerp(from.y, c.y, g) - c.h / 2)}) rotate(${lerp(from.r, c.r, g).toFixed(3)}deg) scale(${lerp(from.s, 1, g).toFixed(4)})`;
    };
    const mid = F.cards[2], under = { x: mid.x, y: mid.y, r: 0, s: 0.94 };
    put($('c1'), -1, outC(seg(s, 5.5, 5.94)), under);
    put($('c0'), -2, outC(seg(s, 5.56, 6)), under);
    put($('c3'), 1, outC(seg(s, 5.42, 5.9)), { x: vw + mid.w, y: mid.y + sh * 0.1, r: 26, s: 1 });
    winB.sh.style.transform = `translate(${px(mid.x - mid.w / 2 + away)}, ${px(mid.y - mid.h / 2)})`;
    winB.sh.style.opacity = seg(s, 5.74, 5.9);
    if (s > 5.9) winB.el.style.transform = `translateX(${px(away)})`;
  }

  // karta z práce se roztáhne na zamčenou obrazovku a ta pak odjede nahoru jako při odemknutí
  const inP = s > 5.46 && s < 8;
  show(winP.el, inP); show(winP.sh, inP && s < 6.5);
  if (inP) {
    const c = F.cards[4], g = outC(seg(s, 5.5, 6)), e = ease(seg(s, 6.04, 6.94)), up = seg(s, 7.03, 8);
    const from = { ...c, x: lerp(vw + c.w * 1.2, c.x, g), y: lerp(c.y + sh * 0.12, c.y, g), r: lerp(34, c.r, g), rd: 34 };
    const dx = from.x - c.x, dy = from.y - c.y, card = { ...winP.card, x: winP.card.x + dx, y: winP.card.y + dy };
    drawWin(winP, from, { ...FULL, r: 0 }, e, card, sway(winP.full, 1));
    winP.cam.style.setProperty('--floor', (winP.floor * e).toFixed(3));
    if (up > 0) { winP.el.style.transform = `translateY(${px(-up * vh)})`; inset(winP.el, 0, 0, 0, 0, Math.min(1, up * 14) * (L.m ? 44 : 34)); }
    setW(winP, -ptr.x * e * vw * 0.011, -up * sh * 0.05 - ptr.y * e * sh * 0.008);
    winP.sh.style.opacity = g * (1 - seg(s, 6.05, 6.3));
    winP.sh.style.transform = `translate(${px(from.x - c.w / 2)}, ${px(from.y - c.h / 2)}) rotate(${from.r.toFixed(3)}deg)`;
    $('sWork').style.transform = up > 0 ? `translateY(${px(-up * vh)})` : '';
  }
  const benz = seg(s, 4.74, 4.96) * (1 - seg(s, 5.04, 5.2));
  show($('sBenz'), benz > 0); $('sBenz').style.opacity = benz;
  const work = seg(s, 6.74, 6.96);
  show($('sWork'), work > 0 && s < 8); $('sWork').style.opacity = work;

  // chat přes celou stránku
  const inT = s > 7.02 && s < 9;
  show($('sTalk'), inT);
  if (inT) {
    const edge = (1 - seg(s, 7.03, 8)) * vh;
    bubs.forEach((b, k) => { if (edge < F.bubY[k] + 6) b.classList.add('up'); else if (edge > F.bubY[k] + 70) b.classList.remove('up'); });
    const u = ease(seg(s, 7.1, 8)); talkIn.style.transform = u < 1 ? `translateY(${px((1 - u) * sh * 0.1)}) scale(${lerp(0.9, 1, u).toFixed(4)})` : '';
  }

  // modrá bublina vyroste přes celou obrazovku a uvnitř je kolečko se jmény
  const wh = $('sWhom'), inW = s > 8.03 && s < 11.1;
  show(wh, inW);
  if (inW) {
    const e = ease(seg(s, 8.04, 8.94)), b = F.bub;
    if (e < 1) {
      wh.style.height = px(vh);
      inset(wh, lerp(b.x, 0, e), lerp(b.y, 0, e), lerp(vw - b.x - b.w, 0, e), lerp(vh - b.y - b.h, 0, e), lerp(b.r, 0, seg(e, 0.7, 1)));
      wh.style.opacity = seg(s, 8.03, 8.09);
    } else { wh.style.clipPath = ''; wh.style.opacity = ''; wh.style.height = ''; }
    drawWheel(s < NAMES - 0.02 ? -3.4 * (1 - outC(seg(s, 8.3, NAMES))) : (s - NAMES) / STEP, s > NAMES - 0.06);
  }

  // mrknutí před závěrem
  const inE = s >= 11.1;
  show($('sEnd'), inE);
  if (inE) {
    const z = lerp(1.1, 1, outC(seg(s, 11.1, END))), c = sway(winE.full, 1);
    winE.cam.style.transform = `translate(${px(vw / 2 + (c.x - vw / 2) * z)}, ${px(sh * 0.4 + (c.y - sh * 0.4) * z)}) scale(${z.toFixed(5)})`;
    setW(winE, (END - s) * vw * 0.16 - ptr.x * vw * 0.013, -ptr.y * sh * 0.009);
  }
  if (!lidBusy) setLids(s < 10.66 ? 1 : s < 11.1 ? 1 - ease(seg(s, 10.66, 11.06)) : ease(seg(s, 11.14, 11.56)));
}

// ---------- kolečko se jmény ----------
const wheel = $('wheel'), people = [...wheel.querySelectorAll('button')], duoR = $('duoR'), duo = duoR.parentElement;
let picked = 0;
function drawWheel(sel, live) { // jména jsou na válci dokola, pořád je vidět pět
  const n = people.length, R = F.wheel * 2.5;
  if (live) sel = clamp(sel, -0.45, n - 0.55);
  people.forEach((el, k) => {
    const a = (((k - sel + n / 2) % n + n) % n - n / 2) * 27, b = Math.abs(a);
    el.style.transform = `perspective(${px(F.wheel * 11)}) translateZ(${px(-R)}) rotateX(${(-a).toFixed(3)}deg) translateZ(${px(R)})`;
    el.style.opacity = (b < 13.5 ? lerp(1, 0.36, seg(b, 5, 13.5)) : 0.36 * Math.max(0, Math.cos((b / 67.5) * Math.PI / 2)) ** 0.8).toFixed(3);
  });
  const near = clamp(Math.round(sel), 0, n - 1);
  if (live && near !== picked) pick(near);
}
function pick(n) {
  picked = n;
  people.forEach((el, k) => el.setAttribute('aria-pressed', String(k === n)));
  const text = people[n].dataset.r;
  duoR.getAnimations().forEach((x) => x.cancel());
  duoR.textContent = text;
  if (!calm) duoR.animate([{ transform: 'scale(0.55)', opacity: 0.2 }, { opacity: 1, offset: 0.14 }, { transform: 'none', opacity: 1 }], { duration: 614, easing: POP });
}
people.forEach((el, k) => el.addEventListener('click', () => go(NAMES + k * STEP)));

// ---------- telefon: co se na něm děje ----------
let tok = 0, ntfT = 0; // každá nová akce zneplatní tu rozjetou
const alive = () => { const my = ++tok; return () => my === tok; };
function clean() {
  spr.to = 0;
  island.classList.remove('busy', 'done');
  thr.classList.remove('read'); lift.classList.remove('read');
  lifted.forEach((l) => { l.on = 0; l.el.classList.remove('now'); l.note?.classList.remove('show'); });
  hideNtf(); paste.classList.remove('show', 'tap'); flash.classList.remove('go');
  screen.querySelector('.shot')?.remove();
}
function hideNtf() { if (ntf.classList.contains('show')) { ntf.classList.remove('show'); ntfT = performance.now() + 340; } }
function snap() { // záblesk a snímek, který se zmenší do rohu
  flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go');
  if (calm) return;
  const t = app.cloneNode(true);
  t.removeAttribute('id'); t.removeAttribute('style'); t.className = 'shot';
  t.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  t.querySelector('.paste')?.remove();
  screen.insertBefore(t, st);
  setTimeout(() => t.remove(), 2000);
}
async function beatPress(ok) {
  spr.to = 1; wake();
  await sleep(230); if (!ok()) return false;
  snap();
  island.classList.add('busy');
  await sleep(360); if (!ok()) return false;
  spr.to = 0; wake();
  return true;
}
// pozornost jde po zprávách odshora
async function beatRead(ok, box, items) {
  box.classList.add('read');
  for (const m of items) {
    m.classList.add('now');
    await sleep(210);
    if (!ok()) return false;
    m.classList.remove('now');
  }
  box.classList.remove('read');
  return true;
}
async function beatReply(ok) {
  island.classList.add('done');
  await sleep(520); if (!ok()) return false;
  $('ntfB').textContent = chat.r;
  island.classList.remove('busy', 'done');
  ntf.classList.add('show'); wake();
  return true;
}
async function beatPaste(ok) {
  hideNtf();
  await sleep(380); if (!ok()) return false;
  paste.classList.add('show');
  await sleep(640); if (!ok()) return false;
  paste.classList.add('tap');
  await sleep(120); if (!ok()) return false;
  paste.classList.remove('show', 'tap');
  field.textContent = chat.r; send.classList.add('ready');
  await sleep(900); if (!ok()) return false;
  send.classList.add('tap');
  await sleep(110); if (!ok()) return false;
  sendMessage(chat.r);
  return true;
}
// odeslání jako v iMessage: bublina vyjede z pole a ostatní se posunou nahoru
function sendMessage(text) {
  const box = (el) => [el.offsetLeft, el.offsetTop, el.offsetWidth];
  const y0 = [...thr.children].map((el) => [el, el.offsetTop]);
  field.replaceChildren(blank()); send.classList.remove('ready', 'tap');
  const mine = bubble('me', text, ' g last'), dl = Object.assign(document.createElement('p'), { className: 'dlv', textContent: 'Doručeno' });
  thr.append(mine, dl);
  if (calm) return;
  y0.forEach(([el, y]) => { const d = y - el.offsetTop; if (Math.abs(d) > 0.5) el.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 572, easing: SPRING }); });
  const [x, , w] = box(mine);
  mine.animate([{ transform: `translate(${66 - x}px, ${thr.offsetTop + thr.clientHeight - mine.offsetTop - thr.offsetTop + 6}px) scale(${Math.min(1, 270 / w).toFixed(3)}, 0.96)`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], { duration: 572, easing: SPRING });
  dl.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], { duration: 900 });
}

let turn = 0;
async function heroLoop(first = 1100) { // v úvodu běží ukázka dokola
  const ok = alive();
  clean(); load(chats[turn]);
  await sleep(first); if (!ok()) return;
  if (!(await beatPress(ok))) return;
  await sleep(320); if (!ok()) return;
  if (!(await beatRead(ok, thr, thr.querySelectorAll('.m')))) return;
  if (!(await beatReply(ok))) return;
  await sleep(2300); if (!ok()) return;
  if (!(await beatPaste(ok))) return;
  await sleep(2400); if (!ok()) return;
  turn = (turn + 1) % chats.length;
  heroLoop(700);
}
const acts = {
  0: () => heroLoop(),
  1: async (ok) => { await sleep(180); if (ok()) await beatPress(ok); },
  2: async (ok) => { // jednou projde celý chat a u tří věcí si udělá poznámku
    island.classList.add('busy');
    await sleep(360); if (!ok()) return;
    lift.classList.add('read');
    for (const l of lifted) {
      l.on = 1; l.el.classList.add('now');
      await sleep(l.k ? 230 : 320); if (!ok()) return;
      if (l.note) { l.note.classList.add('show'); await sleep(560); if (!ok()) return; }
      l.on = 0; l.el.classList.remove('now');
    }
    lift.classList.remove('read');
  },
  3: async (ok) => { island.classList.add('busy'); await sleep(300); if (ok()) await beatReply(ok); },
  4: async (ok) => { await sleep(160); if (ok()) await beatPaste(ok); },
};
function play(n) {
  if (n === 0) { turn = 0; heroLoop(700); return; }
  const ok = alive();
  clean(); load(chat); buildLift(); // pokračuje chat, který zrovna běžel v úvodu
  acts[n]?.(ok);
}

// ---------- scény: co se stane po příjezdu ----------
let isTok = 0;
async function islandWork(ms) { // ostrůvek stránky: pracuje, hotovo
  const my = ++isTok;
  isl.classList.add('busy');
  await sleep(ms); if (my !== isTok) return false;
  isl.classList.add('done');
  await sleep(430); if (my !== isTok) return false;
  isl.classList.remove('busy', 'done');
  return true;
}
function idleIsland() { isTok++; isl.classList.remove('busy', 'done'); }
const talk = $('sTalk'), talkIn = talk.querySelector('.talk-in'), bubs = [...talk.querySelectorAll('.b')], hint = $('guessHint'), HINT = hint.textContent;
let guess = 0;
function solve(b) {
  if (talk.classList.contains('solved')) return;
  clearTimeout(guess);
  const right = b?.classList.contains('ai');
  if (b && !right) { b.classList.add('no'); setTimeout(() => b.classList.remove('no'), 450); }
  setTimeout(() => {
    talk.classList.add('solved');
    hint.textContent = !b ? 'Napsal ji blynkr. A zní úplně stejně jako ostatní.' : right ? 'Trefa. A přitom zní úplně stejně jako ostatní.' : 'Tuhle napsal člověk. blynkr napsal tu s maskotem.';
  }, b && !right ? 380 : 0);
}
bubs.forEach((b, k) => {
  if (bubs[k + 1] && bubs[k + 1].classList.contains('me') === b.classList.contains('me')) b.classList.add('notail');
  if (b.tagName === 'BUTTON') b.addEventListener('click', () => solve(b));
});

// odpověď je hotová: auta na fotce dvakrát bliknou světly
function blink(el) {
  if (calm) return;
  el.classList.remove('blink'); void el.offsetWidth; el.classList.add('blink');
}
document.addEventListener('animationend', (e) => { if (e.animationName === 'blink') e.target.closest('.blink')?.classList.remove('blink'); });
const drops = async (id, win, ok) => {
  const d = $(id);
  await sleep(120); if (!ok()) return false;
  d.classList.add('s1');
  await sleep(900); if (!ok()) return false;
  if (!(await islandWork(1000)) || !ok()) return false;
  d.classList.add('s2');
  await sleep(330); if (!ok()) return false;
  blink(win);
  return true;
};
// „kde jsi?“ se ve dvě ráno ptá každý
const ASKS = [
  ['Tomáš', 'kde jsi? čekáme na tebe', 'jsem na benzínce, za 20 minut jsem u\u00A0vás'],
  ['Máma', 'Kde jsi? Už jsou dvě ráno.', 'jen tankuju, mami. za chvíli jsem doma'],
  ['Kája', 'kde jsi? nemůžu spát', 'ještě tankuju. mám ti vzít něco sladkého?'],
];
function ask(n) {
  const [who, q, a] = ASKS[n], d = $('drop1'), [inc, ans] = d.children, text = inc.children[1];
  inc.firstElementChild.textContent = who[0];
  text.firstChild.textContent = who; text.lastChild.nodeValue = q;
  ans.children[1].lastChild.nodeValue = a;
  sizeDrop(d);
}
async function askAll(ok) {
  for (let n = 0; ; n = (n + 1) % ASKS.length) {
    ask(n);
    if (!(await drops('drop1', winB.el, ok)) || calm) return;
    await sleep(4600); if (!ok()) return;
    $('drop1').classList.remove('s1', 's2');
    await sleep(460); if (!ok()) return;
  }
}
const scenes = [
  { at: 0, t: 'light' }, { at: 1 }, { at: 2 }, { at: 3 }, { at: 4 },
  { at: 5, dark: 1, bg: '#000', name: '02:14 · benzínka', on: askAll, off: () => { $('drop1').classList.remove('s1', 's2'); idleIsland(); } },
  { at: 6, name: 'Kdekoliv', on: async (ok) => { for (const id of ['c0', 'c1', 'c3']) { await sleep(130); if (!ok()) return; $(id).classList.add('told'); } await sleep(520); if (ok()) blink(winB.el); await sleep(300); if (ok()) blink(winP.el); }, off: () => ['c0', 'c1', 'c3'].forEach((id) => $(id).classList.remove('told')) },
  { at: 7, dark: 1, bg: '#101215', name: '10:24 · práce', on: (ok) => drops('drop2', winP.el, ok), off: () => { $('drop2').classList.remove('s1', 's2'); idleIsland(); } },
  { at: 8, bg: '#fff', name: 'Zní jako ty', on: (ok) => { clearTimeout(guess); guess = setTimeout(() => { if (ok()) solve(null); }, 9000); },
    off: () => { clearTimeout(guess); talk.classList.remove('solved'); bubs.forEach((b) => b.classList.remove('no')); hint.textContent = HINT; } },
  { at: 9, to: 10.6, name: 'Komukoliv',
    on: async (ok) => { const [q, a] = duo.children; q.classList.add('up'); await sleep(520); if (ok()) a.classList.add('up'); }, off: () => [...duo.children].forEach((b) => b.classList.remove('up')) },
  { at: END, dark: 1, bg: '#000', name: '5 odpovědí zdarma', on: async (ok) => { await sleep(900); if (ok()) blink(winE.el); } },
];
let cur = -1, sceneTok = 0;
const links = [...linksBox.children], meta = document.querySelector('meta[name=theme-color]');
function measureIsland() { // šířka ostrůvku podle textu
  const w = islT.firstElementChild;
  w.style.display = 'inline-block';
  const tw = w.offsetWidth; w.style.display = '';
  isl.style.setProperty('--iw', px(44 + tw + 18 + isl.querySelector('.isl-go').offsetWidth + 12));
}
function enter(n) {
  const a = scenes[n], b = scenes[cur];
  if (b?.off) b.off();
  cur = n;
  const my = ++sceneTok, ok = () => my === sceneTok;
  body.classList.toggle('dark', !!a.dark);
  html.style.backgroundColor = a.bg || '';
  meta.content = a.bg || '#00C2F5';
  links.forEach((l) => l.classList.toggle('on', a.at >= 1 && a.at <= 4 && l.hash === '#jak'));
  if (a.name && islT.firstElementChild.textContent !== a.name) { islT.firstElementChild.textContent = a.name; measureIsland(); }
  caps.forEach((c, k) => c.classList.toggle('now', k === a.at - 1));
  steps.forEach((c, k) => c.classList.toggle('now', k === a.at - 1));
  if (a.at <= 4) play(a.at); else { tok++; clean(); }
  if (a.on) a.on(ok);
}

// ---------- čas a smyčka ----------
let raf = 0, last = 0, touch = false;
const read = () => clamp(scrollY / L.sh, 0, END);
function step(dt) {
  // kamera má hmotnost: kriticky tlumená pružina, prst ji táhne pevněji než kolečko
  const w = touch ? 19 : 9.5, d = s - S, e = Math.exp(-w * dt), c = v + w * d;
  s = S + (d + c * dt) * e; v = (v - w * c * dt) * e;
  if (calm || (Math.abs(s - S) < 0.0004 && Math.abs(v) < 0.002)) { s = S; v = 0; }
  // tlačítko a odskok telefonu
  const pr = spr.to ? 900 : 620, dr = spr.to ? 44 : 30;
  spr.vp += ((spr.to - spr.press) * pr - spr.vp * dr) * dt; spr.press += spr.vp * dt;
  spr.vk += (-spr.kick * 190 - spr.vk * 13 + (spr.to - spr.press) * 260) * dt; spr.kick += spr.vk * dt;
  if (spin) { spinV += (-spin * 34 - spinV * 9.4) * dt; spin += spinV * dt; if (Math.abs(spin) < 0.02 && Math.abs(spinV) < 0.1) spin = 0; }
  ptr.x += (ptr.tx - ptr.x) * Math.min(1, dt * 5); ptr.y += (ptr.ty - ptr.y) * Math.min(1, dt * 5);
  squish.style.transform = `scaleX(${clamp(spr.press, 0, 1.15).toFixed(3)})`;
}
let spinV = 0;
function loop(now) {
  raf = 0;
  const dt = Math.min(0.034, (now - last) / 1000 || 0.016);
  last = now; DT = dt;
  // pružiny počítat po malých krocích, ať jsou stabilní i při 30 snímcích
  const n = Math.ceil(dt / 0.009);
  for (let k = 0; k < n; k++) step(dt / n);
  draw(now);
  // která scéna je na řadě
  let best = 0;
  scenes.forEach((a, k) => { const d = s < a.at ? a.at - s : Math.max(0, s - (a.to || a.at)); const db = s < scenes[best].at ? scenes[best].at - s : Math.max(0, s - (scenes[best].to || scenes[best].at)); if (d < db) best = k; });
  const near = s < scenes[best].at ? scenes[best].at - s : Math.max(0, s - (scenes[best].to || scenes[best].at));
  if (best !== cur && (near < (scenes[best].at > 4 ? 0.2 : 0.46) || cur < 0)) enter(best);
  if (s !== S || v || spin || s < 4.96 || spr.to || Math.abs(spr.vp) > 0.01 || now < ntfT || Math.abs(ptr.tx - ptr.x) + Math.abs(ptr.ty - ptr.y) > 0.004) wake();
}
function wake() { if (!raf && !document.hidden) { if (performance.now() - last > 120) last = performance.now() - 16; raf = requestAnimationFrame(loop); } }
// než návštěvník sám pohne stránkou, vrací prohlížeč jen uloženou polohu: tam se skočí, film se nepřehrává
let settled = false;
const settle = () => { settled = true; };
addEventListener('load', () => setTimeout(settle, 700));
['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((ev) => addEventListener(ev, settle, { passive: true, once: true }));
addEventListener('scroll', () => { S = read(); if (!settled) { s = S; v = 0; } wake(); }, { passive: true });
document.addEventListener('visibilitychange', wake);
addEventListener('touchstart', () => { touch = true; }, { passive: true });
addEventListener('wheel', () => { touch = false; }, { passive: true });
addEventListener('keydown', () => { touch = false; });
if (matchMedia('(hover: hover)').matches) addEventListener('pointermove', (e) => { ptr.tx = (e.clientX / innerWidth) * 2 - 1; ptr.ty = (e.clientY / innerHeight) * 2 - 1; if (!calm && scenes[cur]?.dark) wake(); }, { passive: true });
let rz = 0;
// Safari se při změně rozměrů drží zastávky, na které zrovna stojí. Proto se přitahování na chvíli vypne a pak znovu vybere tu nejbližší.
let snapT = 0;
function place(at) {
  html.classList.add('jump');
  scrollTo({ top: at * L.sh, behavior: 'instant' });
  S = s = read(); v = 0;
  cancelAnimationFrame(snapT);
  snapT = requestAnimationFrame(() => { snapT = requestAnimationFrame(() => { html.classList.remove('jump'); }); });
}
function relayout() {
  const at = S;
  html.classList.add('jump');
  layout();
  place(at);
  measureIsland();
  wake();
}
addEventListener('resize', () => {
  // na mobilu se při schování lišty mění jen výška okna, plátno zůstává
  if (set.clientWidth === L.vw && Math.abs(set.clientHeight - L.vh) < 2) return;
  clearTimeout(rz); rz = setTimeout(relayout, 60);
});

// ---------- skoky: blízko se dojede, daleko se mrkne ----------
let lidBusy = false;
function lidTo(to, ms) {
  return new Promise((done) => {
    const from = Math.max(0, lidNow), t0 = performance.now();
    const f = (now) => { const t = clamp((now - t0) / ms); setLids(lerp(from, to, ease(t))); if (t < 1) requestAnimationFrame(f); else done(); };
    requestAnimationFrame(f);
  });
}
async function go(at) {
  settle();
  const top = at * L.sh;
  if (calm) { scrollTo({ top, behavior: 'instant' }); return; }
  if (Math.abs(at - S) < 1.3) { touch = false; scrollTo({ top, behavior: 'smooth' }); return; }
  if (lidBusy) return;
  lidBusy = true;
  await lidTo(0, 240);
  place(at); wake();
  await sleep(90);
  await lidTo(1, 380);
  lidBusy = false; wake();
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const t = stops.find((p) => p.el.id === a.hash.slice(1));
  if (!t) return;
  e.preventDefault();
  go(t.at);
  history.replaceState(null, '', a.hash === '#top' ? location.pathname : a.hash);
});

// ---------- „Podrž“: opravdu zmáčkne tlačítko na telefonu ----------
const HOLD = 620;
let h0 = 0, hr = 0, held = false;
function holdFrame(now) {
  const k = clamp((now - h0) / HOLD);
  hold.style.setProperty('--k', k.toFixed(3));
  if (k < 1) hr = requestAnimationFrame(holdFrame);
  else { held = true; endHold(); runDemo(); }
}
function startHold(e) {
  if (e.button) return;
  e.preventDefault();
  held = false;
  alive(); clean(); load(chats[turn]);
  hold.classList.add('down');
  spr.to = 1; wake();
  h0 = performance.now(); hr = requestAnimationFrame(holdFrame);
}
function endHold() {
  if (!hold.classList.contains('down')) return;
  cancelAnimationFrame(hr);
  hold.classList.remove('down'); hold.style.setProperty('--k', '0');
  spr.to = 0; wake();
  if (!held) heroLoop(2600);
}
async function runDemo() { // stejné jako smyčka, jen tlačítko už je zmáčknuté
  const ok = alive();
  snap(); island.classList.add('busy');
  await sleep(500); if (!ok()) return;
  if (!(await beatRead(ok, thr, thr.querySelectorAll('.m')))) return;
  if (!(await beatReply(ok))) return;
  await sleep(2300); if (!ok()) return;
  if (!(await beatPaste(ok))) return;
  await sleep(2400); if (!ok()) return;
  turn = (turn + 1) % chats.length;
  heroLoop(700);
}
hold.addEventListener('pointerdown', startHold);
['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => hold.addEventListener(ev, endHold));
hold.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) { clean(); load(chats[turn]); spr.to = 1; wake(); setTimeout(() => { spr.to = 0; }, 260); runDemo(); } } });
hold.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- start ----------
function start() {
  if (booted) return;
  booted = true;
  // na zamčené obrazovce je dnešní datum (o víkendu pondělí, scéna je z práce)
  const day = new Date();
  day.setDate(day.getDate() + ([1, 0, 0, 0, 0, 0, 2][day.getDay()]));
  try { $('today').textContent = new Intl.DateTimeFormat('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long' }).format(day); } catch { /* zůstane text z HTML */ }
  load(chat); layout(); buildLift(); setLids(1); measureIsland();
  const hash = stops.find((p) => p.el.id && `#${p.el.id}` === location.hash);
  place(hash ? hash.at : read());
  pick(0);
  draw(performance.now());
  // úvodní mrknutí jednou za návštěvu; telefon se při něm přitočí
  let seen = true;
  try { seen = !!sessionStorage.getItem('blynkr_intro'); sessionStorage.setItem('blynkr_intro', '1'); } catch { /* soukromé okno */ }
  if (!calm && s < 0.2) { spin = seen ? -34 : -170; }
  if (!seen && !calm && s < 0.2) {
    lidBusy = true; setLids(0); lids.classList.add('show');
    const hold0 = spin; spin = 0;
    setTimeout(async () => { lids.classList.remove('show'); spin = hold0; await lidTo(1, 620); lidBusy = false; wake(); }, 620);
  }
  wake();
}
start();
// písmo a obrázky dorazí později: přeměřit, co závisí na textu
document.fonts?.ready.then(() => { layout(); liftOf = null; buildLift(); if (cur >= 0 && cur <= 4) play(scenes[cur].at); measureIsland(); wake(); });
