// blynkr, úvodní stránka – vršek je jeden záběr. Plátno stojí, scroll jen posouvá čas `s`:
// 0 úvod · 1 podrž · 2 čte · 3 píše · 4 hotovo · 5 benzínka · 6 kdekoliv · 7 práce · 8 zní jako ty · 9–10,6 komukoliv · 11,6 závěr
// Mezi zastávkami vede pohyb scroll (kamera, okna), na zastávce se přehraje, co by udělal skutečný iPhone.
// Na úvodní stránce pod záběrem pokračuje běžný obsah (#more, obsluhuje ho uvod.js); přijede přes stojící plátno jako list v iOS a závěr leží pod ním.
// Pozadí, písmena, válec a telefon kreslí studio (tech5-studio.js) do jednoho plátna; tady se jen říká, kde co stojí a jak se svítí.
import { BODY, createStudio, screenMatrix, project, rotation, SCREEN, ACTION } from './tech5-studio.js';
import { sfx } from './tech5-audio.js';
import { measure } from './tech5-displej.js';

const $ = (id) => document.getElementById(id);
const html = document.documentElement, body = document.body;
const calm = false; // ukázky na webu (tlačítko, bubliny, padající háčky) musí běžet i při zapnutém „Omezit pohyb“ v iOS
const css = getComputedStyle(html);
/** Safari umí skript spustit dřív, než dorazí styly. Bez nich by se špatně změřilo rozložení, proto start čeká. Styl, který se nenačetl, stránku nezdrží. */
const styled = new Promise((ok) => {
  const sheets = [...document.querySelectorAll('link[rel="stylesheet"]')], check = () => { if (sheets.every((l) => l.sheet)) ok(); };
  sheets.forEach((l) => l.addEventListener('load', check));
  if (document.readyState === 'complete') ok(); else { addEventListener('load', ok, { once: true }); check(); }
});
const curves = {}, curve = (name) => (curves[name] ||= css.getPropertyValue(name).trim()) || 'ease-out'; // průběh pružiny ze stylů, čte se až při použití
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
const hold = $('hold'), isl = $('isl'), islT = $('islT'), linksBox = document.querySelector('.links'), sndBtn = $('snd');
if (sndBtn) { // zvuk je předem vypnutý, zapíná se v patičce
  const say = () => { sndBtn.textContent = sfx.muted() ? 'Zapnout zvuk' : 'Vypnout zvuk'; };
  say();
  sndBtn.addEventListener('click', () => { sfx.toggle(); say(); });
}
const words = [...$('giant').children], caps = [...document.querySelectorAll('.cap')], paper = $('paper');
const wheel = $('wheel'), people = [...wheel.children], duo = $('duo'), duoR = $('duoR'), dotGrow = $('dotGrow');
const st = screen.querySelector('.st'), homebar = screen.querySelector('.homebar');
const stops = [...document.querySelectorAll('.stop')].map((el) => ({ el, at: +el.dataset.at }));
const END = stops.at(-1).at, NAMES = 9, STEP = 0.4;
const more = $('more'); // jen na úvodní stránce

// stíny dvou karet, které jsou zároveň okny (výřez by jejich vlastní stín uřízl)
const shadowOf = (win) => { const i = document.createElement('i'); i.className = 'cs off'; win.before(i); return i; };
const winB = { el: $('wBenz'), cam: $('wBenz').firstElementChild, word: $('benzW'), sh: shadowOf($('wBenz')), W: 1680, H: 2240 };
const winP = { el: $('wPrace'), cam: $('wPrace').firstElementChild, word: $('lockC'), sh: shadowOf($('wPrace')), W: 1500, H: 2667 };
const winE = { el: $('sEnd'), cam: $('sEnd').querySelector('.cam'), word: $('endW'), W: 1500, H: 2667 };

let studio = null;
try { studio = createStudio(canvas); } catch { studio = null; }
if (!studio) html.classList.add('no3d');

// ---------- slova ve studiu ----------
// Ploché písmo: na počítači stojí na podlaze a vrhá měkký stín, na mobilu je natřené na stěně. Každé písmeno jede za scrollem na vlastní pružině: v rozjezdu se nakloní jako kurzíva,
// umí poskočit a při dopadu se přikrčí.
const G = { say: [], where: null, names: [] }, R = { floor: 0, wall: 0, cove: 0, size: 1 };
const WHITE = [1, 1, 1, 0], BLACK = [0.02, 0.025, 0.03, 0], BLUE = [0, 0.7608, 0.9608];
const letters = (text, ink = WHITE) => {
  const w = studio.set(text);
  return { w, ink, wide: w.x1 - w.x0, k: 1, h: 1, s: 0, p: 1, y0: 0, y1: 0, go: 0, cold: true, busy: false,
    list: w.list.map((g) => ({ ch: g.ch, g, rest: 0, px: 0, v: 0, hop: 0, hv: 0, q: 0, qv: 0, to: 0, at: 0, imp: 0, when: 0, next: 0, x: 0, s: 0, k: 1, h: 1, lean: 0, sy: 1, sx: 1, ink, alpha: 1 })) };
};
function hang(row, em, left, base) { // em a levý okraj v bodech obrazovky; bez `base` slovo stojí na podlaze, jinak je to výška účaří na stěně
  const wall = base !== undefined, p = row.p = L.f / (L.f + (wall ? R.wall : -R.zf)), k = row.k = em / p;
  row.on = wall ? 1 : 0; row.h = wall ? -k : k; row.cold = true;
  row.s = wall ? (base - L.vh / 2) / p : 0;
  row.y1 = wall ? base : R.floor * p + L.vh / 2; row.y0 = row.y1 - em;
  const x0 = (left - L.vw / 2) / p;
  row.list.forEach((l) => { l.rest = x0 + (l.g.x - row.w.x0) * k; });
  row.go = Math.max(L.vw / 2 / p - x0, x0 + row.wide * k + L.vw / 2 / p) + 0.4 * k; // kousek za okraj
}
function follow(row, shift, dt, now) { // první písmeno vede, další se za ním vezou jako vagony
  const n = row.list.length - 1; row.busy = false;
  row.list.forEach((l, j) => {
    const to = l.rest + shift;
    if (calm || row.cold) { l.px = to; l.v = 0; } else {
      const w = 46 - 3.2 * Math.min(6, v >= 0 ? j : n - j);
      l.v += ((to - l.px) * w * w - l.v * 1.5 * w) * dt; l.px += l.v * dt;
    }
    if (l.at && now >= l.at) { l.at = 0; l.hv = l.imp; }
    if (l.when && now >= l.when) { l.when = 0; l.to = l.next; if (!l.to && l.q < -0.05) l.hv = 1.5; }
    if (l.hop > 0 || l.hv > 0) { l.hv -= 17 * dt; l.hop += l.hv * dt; if (l.hop <= 0) { l.hop = 0; l.qv += l.hv * 2.2; l.hv = 0; } }
    if (l.q !== l.to || l.qv) { l.qv += ((l.to - l.q) * 640 - l.qv * 22) * dt; l.q += l.qv * dt; if (Math.abs(l.to - l.q) < 0.001 && Math.abs(l.qv) < 0.02) { l.q = l.to; l.qv = 0; } }
    if (l.at || l.when || l.hop || l.qv || Math.abs(to - l.px) > 0.2 || Math.abs(l.v) > 2) row.busy = true;
  });
  row.cold = false;
}
const out = []; let live = [];
function put(row) {
  row.list.forEach((l) => {
    l.on = row.on; l.x = l.px; l.s = row.s + l.hop * row.h; l.k = row.k; l.h = row.h; l.ink = row.ink;
    l.lean = clamp(-l.v * row.p * 0.00012, -0.34, 0.34); l.sy = 1 + l.q; l.sx = 1 - l.q * 0.3;
    out.push(l);
  });
  live.push(row);
}
function wave(row, from, imp) { // vlna: od daného místa obrazovky písmena postupně poskočí
  if (calm || !row) return;
  const now = performance.now(), x = (from - L.vw / 2) / row.p;
  row.list.forEach((l) => { l.at = now + (Math.abs(l.px - x) * row.p / L.vw) * 460; l.imp = imp; });
  wake();
}
function squeeze(row, from, to) { // tlačítko je zmáčknuté: slovo se pod ním přikrčí, po puštění zase vyskočí
  if (calm) return;
  const now = performance.now(), x = (from - L.vw / 2) / row.p;
  row.list.forEach((l) => { l.when = now + (Math.abs(l.px - x) * row.p / L.vw) * 170; l.next = to; });
  wake();
}
function poke(x, y) { // písmeno pod kurzorem nebo prstem nadskočí
  if (calm) return;
  if (away) y -= film.dy; // scéna pod záběrem může být zrovna odscrollovaná
  for (const row of live) {
    const X = (x - L.vw / 2) / row.p;
    if (y < row.y0 || y > row.y1) continue;
    for (const l of row.list) if (!l.at && !l.hop && X > l.px + l.g.x0 * row.k && X < l.px + l.g.x1 * row.k) { l.at = performance.now(); l.imp = 1.5; wake(); }
  }
}
// ---------- „Zní jako ty.“: ze spisovné věty na zdi popadají háčky ----------
// Písmena visí na zdi bez znamének. Háčky, kroužek a tečka jsou samostatné věci se skutečným obrysem: uvolní se, zmodrají, spadnou na zem, odrazí se a zůstanou ležet. Dá se do nich kopnout.
const T = { m: null, rows: [], marks: [], big: null, tail: [], floor: 1, busy: false, frozen: false };
const PUSH = [[-1.15, 2.1, 5], [0.2, 1.2, -3], [0.42, 2, 4.2], [-0.3, 1.6, -3.4], [0.5, 2.4, -5]]; // čím se která věc odlepí: do strany, k divákovi, otáčení
function typed(m, edge) {
  const { vw, vh, sh, U } = L, wide = vw - 2 * edge;
  if (T.m !== m) { // na mobilu stojí každé slovo na svém řádku
    T.m = m; T.rows = (m ? ['Muzu', 'az', 'vecer', 'xd'] : ['Muzu az', 'vecer xd']).map((t) => letters(t, BLACK));
    const part = (r, i, ch, plain) => ({ row: T.rows[r], l: T.rows[r].list[i], ch, dx: 0, M: studio.mark(ch, plain) }), end = part(m ? 2 : 1, 4, '.');
    end.dx = studio.set('vecer.').list.at(-1).x - end.l.g.x;
    T.marks = [part(0, 1, 'ů', 'u'), part(0, 2, 'ž', 'z'), m ? part(1, 1, 'ž', 'z') : part(0, 5, 'ž', 'z'), part(m ? 2 : 1, 2, 'č', 'c'), end];
    T.big = T.rows[0].list[0]; T.tail = T.rows.at(-1).list.slice(-2);
  }
  const topSafe = m ? Math.max(76, ($('isl')?.offsetTop || 8) + ($('isl')?.offsetHeight || 44) + 16) : 70;
  const em = Math.min(wide / Math.max(...T.rows.map((r) => r.wide)), m ? sh * 0.122 : sh * 0.302), top = topSafe + 0.8 * em;
  T.rows.forEach((row, k) => hang(row, em, edge, top + k * em * (m ? 0.9 : 0.94)));
  // spadlé háčky zůstanou ležet nad nadpisem, i ty nejblíž k divákovi
  const front = (talkIn.offsetTop - 12 - vh / 2) * (L.f + 0.32 * T.rows[0].k) / L.f;
  T.floor = Math.min((sh * (m ? 0.775 : 0.8) - vh / 2) * (L.f - R.zf) / L.f, front); T.cove = 170 * U;
  whole();
}
function whole() { // všechno je zpátky na zdi
  T.busy = false;
  if (!T.big) return;
  Object.assign(T.big, { ch: 'M', q: 0, qv: 0, to: 0, when: 0, swap: 0 });
  T.tail.forEach((l) => Object.assign(l, { q: -1, qv: 0, to: -1, when: 0 })); // „xd“ čeká složené na účaří
  T.marks.forEach((b) => Object.assign(b, { free: false, rest: false, at: 0, hue: 0, a: 0, w: 0, calm: 0, next: 0, was: [0, 0, 0, 0] }));
}
function shed() { // a teď po svém
  const now = performance.now();
  T.big.to = -0.5; T.big.swap = now + 130;
  T.marks.forEach((b, k) => { b.at = now + 240 + k * 135 + (k === 4 ? 60 : 0); });
  T.tail.forEach((l, k) => { l.when = now + 1130 + k * 95; l.next = 0; });
  T.busy = true;
  if (calm) for (let t = now; t < now + 7000; t += 9) { T.rows.forEach((row) => follow(row, 0, 0.009, t)); fall(0.009, t); }
  wake();
}
function fall(dt, now) {
  const { vw } = L; T.busy = false;
  if (T.big.swap && now >= T.big.swap) { const l = T.big; l.swap = 0; l.ch = 'm'; l.q = 1.303 * (1 + l.q) - 1; l.to = 0; } // velké M se skrčí na výšku malého
  T.busy = !!T.big.swap;
  T.marks.forEach((b, n) => {
    const { M, row, l } = b, k = row.k;
    if (!b.free) {
      if (!b.at) return;
      T.busy = true;
      const t = (now - b.at) / 200;
      if (t < 0) return;
      b.hue = clamp(t * 1.4); b.a = Math.sin(t * 11) * 0.15 * Math.min(1, t * 2);
      if (t < 1) return;
      const [vx, vz, w] = PUSH[n];
      Object.assign(b, { free: true, at: 0, t: 0, hue: 1, X: l.px + (b.dx + M.cx) * k, Y: T.floor - row.s - l.hop * row.h + M.cy * k, Z: -R.wall + 1, vx: vx * k, vy: 1.5 * k, vz: vz * k, w });
      l.hv = 0.75; // písmeno po odlepení cukne
    }
    if (b.rest) return;
    b.t += dt;
    b.vy -= 14 * k * dt; b.X += b.vx * dt; b.Y += b.vy * dt; b.Z = Math.min(b.Z + b.vz * dt, -0.32 * k); b.a += b.w * dt;
    const c = Math.cos(b.a), s = Math.sin(b.a), I = M.J * k * k; let low = 0, hit = false;
    for (let i = 0; i < 3; i++) for (const [hx, hy] of M.hull) { // rohy obrysu, které jsou v zemi, dostanou ráz
      const x = (hx * c - hy * s) * k, y = (hx * s + hy * c) * k;
      if (b.Y + y > 0.4) continue;
      hit = true; low = Math.min(low, b.Y + y);
      const vn = b.vy + b.w * x;
      if (vn >= 0) continue;
      const jn = -(vn < -0.6 * k ? 1.4 : 1) * vn / (1 + x * x / I); b.vy += jn; b.w += x * jn / I;
      const jt = clamp(-(b.vx - b.w * y) / (1 + y * y / I), -0.5 * jn, 0.5 * jn); b.vx += jt; b.w -= y * jt / I;
    }
    b.Y -= low;
    if (hit) { b.vx *= Math.exp(-1.3 * dt); b.w *= Math.exp(-1.9 * dt); b.vz *= Math.exp(-3.2 * dt); }
    let tight = false;
    for (const o of T.marks) if (o !== b && o.free && b.Y < M.ry * k * 1.6 && o.Y < o.M.ry * k * 1.6) { // dvě věci na sobě by splynuly do jedné skvrny, proto se od sebe odtlačí; na úzkém displeji na to někdy není místo, po třech vteřinách to nechají být
      const p = (L.f - b.Z) / (L.f - o.Z), d = b.X - o.X * p, over = (M.rx + o.M.rx * p) * k * 1.12 - Math.abs(d);
      if (over > 0 && b.t < 3) { tight ||= over > 0.02 * k; b.X += (d < 0 ? -1 : 1) * over * Math.min(1, 7 * dt); o.rest = false; }
    }
    const side = vw / 2 * (L.f - b.Z) / L.f - (M.rx + 0.16) * k;
    if (Math.abs(b.X) > side) { b.X = Math.sign(b.X) * side; b.vx *= -0.5; }
    // leží to, co se třetinu vteřiny nepohne ani o bod; rychlost na to nestačí, rohy se o zem neviditelně třesou
    const far = Math.abs(b.X - b.was[0]) + Math.abs(b.Y - b.was[1]) + Math.abs(b.Z - b.was[2]) / 2 + Math.abs(b.a - b.was[3]) * 60;
    if (tight || far > 0.8) { b.was = [b.X, b.Y, b.Z, b.a]; b.calm = 0; } else b.calm += dt;
    if (b.calm > 0.35) b.rest = true; else T.busy = true;
  });
}
function kick(x, y, vx, vy) { // kurzor nebo prst: vx a vy je jeho rychlost v bodech za vteřinu
  if (calm || s < 7.9 || s > 8.12) return;
  const now = performance.now();
  T.marks.forEach((b) => {
    if (!b.free || now < b.next) return;
    const p = L.f / (L.f - b.Z), k = b.row.k, X = (x - L.vw / 2) / p - b.X, Y = T.floor - (y - L.vh / 2) / p - b.Y;
    if (Math.hypot(X, Y) > Math.hypot(b.M.rx, b.M.ry) * k + 14) return;
    const push = clamp(vx / p / k, -5, 5) * 0.6 - clamp(X / (b.M.rx * k), -1, 1) * 0.5;
    Object.assign(b, { next: now + 180, rest: false, calm: 0, t: 0, vx: b.vx + push * k, vy: Math.max(b.vy, 0) + (2.1 + clamp(-vy / p / k, 0, 5) * 0.35) * k, w: b.w - push * 2.6 });
    sfx.clink(clamp(Math.hypot(vx, vy) / 800, 0.4, 1.2));
    T.busy = true; wake();
  });
}
function marks() { // znaménka na zdi drží s písmenem, spadlá jedou po svém; bližší překryjí vzdálenější
  for (const b of [...T.marks].sort((a, c) => (a.free ? a.Z : -9e9) - (c.free ? c.Z : -9e9))) {
    const { M, l, row } = b, ink = BLUE.map((v, i) => lerp(BLACK[i], v, b.hue)), turn = [Math.cos(b.a), Math.sin(b.a), M.cx, M.cy], part = [M.cut, 9];
    if (b.free) out.push({ ch: b.ch, on: 0, x: b.X - M.cx * row.k, s: b.Y - M.cy * row.k, z: b.Z, k: row.k, h: row.k, part, turn, ink: [...ink, 0] });
    else out.push({ ch: b.ch, on: 1, x: l.px + b.dx * row.k, s: row.s + l.hop * row.h, k: row.k, h: row.h, lean: l.lean, sy: 1 + l.q, sx: 1, part, turn, ink: [...ink, 0] });
  }
}
function dotBox() { // kde je na obrazovce tečka; z ní vyroste modrá scéna
  const b = T.marks.at(-1), k = b.row.k, p = b.free ? L.f / (L.f - b.Z) : b.row.p, r = (b.M.rx + b.M.ry) / 2 * k * p;
  const x = b.free ? b.X : b.l.px + (b.dx + b.M.cx) * k, y = b.free ? T.floor - b.Y : b.row.s - b.M.cy * k;
  return { x: L.vw / 2 + x * p - r, y: L.vh / 2 + y * p - r, w: 2 * r, h: 2 * r, r };
}

// světla: při čtení studio zhasne a rozsvítí se, až je odpověď hotová
const lamp = { x: 1, v: 0, to: 1, glow: 0, deep: 0.1 }; // glow: displej se rozzáří s každou zprávou, kterou blynkr přečte; deep: kolik ze studia zbude v noci
const DEEP = 0.012; // v úvodu a při podržení je skoro tma
const nav = document.querySelector('.nav');
/**
 * Světlo z akčního tlačítka: kruh, za kterým je den. Texty a tlačítka se přebarví přesně tam, kudy zrovna prošel.
 * `done` se zavolá, až je rozsvícená celá obrazovka.
 */
function makeBeam(ms = 1150) {
  const b = { on: false, k: 0, els: [] };
  b.stop = () => {
    if (!b.on) return;
    b.on = false;
    b.els.forEach(({ el }) => { el.classList.remove('wv', 'wb', 'lit'); ['--wx', '--wy', '--wr', '--ws', 'transition'].forEach((v) => el.style.removeProperty(v)); });
    if (b.els.length) nav.style.removeProperty('transition');
  };
  b.start = (x, y, els, done) => {
    b.stop();
    const { vw, vh } = L, soft = 0.16 * Math.max(vw, vh);
    Object.assign(b, { on: true, k: 0, x, y, soft, done, t: performance.now(), far: soft + Math.max(...[[0, 0], [vw, 0], [0, vh], [vw, vh]].map(([a, c]) => Math.hypot(a - x, c - y))) });
    b.els = els.filter((el) => el.getClientRects().length).map((el) => {
      const r = el.getBoundingClientRect(), btn = el.classList.contains('btn');
      return { el, btn, r, d: Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y) };
    });
    // v telefonu se každý řádek přebarví naráz, až k němu světlo dojede; přechod uvnitř písmen by se tam překresloval moc draho
    if (L.m && b.els.length) nav.style.transition = 'opacity 0.2s, visibility 0.2s, color 0s'; // její vlastní přechod by texty v liště zdržel až za světlo
    if (L.m) b.els.forEach(({ el, d }) => { const at = px(ms * (1 - (1 - clamp((d + soft / 2) / b.far, 0, 0.88)) ** (1 / 1.8)) - 70).replace('px', 'ms'); el.style.transition = `color 0.14s ${at}, background-color 0.14s ${at}`; });
    else b.els.forEach(({ el, btn, r }) => {
      for (const [n, v] of [['--wx', x - r.left], ['--wy', y - r.top], ['--wr', 0], ['--ws', soft]]) el.style.setProperty(n, px(v));
      el.classList.add(btn ? 'wb' : 'wv');
    });
  };
  b.frame = (now) => { // kde je světlo teď, pro studio
    if (!b.on) return null;
    const t = clamp((now - b.t) / ms), r = Math.max(1, b.far * (b.k = 1 - (1 - t) ** 1.8));
    if (!L.m) for (const e of b.els) { e.el.style.setProperty('--wr', px(r)); if (e.btn && r - b.soft / 2 > e.d) e.el.classList.add('lit'); }
    if (t < 1) return [b.x, b.y, r, b.soft];
    b.stop(); b.done?.(); return null;
  };
  return b;
}
const beam = makeBeam(), button = { x: 0, y: 0 }; // button: kde je na obrazovce akční tlačítko
const inHero = [...document.querySelectorAll('.nav :is(.brand, .links a, .nav-set, .btn), .hero :is(h1, .lead, .tlink, .btn, .free-n)')];
function flood() { // od tlačítka se rozsvítí celé studio
  if (calm || !studio) { lights(true); return; }
  beam.start(button.x, button.y, inHero, () => { lamp.x = lamp.to = 1; lamp.v = 0; });
  body.classList.remove('night'); if (!film.over) tint(scenes[0]);
  wake();
}
function lights(on, deep) {
  if (beam.on) { lamp.x = Math.max(lamp.x, beam.k); beam.stop(); }
  if (!on) lamp.deep = deep ? DEEP : 0.1;
  lamp.to = on ? 1 : 0; body.classList.toggle('night', !on); meta.content = html.style.backgroundColor = on ? '' : deep ? '#000E20' : '#032C49'; if (on && !film.over) tint(scenes[cur]); wake();
}

// ---------- chaty v telefonu ----------
// t = zprávy (1 na konci = přišla až po chvíli, začíná novou skupinu), r = odpověď od blynkr, n = čeho si při čtení všimne (0 je profilovka, pak zprávy v pořadí)
const den = (cas) => { const [h, m] = cas.split(':').map(Number), d = new Date(); return `${d.getHours() * 60 + d.getMinutes() > h * 60 + m ? 'Dnes' : 'Včera'} ${cas}`; }; // displej ukazuje skutečný čas, zpráva nesmí být z budoucna
const chats = [
  { n: 'Saša', i: 'S', t: [['day', den('20:41')], ['pic', 'img/foto/zapad-xl.webp'], ['them', 'koukej na ten západ 😄'], ['me', 'ty jo parada, ja jeste v praci xd'], ['them', 'jak dopadla ta prezentace?'], ['me', 'dobry, sef byl v klidu'], ['them', 'tak to musíme oslavit 🎉'], ['them', 'co děláš o víkendu?'], ['them', 'žiješ?', 1]],
    r: 'zatim jen spim, ale na oslavu klidne vstanu\u00A0xd', notes: { 0: 'kamarád', 5: 'bez háčků', 7: 'ptá se na víkend' } },
  { n: 'Kája', i: 'K', t: [['day', den('18:02')], ['them', 'hele, nejsi ty z té lezecké stěny?'], ['me', 'jo 😄 jak to víš?'], ['them', 'máš to na profilovce'], ['them', 'takže taky lezeš?'], ['me', 'jo, hlavně boulder'], ['me', 'začalo to jako vtip a teď jsem tam 3x týdně'], ['them', 'tak to mi musíš ukázat'], ['me', 'klidně, ale varuju, první den bolí ruce'], ['them', 'to zvládnu 💪'], ['them', 'tak kdy vyrazíme?']],
    r: 'kdy chceš, ale na ruce si mi pak nestěžuj 😄', notes: { 0: 'seznamujete se', 2: 's humorem', 10: 'chce jít s tebou' } },
  { n: 'Petr z práce', i: 'P', t: [['day', den('9:12')], ['them', 'Ahoj, máš prosím chvilku?'], ['me', 'Ahoj, jasně.'], ['them', 'Klient přesunul schůzku na pátek ráno.'], ['them', 'Stihneš do té doby prezentaci?'], ['me', 'Ano, už na ní dělám.'], ['them', 'Super, díky.'], ['them', 'Chce vidět i výsledky kampaně.'], ['me', 'Dobře, dám je hned na začátek.'], ['them', 'Přidáš tam i čísla za listopad?']],
    r: 'Jasně, doplním je a pošlu ti to ke kontrole.', notes: { 0: 'kolega', 2: 'spisovně, s tečkou', 9: 'chce čísla' } },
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
  thr.replaceChildren(...c.t.map(([w, t, late], k) => bubble(w, t, `${who[k - 1] !== who[k] || late ? ' g' : ''}${who[k + 1] !== who[k] || c.t[k + 1]?.[2] ? ' last' : ''}`)));
  field.replaceChildren(blank());
  send.classList.remove('ready', 'tap');
}

// zprávy, které při čtení vystoupí z displeje (kopie nad sklem na stejném místě), a čeho si u nich blynkr všimne
let lifted = [], liftOf = null;
const gaze = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 }; // kam se při čtení dívá kamera (body displeje od středu)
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
    return { el, src: m, note: el.querySelector('.note'), z: k ? (me ? 92 : 80) : 40, dx: me ? 16 : k ? -10 : 0, k, on: 0, p: 0,
      x: m.offsetLeft + m.offsetWidth / 2 - SCREEN.w / 2, y: m.offsetTop + (k ? thr.offsetTop : 0) + m.offsetHeight / 2 - SCREEN.h / 2 };
  });
}

// ---------- rozvržení ----------
const L = { vw: 1, vh: 1, sh: 1, m: false, U: 1, f: 1 }, sWhom = $('sWhom'), talk = $('sTalk');
const SAY = ['Drž', 'Čte', 'Píše', 'Pošli'], WHERE = 'v posteli, ve vaně, na rande, u moře', ALPHABET = `${SAY.join('')}${WHERE}Mmuzavecrxd.ůžč${people.map((el) => el.textContent).join('')}${more?.dataset.abc || ''}`;
const P = []; // polohy telefonu na zastávkách 0–4
const F = {}; // telefonní a fotografické kompozice
const pose = (x, y, k, rx, ry, rz) => ({ x, y: y + L.cy, z: 0, k, rx: rx * rad, ry: ry * rad, rz: rz * rad, f: L.f });
/** Telefon stojí na podlaze ve stejné hloubce jako slova: x od středu a výška vršku v bodech obrazovky, natočení. */
function stands(x, top, ry, wide = 1e4) {
  const p = L.f / (L.f - R.zf), k = Math.min((R.floor * p + L.vh / 2 - top) / (BODY.h * p), wide / (BODY.w * p));
  return { ...pose(x / p, 0, k, 0, ry, 0), y: R.floor - (BODY.h / 2) * k, z: R.zf };
}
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
probe.className = 'sc probe'; probe.setAttribute('aria-hidden', 'true');
set.append(probe);

// ostrost plátna: plná, jen když telefon nebo počítač stíhá; jinak o stupeň méně (texty jsou HTML, ty zůstanou ostré vždy)
const gear = { k: 1, t: [], was: 0, skip: 20, held: false };
// telefon kreslí za pohybu dva body na bod stránky; když se obraz zastaví, dokreslí se jednou v plném rozlišení displeje
let fine = false, fineT = 0;
function sharp() { if (studio) studio.resize(L.vw, L.vh, Math.min(devicePixelRatio || 1, L.m && fine ? 3 : 2) * (L.m && fine ? 1 : gear.k), L.m && fine); }
/** Volá se v každém kroku smyčky před kreslením. Když obraz stojí, `again` ho za chvilku nakreslí ostřeji. */
function detail(still, again) {
  if (!L.m || !studio) return;
  clearTimeout(fineT);
  if (!still && fine) { fine = false; sharp(); }
  if (still && !fine) fineT = setTimeout(again, 140);
}
function crisp() { fine = true; sharp(); }
function pace(ms) {
  if (gear.held || !studio || ms > 100) return;
  if (gear.skip) { gear.skip--; return; }
  if (gear.t.push(ms) < 40) return;
  const mid = gear.t.sort((a, b) => a - b)[20];
  gear.t = []; gear.skip = 8;
  if (gear.was && mid > gear.was * 0.88) { gear.k /= 0.8; gear.was = 0; gear.held = true; sharp(); return; } // nepomohlo, brzdí něco jiného (třeba úsporný režim)
  gear.was = 0;
  if (mid > 19.5 && gear.k > 0.55) { gear.k *= 0.8; gear.was = mid; sharp(); }
}

function layout() {
  L.vw = set.clientWidth; L.vh = set.clientHeight; L.sh = probe.getBoundingClientRect().height || L.vh;
  L.m = L.vw <= 900;
  L.cy = (L.sh - L.vh) / 2;
  const { vw, vh, sh, m } = L;
  hold.style.setProperty('--far', '0px'); F.holdW = hold.offsetWidth;
  if (!studio) { F.words = words.map((w) => w.offsetWidth); F.row = parseFloat(getComputedStyle(wheel).fontSize) * 1.17; const h = document.querySelector('.whom-head'); sWhom.style.setProperty('--hb', px(h.offsetTop + h.offsetHeight)); }
  $('film').style.height = px(END * sh + vh * (more ? 2 : 1));
  stops.forEach((p) => { p.el.style.top = px(p.at * sh); });
  sharp();
  stageNow = '';

  const U = L.U = m ? Math.min(vw / 390, sh / 700) : Math.min(sh / 900, vw / 1320), side = parseFloat(css.getPropertyValue('--side')) || 20, edge = L.edge = m ? 20 : Math.max(24, vw * 0.044);
  L.f = (m ? 1500 : 1900) * U;
  R.zf = -260 * U; R.wall = (m ? 640 : 900) * U; R.cove = (m ? 300 : 420) * U; R.size = Math.max(vw, vh) * 0.62;
  L.low = m ? 0.93 : 0.885; // kde se zeď láme do podlahy (podíl výšky)
  R.floor = (sh * L.low - vh / 2) * (L.f - R.zf) / L.f;
  if (studio) layoutLetters(m, edge);
  if (m) {
    const capB = caps.map((c) => c.offsetTop + c.offsetHeight + 14);
    const heroB = document.querySelector('.hero-copy').getBoundingClientRect().height + 66;
    const TOP = { x: 0, y: -451, z: 0 };
    P[0] = aim(aim(pose(0, 0, 0.74 * U, -7, 27, 6), TOP, null, heroB + 0.045 * sh), ACTION, F.holdW + 16, null);
    // na telefonu začíná záběr pod textem, tlačítko se do něj musí vejít celé
    F.blur = 9; F.top = [heroB + 84, heroB - 6];
    F.near = aim(aim(pose(0, 0, clamp((0.86 * sh - heroB) / 178, 0.8 * U, 1.5 * U), -6, 58, 7), { x: -200, y: -451, z: 0 }, null, heroB + 0.01 * sh), ACTION, F.holdW + 44, null);
    P[1] = aim(aim(pose(0, 0, 1.14 * U, -8, 55, 7), { x: -120, y: -451, z: 0 }, null, capB[0] + 4), ACTION, vw * 0.31, null);
    // celý chat i s poslední poznámkou se musí vejít pod nadpis
    for (let k = 1.1 * U; k > 0.3; k *= 0.98) {
      P[2] = aim(pose(vw * 0.02, 0, k, 46, 12, 8), { x: 60, y: -451, z: 40 }, null, capB[1] + 16 + Math.max(0, vw - 500) * 0.07);
      if (project(P[2], { x: -150, y: 352, z: 60 }, vw, vh)[1] < sh - 14 && project(P[2], { x: 206, y: 90, z: 95 }, vw, vh)[0] < vw - 6) break; // vyzdvižené zprávy vpravo se nesmějí uříznout
    }
    P[3] = aim(pose(0, 0, 0.8 * U, -4, 15, 2.5), { x: 0, y: -451, z: 0 }, vw * 0.5, capB[2] + 10);
    P[4] = stands(0, capB[3] + 6, studio ? -14 : 0, vw * 0.8); // bez 3D nemá natočený telefon boky, stojí rovně
  } else {
    P[0] = pose(vw * 0.235, sh * 0.108, 1.04 * U, -7, 28, 6);
    F.blur = 20; F.top = null;
    F.near = aim(pose(0, 0, 3.3 * U, -9, 60, 9), ACTION, vw * 0.72, sh * 0.52);
    P[1] = aim(pose(0, 0, 1.48 * U, -8, 50, 7), ACTION, vw * 0.665, sh * 0.43);
    P[2] = pose(-vw * 0.222, sh * 0.075, 1.14 * U, 42, 15, 10);
    P[3] = pose(vw * 0.225, sh * 0.115, 1.04 * U, -4, -19, -2.5);
    P[4] = stands(-vw * 0.232, 0.098 * sh, studio ? 13 : 0, vw * 0.27); // v úzkém a vysokém okně se nesmí dotýkat slova vedle
  }
  if (fly.on) route(); // úvod zrovna běží a tlačítko se mohlo posunout
  const persp = L.f / (L.f - 25 * P[4].k);
  P[5] = { ...P[4], x: 0, y: 0, z: 0, ry: 0, k: (Math.max(vw / SCREEN.w, vh / SCREEN.h) * 1.16) / persp };

  // fotky s hloubkou
  const setWord = (w, size, x, y) => { w.word.style.fontSize = px(size); w.wx = x; w.wy = y; };
  const tall = m && vw < sh;
  const clockH = (b) => (winP.full.y + winP.h * b - (m ? 70 : 66)) / 1.01; // datum se musí vejít pod ostrůvek
  // „Hotovo.“ stojí za hlavou, ne za trupem: zakryje se jen jedno písmeno a slovo jde přečíst. Nahoře se musí vejít pod ostrůvek.
  const behindHead = (size) => setWord(winE, size, -winE.full.x + vw * 0.5, Math.max((m ? 70 : 78) + size * 0.72, winE.full.y + winE.h * 0.4115 + size * 0.27) - winE.full.y);
  if (tall) {
    full(winB, 1.06, 0.72, 0.521, 0.56, 0.64);
    // slovo na dva řádky vyplní místo mezi oznámením a střechou auta bez ořezu
    setWord(winB, Math.min(vw * 0.35, (winB.full.y + winB.h * 0.52 - 190) / 1.55), -winB.full.x + vw * 0.05, winB.h * 0.515);
    full(winP, 1.34, 0.655, 0.571, 0.6, 0.3, 0.12);
    setWord(winP, Math.min(vw * 0.345, clockH(0.571)), -winP.full.x, winP.h * 0.571);
    full(winE, 1.26, 0.45, 0.42, 0.5, 0.29);
    behindHead(vw * 0.3);
  } else {
    full(winB, 1.035, 0.5, 0.521, 0.5, 0.436);
    setWord(winB, vw * 0.298, -winB.full.x + vw * 0.058, winB.h * 0.574);
    full(winP, 1.035, 0.5, 0.571, 0.5, 0.487);
    setWord(winP, Math.min(vw * 0.25, clockH(0.5715)), -winP.full.x, winP.h * 0.5715);
    full(winE, 1.035, 0.5, 0.42, 0.5, 0.25);
    behindHead(Math.min(vw * 0.299, sh * 0.52));
  }
  $('lockC').style.width = px(vw);

  // vějíř
  const ch = m ? Math.min(vw * 0.86, sh * 0.42) : Math.min(sh * 0.445, vw * 0.3), cw = ch * 0.75;
  const head = document.querySelector('.fan-head'), top = Math.max(m ? sh * 0.51 - ch / 2 : sh * 0.29, head.offsetTop + head.offsetHeight + (m ? 20 : 30));
  const cy = top + ch / 2, sp = cw * (m ? 0.86 : 0.93);
  F.cards = [-2, -1, 0, 1, 2].map((d) => ({ x: vw / 2 + d * sp, y: cy + Math.abs(d) ** 1.7 * ch * 0.045, w: cw, h: ch, r: d * (m ? 6 : 5.5) }));
  ['c0', 'c1', 'c3'].forEach((id) => { $(id).style.width = px(cw); $(id).style.height = px(ch); $(id).style.setProperty('--cw', px(cw)); });
  [winB, winP].forEach((w) => { w.sh.style.width = px(cw); w.sh.style.height = px(ch); });
  winB.card = cardPhoto(winB, F.cards[2], 0.5, 0.5);
  winP.card = cardPhoto(winP, F.cards[4], 0.62, 0.62);
  winB.dx = tall ? winB.w * 0.075 - winB.wx : 0; // na malé kartě se slovo posune, ať ho nezakryje sousední karta

  document.querySelectorAll('.drop').forEach(sizeDrop);
  F.bub = studio ? dotBox() : { x: vw / 2 - 10, y: sh * 0.62, w: 20, h: 20, r: 10 };
  lift.style.setProperty('--nf', px(clamp(14.5 / P[2].k, 15.5, 22)));
}
// kde ve studiu jsou slova natřená; velikosti v bodech obrazovky
function layoutLetters(m, edge) {
  const { vw, vh, sh } = L, fit = (row, w, max) => Math.min(w / row.wide, max);
  if (!G.say.length) {
    G.say = SAY.map((t) => letters(t)); G.where = letters(WHERE);
    G.names = [...people, ...people].map((el) => letters(el.textContent.trim()));
  }
  const done = G.say[3], wide = vw - 2 * edge;
  if (m) { // na mobilu je slovo nahoře na zdi, popisek pod ním
    const topSafe = Math.max(74, ($('isl')?.offsetTop || 8) + ($('isl')?.offsetHeight || 44) + 14);
    G.say.forEach((row, k) => { const em = fit(row, wide, Math.min(vw * 0.3, sh * 0.16)), base = topSafe + row.w.up * em; hang(row, em, edge, base); caps[k].style.left = caps[k].style.right = caps[k].style.maxWidth = ''; caps[k].style.setProperty('--cy', px(base + 0.2 * em)); });
  } else {
    // všechna čtyři slova jsou stejně velká, nejdelší z nich se vejde vedle telefonu; popisek začíná na hraně svého slova
    const em = fit(done, vw * 0.515, sh * 0.34);
    G.say.forEach((row, k) => { const x = k % 2 ? vw - edge - row.wide * em : edge; hang(row, em, x); caps[k].style.left = px(x); caps[k].style.right = 'auto'; caps[k].style.maxWidth = px(vw - edge - x); });
  }
  hang(G.where, m ? Math.min(vw * 0.175, sh * 0.125) : Math.min(vw * 0.2, sh * 0.34), 0);
  const mid = G.where.list[14]; G.whereAt = -(G.where.list[9].rest + mid.rest + mid.g.x1 * G.where.k) / 2; // na zastávce je uprostřed „ve vaně“
  typed(m, edge);
  // válec se jmény: na počítači vlevo, na mobilu přes celou šířku; jeho obzor je těsně za okrajem okna
  // (na mobilu se pět jmen vejde přesně mezi nadpis a bubliny s dvouřádkovou odpovědí)
  const wh = document.querySelector('.whom-head'), h0 = wh.offsetTop + wh.offsetHeight + (m ? 24 : 8), h1 = sh - Math.max(24, sh * 0.04) - 5.6 * Math.min(vw * 0.056, sh * 0.033) - (m ? 16 : 8);
  const cy = m ? (h0 + h1) / 2 : sh * 0.515, rs = m ? sh * 0.42 : sh * 0.58, left = m ? 12 : edge, most = Math.max(...G.names.map((n) => n.wide)) + 0.84, en = m ? Math.min((vw - 28) / most, (h1 - h0) / 5.5) : Math.min((vw * 0.545 - edge) / most, sh * 0.2);
  R.en = en; R.nx = left + 0.42 * en; R.ny = cy;
  const D = R.drum = { z: -1.05 * rs, r: 0 };
  D.r = rs * (L.f - D.z) / L.f / 1.02;
  const pf = R.pf = L.f / (L.f - D.z - D.r);
  D.y = (cy - vh / 2) / pf;
  G.names.forEach((row) => { row.k = row.h = en / pf; row.p = pf; row.mid = lerp(0.36, (Math.max(...row.list.map((l) => l.g.y1)) + Math.min(...row.list.map((l) => l.g.y0))) / 2, 0.4); const x0 = (R.nx - vw / 2) / pf; row.list.forEach((l) => { l.rest = l.px = x0 + (l.g.x - row.w.x0) * row.k; }); });
  // (row.mid: jméno s háčkem sedí o kousek níž a jméno s ocáskem výš, ať je sklo neuřízne)
  R.step = 1.17 * en / pf / D.r;
  R.fade = m ? [1.75 * R.step, 2.35 * R.step] : [2.1 * R.step, 2.85 * R.step]; // jsou vidět dvě jména nad a dvě pod vybraným
  wheel.style.fontSize = px(en);
  sWhom.style.setProperty('--dy', px(cy)); sWhom.style.setProperty('--hb', px(wh.offsetTop + wh.offsetHeight));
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
const ptr = { x: 0, y: 0, tx: 0, ty: 0, cx: 0, cy: 0, t: 0 };
let spin = 0, spinX = 0, spinXV = 0; // úvodní otočka a 360° prohlížení telefonu
const drag = { on: false, lock: 0, x: 0, y: 0, lx: 0, ly: 0, lt: 0, holdUntil: 0, lastTick: 0 };
function inHeroPhone(cx, cy) {
  if (!studio || !booted || away || s >= 0.25 || !P[0]) return false;
  const pts = [[-215, -445], [215, 445], [-215, 445], [215, -445]].map(([x, y]) => project(P[0], { x, y, z: 0 }, L.vw, L.vh));
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  return cx >= Math.min(...xs) - 28 && cx <= Math.max(...xs) + 28 && cy >= Math.min(...ys) - 24 && cy <= Math.max(...ys) + 24;
}
const cam = { x: 0, v: 0, to: 0 }; // přiblížení k akčnímu tlačítku: 1 = úvod zblízka, LEAN = kamera se nakloní, když ho držíš, 0 = celý záběr
const LEAN = 0.2;
let yaw = 0;  // jak je telefon natočený, podle toho odpověď vystoupí rovně před něj

// ---------- kamera zblízka ----------
// Úvod je jeden záběr: kamera plave nízko nad chatem, Saša se připomene, kamera přejede po hraně telefonu k tlačítku a to se zmáčkne.
// Displej při tom kreslí studio, protože HTML neumí hloubku ostrosti. Jak kamera odjíždí na celý telefon, převezme ho zase stránka.
const fly = { on: false, t: 0, e: 0, ve: 0, came: false, wake: 0, flash: -1, keys: null };
const depth = (p, q) => { const a = Math.sin(p.rx), b = Math.cos(p.rx), c = Math.cos(p.ry), d = Math.sin(p.ry); return (-b * d * q[0] + a * q[1] + b * c * q[2]) * p.k; }; // jak blízko ke kameře je bod telefonu
/** Klíč dráhy: čas, na který bod telefonu se kamera dívá, kde má být na obrazovce, zvětšení, jeho hloubka, natočení, rozostření a jak moc se horní půlka ztrácí ve tmě. */
const key = (t, q, at, k, z, r, blur, veil = 0) => ({ t, v: [...q, at[0], at[1], Math.log(k), z, r[0] * rad, r[1] * rad, r[2] * rad, blur, veil] });
/** Dráha úvodu: nízko nad předposlední zprávou, k té nové, po hraně telefonu k tlačítku. */
function route() {
  const { vw, sh, U, m } = L, [a, b] = fly.msgs, n = F.near, side = [ACTION.x, ACTION.y, 0];
  let end = key(2.9, side, project(n, ACTION, vw, L.vh), n.k, depth(n, side) + (n.z || 0), [n.rx / rad, n.ry / rad, n.rz / rad], F.blur);
  if (m) { // na mobilu skončí tlačítko uprostřed volného místa pod textem a štítek „Drž“ se vejde celý
    const grip = (x) => key(2.9, side, [x, (F.top[1] + 6 + sh) / 2], 1.85 * U, 0, [-6, 59, 9], 10, 1), x = vw * 0.3;
    end = grip(x - project(shotAt(grip(x).v), { ...ACTION, z: -23 }, vw, L.vh)[0] + F.holdW + 8);
  }
  fly.keys = m ? [
    key(0, a, [vw * 0.50, sh * 0.77], 2.15 * U, 0, [66, 7, 4], 14, 1),
    key(1.7, b, [vw * 0.36, sh * 0.80], 2.1 * U, 0, [60, 14, 9], 14, 1), end,
  ] : [
    key(0, a, [vw * 0.76, sh * 0.62], 3.7 * U, 0, [64, 8, 5], 24),
    key(1.7, b, [vw * 0.668, sh * 0.655], 3.6 * U, 0, [56, 19, 11], 24), end,
  ];
}
function track(keys, t) { // plynulá dráha mezi klíči, kamera nikde necukne
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const a = keys[i], b = keys[i + 1], h = b.t - a.t, u = clamp((t - a.t) / h), u2 = u * u, u3 = u2 * u;
  const slope = (n, k) => { const p = keys[n - 1], q = keys[n], r = keys[n + 1]; return p && r ? (r.v[k] - p.v[k]) / (r.t - p.t) : p ? 0 : (r.v[k] - q.v[k]) / (r.t - q.t); }; // na začátku už kamera jede
  return a.v.map((x, k) => (2 * u3 - 3 * u2 + 1) * x + (u3 - 2 * u2 + u) * h * slope(i, k) + (3 * u2 - 2 * u3) * b.v[k] + (u3 - u2) * h * slope(i + 1, k));
}
function shotAt(v) {
  const [x, y, z, tx, ty, lk, zq, rx, ry, rz] = v, p = { x: 0, y: 0, z: 0, k: Math.exp(lk), rx, ry, rz, f: L.f };
  p.z = zq - depth(p, [x, y, z]);
  return aim(p, { x, y, z }, tx, ty);
}

const mix = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z || 0, b.z || 0, t), k: a.k * (b.k / a.k) ** t, rx: lerp(a.rx, b.rx, t), ry: lerp(a.ry, b.ry, t), rz: lerp(a.rz, b.rz, t), f: L.f });
const inset = (el, l, t, r, b, rd) => { el.style.clipPath = `inset(${px(t)} ${px(r)} ${px(b)} ${px(l)} round ${px(Math.max(0, rd))})`; };

let lastSquish = -1;
function drawPhone(now) {
  const on = s < 4.97;
  show($('pScreen'), on);
  if (!on) { show($('pLift'), false); return null; }
  const sq = clamp(spr.press, 0, 1.15);
  if (Math.abs(sq - lastSquish) > 0.001) { lastSquish = sq; squish.style.transform = `scaleX(${sq.toFixed(3)})`; }
  const i = Math.min(3, Math.floor(s)), t = s - i;
  let p;
  const dive = seg(s, 4, 5);
  if (dive > 0) { p = mix(P[4], P[5], ease(dive)); p.y = lerp(P[4].y, 0, ease(seg(dive, 0, 0.8))); }
  else {
    p = mix(P[i], P[i + 1], ease(t));
    const near = cam.x * (1 - ease(seg(s, 0, 0.4)));
    if (near > 0.0005) {
      const v = fly.on ? track(fly.keys, fly.t) : null, q = v ? v.slice(0, 3) : [ACTION.x, ACTION.y, 0];
      p = mix(p, v ? shotAt(v) : F.near, near);
      if (studio && fly.keys) p.film = { show: seg(near, 0.34, 0.58), blur: (v ? v[10] : F.blur) * seg(near, 0.6, 0.97), at: q, shift: fly.gap * (1 - fly.e), pop: fly.came ? Math.max(0.001, fly.e) : 0, flash: fly.wake < 1 ? fly.wake - 1 : fly.flash, top: v && F.top ? [F.top[0] - 94 * (1 - v[11]), F.top[1] - 94 * (1 - v[11]), seg(near, 0.34, 0.6)] : null };
    }
  }
  // drobný pohyb v klidu a natočení za kurzorem, u hotové odpovědi se srovná
  const A = calm || L.m ? 0 : (1 - ease(seg(s, 3, 3.9))) * (1 - 0.7 * clamp(cam.x)); // zblízka by stejný pohyb byl moc velký
  p.ry += (Math.sin(now * 0.00068) * 1.9 + ptr.x * 5) * rad * A + (spin + spr.kick) * rad;
  p.rx += (Math.cos(now * 0.00052) * 1.1 - ptr.y * 3.4) * rad * A + spinX * rad * (s > 3 ? 1 - ease(seg(s, 3.3, 3.98)) : 1); // na zemi se telefon otáčí jen dokola
  p.y += Math.sin(now * 0.0009) * 3 * A;
  const eye = calm ? 0 : 0.36 * ease(seg(s, 1.7, 1.98)) * (1 - ease(seg(s, 2.02, 2.4))); // kamera klouže za čtenou zprávou
  if (eye > 0.001) { const n = rotation(p.rx, p.ry, p.rz), gy = L.m ? Math.min(0, gaze.y) * 0.8 : gaze.y; p.x -= (n[0] * gaze.x + n[1] * gy) * p.k * eye; p.y -= (n[3] * gaze.x + n[4] * gy) * p.k * eye; } // na mobilu nahoru nejede, je tam text
  p.press = spr.press * 2.7; yaw = p.ry;
  if (p.film) p.film.focus = p.f - (p.z || 0) - depth(p, p.film.at);
  p.ground = ease(seg(s, 3.3, 3.98)) * (1 - ease(seg(dive, 0, 0.16)));
  p.shadow = (1 - seg(dive, 0, 0.4)) * (1 - p.ground);
  p.night = seg(dive, 0.1, 0.6);
  p.sheen = 1 - seg(dive, 0, 0.3);
  const M = screenMatrix(p, L.vw, L.vh);
  const front = Math.cos(p.ry) * Math.cos(p.rx) > 0.04;
  screen.style.transform = M;
  screen.style.visibility = front && dive < 0.62 ? '' : 'hidden';
  if (!studio) { frame.style.transform = `${M} translate(-21px, -20px) scale(1.104, 1.046)`; frame.style.opacity = 1 - seg(dive, 0.02, 0.14); }

  // zprávy vystoupí z displeje, když je blynkr čte
  const e = calm ? 0 : ease(seg(s, 1.3, 1.98)) * (1 - ease(seg(s, 2.08, 2.8)));
  const out = e > 0.001;
  thr.classList.toggle('gone', out); app.classList.toggle('away', out); lift.classList.toggle('flat', e < 0.7);
  show($('pLift'), out || ntf.classList.contains('show') || now < ntfT);
  if (!$('pLift').classList.contains('off')) {
    lift.style.transform = M;
    // sklo displeje zrcadlí, co se nad ním vznáší: obraz zprávy leží stejně hluboko pod sklem, jak vysoko je zpráva nad ním
    const n = rotation(p.rx, p.ry, p.rz), to = [-p.x, -p.y, p.f - (p.z || 0)], [ex, ey, ez] = [0, 1, 2].map((c) => n[c] * to[0] + n[3 + c] * to[1] + n[6 + c] * to[2]);
    lifted.forEach((l) => {
      l.el.style.visibility = out ? '' : 'hidden';
      if (!out) { if (l.up) { l.up = false; l.src.style.transform = ''; } return; }
      l.up = true;
      l.p += (l.on - l.p) * (1 - Math.exp(-DT * 13));
      const q = ease(clamp(e * 1.55 - (lifted.length - 1 - l.k) * 0.06));
      const f = L.m ? 0 : Math.sin(now * 0.0011 + l.k * 0.55) * 3.5 * q;
      l.el.style.transform = `translate3d(${px(l.dx * q)}, ${px(f)}, ${px((l.z + l.p * 20) * q)})`;
      l.el.style.setProperty('--sh', q.toFixed(3));
      const high = (l.z + l.p * 20) * q; l.src.style.transform = `translate(${px(l.dx * q + high * ex / ez)}, ${px(f + high * ey / ez)})`;
    });
  }
  return { p, dive };
}

function drawWin(w, a, b, t, ca, cb) { // okno mezi dvěma výřezy a, b; fotka uvnitř mezi ca, cb
  const x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t), W = lerp(a.w, b.w, t), H = lerp(a.h, b.h, t), r = lerp(a.r || 0, b.r || 0, t);
  inset(w.el, x - W / 2, y - H / 2, L.vw - x - W / 2, L.vh - y - H / 2, lerp(a.rd, b.rd, t));
  w.el.style.transformOrigin = `${px(x)} ${px(y)}`;
  w.el.style.transform = r ? `rotate(${r.toFixed(3)}deg)` : '';
  w.cam.style.transform = `translate3d(${px(lerp(ca.x, cb.x, t))}, ${px(lerp(ca.y, cb.y, t))}, 0) scale(${lerp(ca.s, cb.s, t).toFixed(5)})`;
}
// kurzor hne kamerou: fotka jede s ním, slovo za auty proti němu
const sway = (c, k) => ({ x: c.x + ptr.x * k * L.vw * 0.0075, y: c.y + ptr.y * k * L.sh * 0.006, s: c.s });
const setW = (w, dx = 0, dy = 0) => { w.word.style.transform = `translate3d(${px(w.wx + dx)}, ${px(w.wy + dy)}, 0) translate(${w === winE ? '-50%' : '0'}, -100%)`; };

// co a kde kreslí plátno: telefon a slova vpředu, řada slov pod kartami, bílé studio pod chatem, válec se jmény vpředu
let stageNow = '', away = false;
/** Lampa nad studiem visí na laně: posouvání stránky ji rozhoupe, myš ji přitáhne a stíny, odlesky i světlo na stěně jdou s ní. */
const sun = { x: 0, y: 0, v: 0, p: 0, t: 0, at: 0, busy: false };
function swing() {
  const now = performance.now(), gone = (now - sun.t) / 1000, dt = Math.min(0.05, gone);
  if (calm || dt < 0.002) return;
  const speed = (scrollY - sun.at) / L.sh / gone;
  sun.t = now; sun.at = scrollY;
  sun.p += (clamp(speed * 0.13, -0.2, 0.2) - sun.p) * (1 - Math.exp(-dt * 6));
  const to = sun.p + (L.m ? 0 : ptr.x * 0.2);
  for (let k = 0; k < 5; k++) { sun.v += ((to - sun.x) * 14 - sun.v * 7.6) * dt / 5; sun.x += sun.v * dt / 5; }
  sun.y += (ptr.y * 0.14 - sun.y) * (1 - Math.exp(-dt * 4));
  sun.busy = Math.abs(to - sun.x) + Math.abs(sun.v) > 0.006;
}
/** Stín stojícího telefonu na podlaze: vrhá ho obrys telefonu, jako by to bylo další písmeno. */
const footing = (p) => { const w = Math.abs(Math.cos(p.ry)); return [{ ch: BODY.ch, on: 0, x: p.x - (BODY.w / 2) * p.k * w, s: Math.max(0, R.floor - p.y - (BODY.h / 2) * p.k), k: BODY.h * p.k * w, h: BODY.h * p.k, z: p.z || 0, fade: p.ground }]; };
function room(o) {
  swing();
  const r = { f: L.f, floor: R.floor, wall: R.wall, cove: R.cove, stand: R.zf, size: R.size, lit: 1, gloss: 1, aim: [-0.06 * L.vw, -0.2 * L.sh], ...o };
  return { ...r, sun: [sun.x + (r.lean || 0), sun.y], aim: [r.aim[0] - sun.x * 0.42 * L.vw, r.aim[1]] };
}
function talkStage() { out.length = 0; T.rows.forEach((row) => put(row)); marks(); studio.render(room({ white: 1, floor: T.floor, cove: T.cove, zoom: lerp(1.07, 1, ease(seg(s, 7.1, 8))), aim: [0, -0.16 * L.sh] }), out, null); }
function stage(now, ph) {
  if (!studio || away) return;
  const { vw, sh } = L, at = s < 4.97 ? 'phone' : s > 5.02 && s < 6.98 ? 'where' : s > 7.02 && s <= (L.m ? 8.62 : 8.03) ? 'talk' : s > (L.m ? 8.62 : 8.03) && s < 11.1 ? 'who' : '';
  live = []; out.length = 0;
  if (at !== stageNow) {
    show(canvas, !!at); canvas.classList.toggle('under', at === 'where' || at === 'talk');
    canvas.style.clipPath = canvas.style.opacity = '';
    stageNow = at;
  }
  if (L.m || at !== 'who' || s >= 8.96) T.frozen = false;
  else if (!T.frozen) { // bílé studio zůstane jako obraz, plátno už kreslí scénu uvnitř rostoucí tečky
    T.frozen = true;
    T.rows.forEach((row) => { if (row.cold) follow(row, 0, 0, now); });
    talkStage(); live = [];
    paper.width = canvas.width; paper.height = canvas.height; paper.getContext('2d').drawImage(canvas, 0, 0);
    out.length = 0; F.bub = dotBox();
  }
  show(paper, !L.m && at === 'who' && s < 8.96);
  if (at === 'phone' && ph) {
    const { p, dive } = ph, zoom = 1 + ease(seg(s, 4, 4.8)) * 1.6, n = rotation(p.rx, p.ry, p.rz);
    G.say.forEach((row, k) => { if (Math.abs(Math.min(s, 4) - k - 1) < 1.1) put(row); });
    studio.render(room({ wave: beam.frame(now), deep: lamp.deep, zoom, lit: lamp.x, cast: p.ground > 0.01 ? footing(p) : null, aim: [p.x * 0.7 - 0.08 * vw + ptr.x * vw * 0.14, -0.2 * sh + ptr.y * sh * 0.10], lamp: [p.x, p.y, 60 * L.U, (0.75 + 0.75 * lamp.glow) * (lamp.deep < 0.05 ? 1.7 : 1) * (1 - lamp.x) * (1 - dive), n[2], n[5], n[8]] }), out, p);
  } else if (at === 'where') { put(G.where); studio.render(room(), out, null); }
  else if (at === 'talk') talkStage();
  else if (at === 'who') {
    const e = L.m ? ease(seg(s, 8.62, 8.94)) : ease(seg(s, 8.04, 8.94));
    drawNames(ease(seg(e, L.m ? 0.12 : 0.25, L.m ? 0.92 : 0.8)));
    studio.render(room({ drum: [R.drum.y, R.drum.z, R.drum.r], glass: lensBox(), aim: [-0.1 * L.vw, 0], flat: [0, 0.7608, 0.9608, 1 - ease(seg(e, L.m ? 0 : 0.12, L.m ? 0.85 : 0.8))] }), out, null);
  }
}
let host = null;
function lend(box) { // plátno si půjčí scéna pod záběrem, bez `box` se vrátí domů
  if (!studio || host === (box || null)) return;
  if (box && !host && !L.m) { // než odejde, zůstane po něm na místě obraz válce se jmény
    S = s = read(); v = 0; draw(performance.now());
    paper.width = canvas.width; paper.height = canvas.height; paper.getContext('2d').drawImage(canvas, 0, 0);
    show(paper, true);
  }
  host = box || null; away = !!box;
  canvas.className = ''; canvas.style.clipPath = canvas.style.opacity = '';
  if (box) box.prepend(canvas); else { sWhom.before(canvas); show(paper, false); stageNow = ''; draw(performance.now()); }
}
function shoot(o, rows, p) { live = []; out.length = 0; rows.forEach((row) => put(row)); if (p?.ground > 0.01) o.cast = footing(p); studio.render(room(o), out, p); }
let sel = 0;
/** Které jméno je pod sklem, i se zlomkem cesty k dalšímu. */
const turned = () => (s < NAMES - 0.02 ? -3.4 * (1 - outC(seg(s, 8.3, NAMES))) : clamp((s - NAMES) / STEP, -0.45, people.length - 0.55));
// Skleněná čočka jako v iOS: stojí na místě, jména pod ní projíždějí a ona si od nich bere šířku. V rychlosti se sklo protáhne na výšku.
const lens = { w: 0, v: 0, k: 0, kv: 0, q: 0 };
function lensStep(dt) {
  sel = turned(); // s omezeným pohybem je snímek jediný, šířka se musí brát už z nového jména
  const n = people.length, on = s > 8.86 && s < 10.9 ? 1 : 0, at = clamp(sel, 0, n - 1), i = Math.min(n - 2, Math.floor(at)), w = lerp(G.names[i].wide, G.names[i + 1].wide, ease(at - i)) * R.en;
  if (calm || !lens.w) { lens.w = w; lens.k = calm ? on : 0; return; }
  lens.v += ((w - lens.w) * 300 - lens.v * 21) * dt; lens.w += lens.v * dt;
  lens.kv += ((on - lens.k) * 230 - lens.kv * 19) * dt; lens.k += lens.kv * dt;
  lens.q += (clamp(Math.abs(v) * 0.06, 0, 0.13) - lens.q) * Math.min(1, 12 * dt);
  busy ||= Math.abs(w - lens.w) > 0.2 || Math.abs(lens.v) > 2 || Math.abs(on - lens.k) > 0.002 || lens.q > 0.002;
}
function lensBox() {
  if (lens.k < 0.004) return null;
  const k = lerp(0.72, 1, lens.k), h = R.en * 1.34 * (1 + lens.q) * k, w = (lens.w + 0.84 * R.en) * (1 - lens.q * 0.4) * k;
  return { x: R.nx + lens.w / 2, y: R.ny, w, h, r: h / 2, k: clamp(lens.k), tilt: ptr.x * 0.5 + sun.x };
}
function drawNames(seen) { // jména jsou natřená na válci o odstín tmavší modrou; pod sklem zbělají
  const n = G.names.length, D = R.drum;
  G.names.forEach((row, i) => {
    const a = (((i - sel + n / 2) % n + n) % n - n / 2) * R.step, c = Math.cos(a), sn = Math.sin(a), up = ease(clamp(1 - Math.abs(a) / R.step * 1.35)), alpha = seen * (1 - ease(seg(Math.abs(a), ...R.fade)));
    row.list.forEach((l) => {
      if (alpha <= 0) return;
      l.on = 2; l.x = l.px; l.s = -a * D.r - (row.mid - l.hop * 0.7) * row.k; l.k = l.h = row.k; l.sy = 1 + l.q; l.sx = 1 - l.q * 0.3; l.ink = [1, 1, 1, 1 - up * (1 - clamp(lens.k))]; l.alpha = alpha;
      out.push(l);
    });
    const b = people[i], l0 = row.list[0], q = L.f / (L.f - D.z - c * D.r);
    if (!b) return;
    b.style.visibility = c > 0.5 ? '' : 'hidden';
    b.style.transform = `translate(${px(L.vw / 2 + (l0.px + l0.g.x0 * row.k) * q)}, ${px(L.vh / 2 + (D.y + sn * D.r) * q)}) translateY(-50%) scale(${(q / R.pf).toFixed(4)}, ${(q / R.pf * c).toFixed(4)})`;
  });
}

function draw(now) {
  const { vw, vh, sh } = L;
  sel = turned();
  const ph = drawPhone(now);
  const FULL = { x: vw / 2, y: vh / 2, w: vw, h: vh, rd: 0 };
  const CARD = (c) => ({ ...c, rd: 34 });

  // menu ustoupí rostoucímu telefonu a změní se na ostrůvek, jakmile fotka zaplní okno
  linksBox.style.opacity = 1 - seg(s, 4.01, 4.08);
  linksBox.classList.toggle('off', s > 4.08);
  body.classList.toggle('in', s > 4.64);

  // úvodní text a tlačítko „Drž“ u skutečného tlačítka na telefonu
  const hero = 1 - seg(s, 0.04, 0.34);
  show($('sHero'), hero > 0);
  $('sHero').style.opacity = hero;
  if (hero > 0 && ph) {
    const [x, y] = project(ph.p, { x: ACTION.x - 5, y: ACTION.y, z: 0 }, vw, vh), far = Math.max(0, x - 14 - project(ph.p, { x: ACTION.x, y: ACTION.y, z: -23 }, vw, vh)[0]);
    button.x = x; button.y = y;
    hold.style.setProperty('--far', px(far)); hold.style.transform = `translate(${px(x - F.holdW - far)}, ${px(y)})`; // zblízka je linka delší, ať štítek nezakrývá hranu telefonu
    hold.style.opacity = clamp(1 - Math.abs(spin) / 12) * (fly.on ? seg(fly.t, 2.5, 2.85) * (F.top ? seg(y, F.top[1] + 40, F.top[0]) : 1) : 1); // na mobilu až pod textem
  }

  stage(now, ph);
  if (!studio) {
    show($('giant'), s < 5);
    if (s < 5) words.forEach((w, k) => {
      const o = Math.min(s, 4) - (k + 1);
      w.style.visibility = Math.abs(o) < 1.02 ? '' : 'hidden';
      w.style.transform = `translateX(${px((L.m || !(k % 2) ? L.edge : vw - L.edge - F.words[k]) - o * (vw + F.words[k]))}) scale(${k === 3 ? 1 + ease(seg(s, 4, 4.8)) * 1.6 : 1})`;
    });
  }
  show($('sSteps'), s > 0.4 && s < 4.3);

  // průlet displejem na benzínku
  const inB = s > 3.98 && s < 6.98;
  show(winB.el, inB);
  if (inB) {
    if (s < 5 && ph) {
      const [cx, cy, w] = project(ph.p, { x: 0, y: 0, z: 25 }, vw, vh);
      const over = Math.abs(Math.sin(ph.p.ry)), hw = 201 * ph.p.k * w * (1 + 0.1 * over) + 1, hh = 437 * ph.p.k * w * (1 + 0.24 * over) + 1, e = ease(ph.dive), // natočený telefon: fotka přesahuje pod rámeček, ten ji ořízne sám
        z = lerp(1.42, 1, outC(ph.dive));
      inset(winB.el, cx - hw, cy - hh, vw - cx - hw, vh - cy - hh, 62 * ph.p.k * w * (1 - over));
      winB.el.style.transform = '';
      const c = sway(winB.full, e);
      winB.cam.style.transform = `translate3d(${px(vw / 2 + (c.x - vw / 2) * z)}, ${px(sh * 0.45 + (c.y - sh * 0.45) * z)}, 0) scale(${z.toFixed(5)})`;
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
    if (!studio) $('fanW').style.transform = `translateX(${px(vw * 0.03 - (s - 5.4) * vw * 0.62)})`;
    const put = (el, d, g, from) => {
      const c = F.cards[d + 2];
      el.style.transform = `translate3d(${px(lerp(from.x, c.x, g) - c.w / 2 + away)}, ${px(lerp(from.y, c.y, g) - c.h / 2)}, 0) rotate(${lerp(from.r, c.r, g).toFixed(3)}deg) scale(${lerp(from.s, 1, g).toFixed(4)})`;
    };
    const mid = F.cards[2], under = { x: mid.x, y: mid.y, r: 0, s: 0.94 };
    put($('c1'), -1, outC(seg(s, 5.5, 5.94)), under);
    put($('c0'), -2, outC(seg(s, 5.56, 6)), under);
    put($('c3'), 1, outC(seg(s, 5.42, 5.9)), { x: vw + mid.w, y: mid.y + sh * 0.1, r: 26, s: 1 });
    winB.sh.style.transform = `translate3d(${px(mid.x - mid.w / 2 + away)}, ${px(mid.y - mid.h / 2)}, 0)`;
    winB.sh.style.opacity = seg(s, 5.74, 5.9);
    if (s > 5.9) winB.el.style.transform = `translate3d(${px(away)}, 0, 0)`;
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
    winP.sh.style.transform = `translate3d(${px(from.x - c.w / 2)}, ${px(from.y - c.h / 2)}, 0) rotate(${from.r.toFixed(3)}deg)`;
    $('sWork').style.transform = up > 0 ? `translateY(${px(-up * vh)})` : '';
  }
  const benz = seg(s, 4.74, 4.96) * (1 - seg(s, 5.04, 5.2));
  show($('sBenz'), benz > 0); $('sBenz').style.opacity = benz;
  const work = seg(s, 6.74, 6.96);
  show($('sWork'), work > 0 && s < 8); $('sWork').style.opacity = work;

  // zní jako ty
  const inT = s > 7.02 && s < (L.m ? 8.64 : 8.96); // pak ho jména celý zakryjí
  show($('sTalk'), inT);
  if (inT) {
    const u = ease(seg(s, 7.1, 8)); talkIn.style.transform = u < 1 ? `translateY(${px((1 - u) * sh * 0.05)})` : '';
  }

  // modrá tečka vyroste přes celou obrazovku a uvnitř je válec se jmény
  const wh = $('sWhom');
  if (L.m) {
    const growing = s > 8.03 && s < 8.66;
    show(dotGrow, growing);
    if (growing) {
      if (s <= 8.06 || !F.bub) F.bub = studio ? dotBox() : { x: vw / 2 - 10, y: sh * 0.62, w: 20, h: 20, r: 10 };
      const g = ease(seg(s, 8.04, 8.62)), cx = F.bub.x + F.bub.r, cy = F.bub.y + F.bub.r;
      const r0 = Math.max(4, F.bub.r), r1 = Math.hypot(Math.max(cx, vw - cx), Math.max(cy, vh - cy)) + 16;
      const sc = lerp(r0, r1, g) / 50;
      dotGrow.style.transform = `translate3d(${px(cx - 50)}, ${px(cy - 50)}, 0) scale(${sc.toFixed(4)})`;
      dotGrow.style.opacity = s < 8.06 ? seg(s, 8.03, 8.06).toFixed(3) : s > 8.62 ? (1 - seg(s, 8.62, 8.66)).toFixed(3) : '1';
    }
    const inW = s >= 8.62 && s < 11.1;
    show(wh, inW);
    if (inW) {
      wh.style.opacity = seg(s, 8.62, 8.92);
      if (wh.style.clipPath) wh.style.clipPath = wh.style.height = '';
      if (canvas.style.clipPath) canvas.style.clipPath = '';
      const near = clamp(Math.round(sel), 0, people.length - 1);
      if (s > NAMES - 0.06 && near !== picked) pick(near);
      if (!studio) people.forEach((el, k) => { el.style.transform = `translateY(${px((k - sel) * F.row)}) translateY(-50%)`; el.style.opacity = 1 - seg(Math.abs(k - sel), 1.6, 2.8); });
    }
  } else {
    show(dotGrow, false);
    const inW = s > 8.03 && s < 11.1;
    show(wh, inW);
    if (inW) {
      const e = ease(seg(s, 8.04, 8.94)), b = F.bub;
      if (e < 1) {
        wh.style.height = px(vh);
        inset(wh, lerp(b.x, 0, e), lerp(b.y, 0, e), lerp(vw - b.x - b.w, 0, e), lerp(vh - b.y - b.h, 0, e), lerp(b.r, 0, seg(e, 0.7, 1)));
        canvas.style.clipPath = wh.style.clipPath; canvas.style.opacity = wh.style.opacity = seg(s, 8.03, 8.09);
      } else if (wh.style.clipPath) wh.style.clipPath = wh.style.opacity = wh.style.height = canvas.style.clipPath = canvas.style.opacity = '';
      const near = clamp(Math.round(sel), 0, people.length - 1);
      if (s > NAMES - 0.06 && near !== picked) pick(near);
      if (!studio) people.forEach((el, k) => { el.style.transform = `translateY(${px((k - sel) * F.row)}) translateY(-50%)`; el.style.opacity = 1 - seg(Math.abs(k - sel), 1.6, 2.8); });
    }
  }

  // mrknutí před závěrem
  if (!more) { const inE = s >= 11.1; show($('sEnd'), inE); if (inE) drawEnd(END - s, outC(seg(s, 11.1, END))); }
  if (!lidBusy) setLids(s < 10.66 ? 1 : s < 11.1 ? 1 - ease(seg(s, 10.66, 11.06)) : ease(seg(s, 11.14, 11.56)));
}

function drawEnd(rest, t) { // rest = kolik zbývá do konce (0 = konec), t = dojezd kamery
  const { vw, sh } = L, z = lerp(1.1, 1, t), c = sway(winE.full, 1);
  winE.cam.style.transform = `translate3d(${px(vw / 2 + (c.x - vw / 2) * z)}, ${px(sh * 0.4 + (c.y - sh * 0.4) * z)}, 0) scale(${z.toFixed(5)})`;
  setW(winE, rest * vw * 0.16 - ptr.x * vw * 0.013, -ptr.y * sh * 0.009);
}

// ---------- válec se jmény ----------
// Každému přijde odpověď s efektem z iMessage: Tomášovi hlasitě, Káje neviditelným inkoustem a ex ji dostane bouchnutím, až to s okolím cukne.
const kf = (offset, transform, more) => ({ offset, transform, ...more });
const FX = {
  loud: [[kf(0, 'scale(0.5)', { opacity: 0.2 }), kf(0.08, 'scale(0.8)', { opacity: 1 }), kf(0.24, 'scale(1.2) rotate(-2.4deg)'), kf(0.33, 'scale(1.2) rotate(2.4deg)'), kf(0.42, 'scale(1.19) rotate(-2deg)'), kf(0.51, 'scale(1.17) rotate(1.5deg)'), kf(0.6, 'scale(1.12) rotate(-0.7deg)'), kf(0.8, 'scale(0.985)'), kf(1, 'none')], 900],
  slam: [[kf(0, 'scale(4.2) rotate(-7deg)', { opacity: 0, easing: 'cubic-bezier(0.6, 0, 0.95, 0.5)' }), kf(0.1, 'scale(3.9) rotate(-6.6deg)', { opacity: 1, easing: 'cubic-bezier(0.7, 0, 1, 0.6)' }), kf(0.34, 'scale(0.9)', { easing: 'ease-out' }), kf(0.5, 'scale(1.06)', { easing: 'ease-in-out' }), kf(0.7, 'scale(0.985)', { easing: 'ease-in-out' }), kf(1, 'none')], 680],
};
const HIT = 230; // za jak dlouho bublina pro ex dopadne
function shock(q, row) { // náraz: otázka nad ní odskočí a jméno pod sklem taky
  q.animate([{ transform: 'none' }, { transform: 'translate(-0.16em, -0.3em) rotate(-2.6deg)', offset: 0.16, easing: 'ease-in-out' }, { transform: 'translate(0.04em, 0.07em) rotate(0.9deg)', offset: 0.45, easing: 'ease-in-out' }, { transform: 'translateY(-0.02em) rotate(-0.3deg)', offset: 0.7 }, { transform: 'none' }], { duration: 640, easing: 'cubic-bezier(0.1, 0.8, 0.3, 1)' });
  if (studio) wave(row, L.m ? L.vw / 2 : L.vw * 0.56, 2.5);
}
function ink(box, text) { // prášek jiskří přes schovaný text a po chvíli se rozletí
  const w = box.clientWidth, h = box.clientHeight, d = Math.min(2, devicePixelRatio || 1), c = document.createElement('canvas'), g = c.getContext('2d');
  c.className = 'ink'; c.setAttribute('aria-hidden', 'true'); c.width = w * d; c.height = h * d; g.scale(d, d); g.fillStyle = '#fff';
  if (g.roundRect) { g.roundRect(0, 0, w, h, parseFloat(getComputedStyle(box).borderTopLeftRadius)); g.clip(); } // ořez přímo v kresbě, ať nezáleží na tom, jak prohlížeč zaobluje plátno, které se zvětšuje
  box.append(c); text.style.opacity = 0;
  const dots = Array.from({ length: Math.min(2600, Math.round(w * h / 11)) }, () => ({ x: Math.random() * w, y: Math.random() * h, vx: Math.random() * 14 - 7, vy: Math.random() * 14 - 7, p: Math.random() * 6.3, f: 3 + Math.random() * 7, r: 0.8 + Math.random() * 0.9 }));
  const t0 = performance.now(); let was = t0;
  requestAnimationFrame(function tick(now) {
    if (!c.isConnected) return;
    if (sWhom.classList.contains('off')) { c.remove(); text.style.opacity = ''; return; }
    const t = now - t0, dt = Math.min(0.034, (now - was) / 1000), out = clamp((t - 950) / 520); was = now;
    if (out > 0) text.style.opacity = ease(clamp(out * 1.5));
    if (out >= 1) { c.remove(); return; }
    g.globalAlpha = 1; g.clearRect(0, 0, w, h);
    for (const o of dots) {
      const k = 1 + out * 26; o.x += (o.vx + (o.x - w / 2) * out * 1.6) * dt * k / (1 + out * 9); o.y += (o.vy + (o.y - h / 2) * out * 1.6) * dt * k / (1 + out * 9);
      g.globalAlpha = (0.5 + 0.5 * Math.sin(o.p + t * 0.001 * o.f)) * (1 - out) * Math.min(1, t / 90); if (g.globalAlpha > 0.02) g.fillRect(o.x, o.y, o.r, o.r);
    }
    requestAnimationFrame(tick);
  });
}
let picked = 0, hitT = 0;
function pick(n, first) {
  if (!first && n !== picked && settled && isSettled()) sfx.tick();
  picked = n;
  people.forEach((el, k) => el.setAttribute('aria-pressed', String(k === n)));
  clearTimeout(hitT); [...duo.children].forEach((e) => e.getAnimations().forEach((x) => { if (!x.transitionProperty) x.cancel(); }));
  const text = document.createElement('span'); text.textContent = people[n].dataset.r; duoR.replaceChildren(text);
  if (calm || first) return;
  const fx = people[n].dataset.fx;
  duoR.style.transformOrigin = FX[fx] ? '100% 60%' : ''; // mimo klíčové snímky, ať animace běží na grafické kartě
  if (FX[fx]) {
    duoR.animate(FX[fx][0], { duration: FX[fx][1] });
    if (fx === 'slam') { hitT = setTimeout(() => shock(duo.children[0], G.names[n]), HIT); return; }
    if (studio) wave(G.names[n], 0, 1.3);
    return;
  }
  if (fx === 'ink') ink(duoR, text);
  duoR.animate([{ transform: 'scale(0.55)', opacity: 0.2 }, { opacity: 1, offset: 0.14 }, { transform: 'none', opacity: 1 }], { duration: 614, easing: curve('--pop') });
  if (studio) wave(G.names[n], 0, 1.3);
}
people.forEach((el, k) => el.addEventListener('click', () => go(NAMES + k * STEP)));
sWhom.addEventListener('click', (e) => { // i na opakovaná jména nad a pod vybraným
  if (!studio || e.target.closest('button, .duo, .whom-head')) return;
  const by = Math.round(Math.asin(clamp((e.clientY - L.vh / 2) / L.f * (L.f - R.drum.z - R.drum.r) / R.drum.r - R.drum.y / R.drum.r, -1, 1)) / R.step), n = people.length;
  if (by) go(NAMES + (((picked + by) % n + n) % n) * STEP);
});

// ---------- telefon: co se na něm děje ----------
let tok = 0, ntfT = 0; // každá nová akce zneplatní tu rozjetou
const alive = () => { const my = ++tok; return () => my === tok; };
function clean() {
  spr.to = 0;
  island.classList.remove('busy', 'done');
  thr.classList.remove('read'); thr.style.transform = ''; lift.classList.remove('read');
  gaze.tx = gaze.ty = 0;
  lifted.forEach((l) => { l.on = 0; l.el.classList.remove('now'); l.src.classList.remove('now'); l.note?.classList.remove('show'); });
  hideNtf(); paste.classList.remove('show', 'tap'); flash.classList.remove('fire');
  screen.querySelector('.shot')?.remove();
}
function hideNtf() { if (ntf.classList.contains('show')) { ntf.classList.remove('show'); ntfT = performance.now() + 340; } }
function snap(from = app, light = flash, before = st) { // záblesk a snímek, který se zmenší do rohu
  if (light) { light.classList.remove('fire'); void light.offsetWidth; light.classList.add('fire'); }
  if (settled && (held || from !== app)) sfx.shutter();
  if (calm) return;
  const t = from.cloneNode(true);
  t.removeAttribute('id'); t.removeAttribute('style'); t.className = 'shot';
  t.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  t.querySelector('.paste')?.remove();
  before.before(t);
  setTimeout(() => t.remove(), 2000);
}
let pulseT = 0;
function pulse() { if (calm) return; hold.classList.remove('pulse'); void hold.offsetWidth; hold.classList.add('pulse'); clearTimeout(pulseT); pulseT = setTimeout(() => hold.classList.remove('pulse'), 900); }
async function beatPress(ok) {
  spr.to = 1; wake();
  if (s < 0.5) pulse();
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
  ntf.style.setProperty('--nx', px(-Math.tan(yaw) * (L.m ? 62 : 150)));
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
  const h = field.offsetHeight; field.textContent = chat.r; send.classList.add('ready');
  thr.style.transform = `translateY(${h - field.offsetHeight}px)`; // pole narostlo, chat se posune nad něj jako v iMessage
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
  field.replaceChildren(blank()); send.classList.remove('ready', 'tap'); thr.style.transform = '';
  const mine = bubble('me', text, ' g last'), dl = Object.assign(document.createElement('p'), { className: 'dlv', textContent: 'Doručeno' });
  thr.append(mine, dl);
  if (calm) return;
  y0.forEach(([el, y]) => { const d = y - el.offsetTop; if (Math.abs(d) > 0.5) el.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 572, easing: curve('--spring') }); });
  const [x, , w] = box(mine);
  mine.animate([{ transform: `translate(${66 - x}px, ${thr.offsetTop + thr.clientHeight - mine.offsetTop - thr.offsetTop + 6}px) scale(${Math.min(1, 270 / w).toFixed(3)}, 0.96)`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], { duration: 572, easing: curve('--spring') });
  dl.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], { duration: 900 });
}

let turn = 0, fresh = false, dawning = false, curtain = null; // curtain: displej pro první záběr je namalovaný a oči se otevírají
/** Namaluje displej pro záběry zblízka. Poslední zpráva je zvlášť, aby mohla přijít až za jízdy. */
async function develop() {
  const at = (el) => [el.offsetLeft + el.offsetWidth / 2 - 201, thr.offsetTop + el.offsetTop + el.offsetHeight / 2 - 437, 22.5], e = thr.lastElementChild, f = e.previousElementSibling;
  Object.assign(fly, { on: true, t: 0, e: 0, ve: 0, came: false, wake: 0, flash: 0, held: true, msgs: [at(f), at(e)], gap: e.offsetTop + e.offsetHeight - f.offsetTop - f.offsetHeight });
  route();
  const m = await measure(screen, () => { if (studio.ready) hang(); }), n = m.list.length - 1, a = m.list[n - 1], b = m.list[n], [k, big] = L.m ? [3, 7] : [4, 10];
  const y = a.y - 74, box = { x: b.x - 9, y: b.y - 2, w: b.w + 12, h: b.h + 4 };
  const hang = () => studio.show({ all: m.paint({ x: 0, y: 0, w: 402, h: 874 }, k, { skip: n }), tile: [m.paint({ x: 0, y, w: 402, h: 212 }, big, { skip: n }), 0, y, 402, 212], pop: [m.paint(box, big, { only: n }), box.x, box.y, box.w, box.h] });
  if (fly.on) hang();
}
async function answer(ok, close) { // tlačítko je dole: světlo, snímek a za chvilku odpověď
  cam.to = 0; flood(); island.classList.add('busy');
  if (close) { fly.flash = 0.92; setTimeout(() => { if (ok()) snap(app, null); }, 330); } else snap(); // zblízka blikne displej ve studiu, snímek se zmenšuje, až je vidět celý telefon
  await sleep(300); if (!ok()) return;
  spr.to = 0; wake();
  await sleep(120); if (!ok()) return;
  if (!(await beatReply(ok))) return;
  await sleep(2700); if (!ok()) return;
  if (!(await beatPaste(ok))) return;
  await sleep(2400); if (!ok()) return;
  turn = (turn + 1) % chats.length;
  heroLoop(700);
}
/** Kamera je zpátky: displej má zase stránka, obrazy pro záběry zblízka už nejsou potřeba. */
function land() { Object.assign(fly, { on: false, keys: null, flash: 0 }); studio.show(null); }
/** Úvod: kamera stojí potmě u akčního tlačítka. Tlačítko se zmáčkne, od něj se rozsvítí studio, kamera odjede na celý telefon a odpověď vyskočí ven. */
async function dawn() {
  const ok = alive();
  dawning = true; clean(); lights(false, true);
  const till = async (t) => { while (ok() && fly.on && fly.t < t) await sleep(16); };
  await curtain;
  if (ok() && studio.ready) {
    fly.held = false; wake();
    await till(0.95); if (ok()) { fly.came = true; lamp.glow = 1; spr.vk += 8; } // telefon zavibruje
    await till(2.86);
  } else if (ok()) { land(); while (ok() && lidBusy) await sleep(40); if (ok()) { lamp.glow = 1; wake(); await sleep(760); } } // displej se namalovat nepodařilo, začne se rovnou u tlačítka
  if (ok()) { spr.to = 1; wake(); await sleep(130); }
  if (ok()) await answer(ok, fly.on);
  dawning = false;
}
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
  1: async (ok) => { await sleep(80); if (!ok()) return; if (studio) squeeze(G.say[0], L.vw, -0.34); await beatPress(ok); if (studio) squeeze(G.say[0], L.vw, 0); },
  2: async (ok) => { // jednou projde celý chat a u tří věcí si udělá poznámku
    island.classList.add('busy');
    await sleep(160); if (!ok()) return;
    lift.classList.add('read');
    for (const l of lifted) {
      l.on = 1; l.el.classList.add('now'); l.src.classList.add('now'); gaze.tx = l.x; gaze.ty = l.y; lamp.glow = 1; wake();
      await sleep(l.k ? 230 : 320); if (!ok()) return;
      if (l.note) { l.note.classList.add('show'); await sleep(560); if (!ok()) return; }
      l.on = 0; l.el.classList.remove('now'); l.src.classList.remove('now'); wake();
    }
    gaze.tx = gaze.ty = 0; lift.classList.remove('read');
  },
  3: async (ok) => { island.classList.add('busy'); await sleep(140); if (ok() && await beatReply(ok)) { lights(true); wave(G.say[2], L.vw, 1.9); } },
  4: async (ok) => { await sleep(100); if (ok() && await beatPaste(ok)) wave(G.say[3], L.vw / 2, 2.1); },
};
function play(n) {
  if (!fresh) cam.to = 0;
  if (n === 0) { turn = 0; if (fresh) { fresh = false; dawn(); return; } lights(true); heroLoop(700); return; }
  const ok = alive();
  clean(); load(chat); buildLift(); // pokračuje chat, který zrovna běžel v úvodu
  lights(n !== 2 && n !== 3);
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
const talkIn = $('talkIn');

// odpověď je hotová: auta na fotce dvakrát bliknou světly
function blink(el) {
  if (calm) return;
  el.classList.remove('blink'); void el.offsetWidth; el.classList.add('blink');
}
document.addEventListener('animationend', (e) => { if (e.animationName === 'blink') e.target.closest('.blink')?.classList.remove('blink'); });
const drops = async (id, win, ok) => {
  const d = $(id);
  await sleep(60); if (!ok()) return false;
  d.classList.add('s1');
  await sleep(520); if (!ok()) return false;
  if (!(await islandWork(600)) || !ok()) return false;
  d.classList.add('s2');
  await sleep(330); if (!ok()) return false;
  blink(win);
  return true;
};
// „kde jsi?“ se ve dvě ráno ptá každý
const ASKS = [
  ['Tomáš', 'kde jsi? pizza stydne', 'jsem na benzínce, za 20\u00A0min jsem u\u00A0vás'],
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
  { at: 5, dark: 1, bg: '#000', name: 'Benzínka, 2:14', on: askAll, off: () => { $('drop1').classList.remove('s1', 's2'); idleIsland(); } },
  { at: 6, name: 'Kdekoliv', on: async (ok) => { for (const id of ['c0', 'c1', 'c3']) { await sleep(130); if (!ok()) return; $(id).classList.add('told'); } await sleep(520); if (ok()) blink(winB.el); await sleep(300); if (ok()) blink(winP.el); }, off: () => ['c0', 'c1', 'c3'].forEach((id) => $(id).classList.remove('told')) },
  { at: 7, dark: 1, bg: '#101215', name: 'Práce, 10:24', on: (ok) => drops('drop2', winP.el, ok), off: () => { $('drop2').classList.remove('s1', 's2'); idleIsland(); } },
  { at: 8, bg: '#F4F9FC', name: 'Jako ty', on: async (ok) => { if (!studio) return; whole(); await sleep(320); if (ok()) shed(); }, off: () => { if (studio) whole(); } },
  { at: 9, to: 10.6, name: 'Máma, šéf i ex',
    on: async (ok) => { const [q, a] = duo.children; q.classList.add('up'); await sleep(220); if (ok()) a.classList.add('up'); }, off: () => [...duo.children].forEach((b) => b.classList.remove('up')) },
];
if (!more) scenes.push({ at: END, dark: 1, bg: '#000', name: '5 odpovědí zdarma', on: async (ok) => { await sleep(900); if (ok()) blink(winE.el); } });
let cur = -1, played = -1, sceneTok = 0;
let touchDown = false, lastScroll = 0, settleTimer = 0;
const isSettled = () => !touchDown && (performance.now() - lastScroll >= (L.m ? 95 : 40));
const links = [...linksBox.children], meta = document.querySelector('meta[name=theme-color]');
function measureIsland() { // šířka ostrůvku podle textu
  const w = islT.firstElementChild;
  w.style.display = 'inline-block';
  const tw = w.offsetWidth + 1; w.style.display = ''; // ne getBoundingClientRect: ostrůvek může být zrovna zmenšený
  isl.style.setProperty('--iw', px(44 + tw + 38 + isl.querySelector('.isl-go').offsetWidth + 16));
}
const label = (t) => { if (islT.firstElementChild.textContent !== t) { islT.firstElementChild.textContent = t; measureIsland(); } };
const tint = (a) => { html.style.backgroundColor = a?.bg || ''; meta.content = a?.bg || '#00C2F5'; };
function stopScene() {
  if (cur >= 0 && scenes[cur]?.off) scenes[cur].off();
  tok++; sceneTok++; clean(); played = -1;
}
function syncScene(n) {
  const a = scenes[n];
  stopScene();
  cur = n;
  body.classList.toggle('dark', !!a.dark);
  if (!film.over) tint(a); // pod záběrem si text ostrůvku a barvu řídí uvod.js
  links.forEach((l) => l.classList.toggle('on', a.at >= 1 && a.at <= 4 && l.hash === '#jak'));
  if (a.name && !film.over) label(a.name);
  caps.forEach((c, k) => c.classList.toggle('now', k === a.at - 1));
  if (a.at <= 4) {
    if (a.at === 2) buildLift();
    if (!(fresh && a.at === 0)) lights(a.at !== 2 && a.at !== 3);
  } else if (!lamp.to) lights(true);
}
function tryPlayScene() {
  if (!booted || (lidBusy && !fresh) || away || cur < 0 || played === cur || !isSettled()) return;
  const a = scenes[cur];
  const near = s < a.at ? a.at - s : Math.max(0, s - (a.to || a.at));
  const ready = (fresh && cur === 0) || (near < (L.m ? 0.14 : 0.22) && Math.abs(v) < 0.35);
  if (!ready) return;
  played = cur;
  const my = ++sceneTok, ok = () => my === sceneTok;
  if (a.at <= 4) play(a.at);
  if (a.on) a.on(ok);
  wake();
}
function scheduleSettle() {
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => { tryPlayScene(); film.onSettle?.(); }, L.m ? 110 : 50);
}

// ---------- čas a smyčka ----------
let raf = 0, last = 0, touch = false, prevS = 0;
const read = () => clamp(scrollY / L.sh, 0, END);
function step(dt) {
  for (const a of ['x', 'y']) { gaze[`v${a}`] += ((gaze[`t${a}`] - gaze[a]) * 11 - gaze[`v${a}`] * 6.6) * dt; gaze[a] += gaze[`v${a}`] * dt; }
  if (L.m) {
    s = S;
  } else {
    // kamera má hmotnost: kriticky tlumená pružina
    const w = touch ? 22 : 13, d = s - S, e = Math.exp(-w * dt), c = v + w * d;
    s = S + (d + c * dt) * e; v = (v - w * c * dt) * e;
    if (calm || (Math.abs(s - S) < 0.0004 && Math.abs(v) < 0.002)) { s = S; v = 0; }
  }
  // tlačítko a odskok telefonu
  const pr = spr.to ? 900 : 620, dr = spr.to ? 44 : 30;
  spr.vp += ((spr.to - spr.press) * pr - spr.vp * dr) * dt; spr.press += spr.vp * dt;
  spr.vk += (-spr.kick * 190 - spr.vk * 13 + (spr.to - spr.press) * 260) * dt; spr.kick += spr.vk * dt;
  if (drag.on && drag.lock === 1) {
    // přímá kontrola uživatele při tažení
  } else if (performance.now() < drag.holdUntil && s < 0.12) {
    spin += spinV * dt; spinV *= Math.exp(-3.2 * dt);
    spinX += spinXV * dt; spinXV *= Math.exp(-4.5 * dt);
    spinX = clamp(spinX, -24, 24);
    const tick = Math.round(spin / 45);
    if (tick !== drag.lastTick) { drag.lastTick = tick; if (Math.abs(spinV) > 25) sfx.tick(); }
  } else if (spin || spinV || spinX || spinXV) {
    if (Math.abs(spin) > 180) spin = ((spin + 180) % 360 + 360) % 360 - 180;
    spinV += (-spin * 34 - spinV * 9.4) * dt; spin += spinV * dt;
    spinXV += (-spinX * 36 - spinXV * 9.8) * dt; spinX += spinXV * dt;
    if (Math.abs(spin) < 0.02 && Math.abs(spinV) < 0.1) { spin = 0; spinV = 0; }
    if (Math.abs(spinX) < 0.02 && Math.abs(spinXV) < 0.1) { spinX = 0; spinXV = 0; }
  }
  const kc = cam.to > cam.x ? 16 : 27; cam.v += ((cam.to - cam.x) * kc - cam.v * 2 * Math.sqrt(kc)) * dt; cam.x += cam.v * dt; // kriticky tlumená: dojede a nepřekmitne
  if (fly.on && !fly.held) {
    fly.t += dt; fly.wake = Math.min(1, fly.wake + dt * 4);
    if (fly.came) { fly.ve += ((1 - fly.e) * 210 - fly.ve * 21) * dt; fly.e += fly.ve * dt; } // zpráva naskočí na pružině a ostatní odsune nahoru
  }
  if (fly.on && s > 0.42) { cam.x = cam.to = cam.v = 0; land(); } // odscrollováno: zblízka už není nic vidět, let končí
  else if (fly.on && !cam.to && cam.x < 0.002) land();
  fly.flash = Math.max(0, fly.flash - dt * 2.2);
  ptr.x += (ptr.tx - ptr.x) * Math.min(1, dt * 5); ptr.y += (ptr.ty - ptr.y) * Math.min(1, dt * 5);
  lamp.glow *= Math.exp(-dt * 4.5);
  if (calm) { lamp.x = lamp.to; lamp.v = 0; } else { lamp.v += ((lamp.to - lamp.x) * 110 - lamp.v * 19) * dt; lamp.x += lamp.v * dt; }
  if (!studio) return;
  busy = Math.abs(lamp.to - lamp.x) + Math.abs(lamp.v) > 0.004 || (fly.on && !fly.held) || Math.abs(gaze.tx - gaze.x) + Math.abs(gaze.ty - gaze.y) > 0.4;
  const go = (row, on, shift) => { if (on) follow(row, shift, dt, last); else row.cold = true; busy ||= on && row.busy; };
  G.say.forEach((row, k) => { const o = Math.min(s, 4) - k - 1; go(row, Math.abs(o) < 1.12, -o * row.go); });
  go(G.where, s > 4.9 && s < 7.1, G.whereAt - (s - 6) * L.vw * 0.62 / G.where.p);
  T.rows.forEach((row) => go(row, s > 6.9 && s < 8.96, 0));
  if (s > 6.9 && s < 8.64) { fall(dt, last); busy ||= T.busy; }
  G.names.forEach((row) => go(row, s > 8 && s < 11.2, 0));
  if (s > 8 && s < 11.2) lensStep(dt); else lens.k = lens.w = 0;
}
let busy = false, rest = false;
let spinV = 0;
function loop(now) {
  raf = 0;
  const gap = now - last, dt = Math.min(0.034, gap / 1000 || 0.016);
  last = now; DT = dt;
  pace(gap); swing();
  if (L.m) {
    v = (S - prevS) / Math.max(dt, 0.008);
    prevS = S;
  }
  // pružiny počítat po malých krocích, ať jsou stabilní i při 30 snímcích
  const n = Math.ceil(dt / 0.009);
  for (let k = 0; k < n; k++) step(dt / n);
  // v klidu se telefon jen zlehka vznáší, na to stačí každý druhý snímek
  const still = !busy && !beam.on && !sun.busy && Math.abs(cam.to - cam.x) < 0.0006 && s === S && Math.abs(v) < 0.01 && !spin && !spinX && !drag.on && Math.abs(spinV) < 0.1 && Math.abs(spinXV) < 0.1 && performance.now() >= drag.holdUntil && !spr.to && Math.abs(spr.vp) < 0.01 && Math.abs(spr.kick) < 0.02 && now >= ntfT && Math.abs(ptr.tx - ptr.x) + Math.abs(ptr.ty - ptr.y) < 0.004 && !lifted.some((l) => Math.abs(l.on - l.p) > 0.01);
  if (L.m && Math.abs(v) >= 0.01 && S === prevS) v = 0;
  rest = !calm && !L.m && still && !rest; // s omezeným pohybem je snímek často jediný, ten se musí nakreslit
  if (!away) detail(still, () => { if (!raf && !away) { crisp(); draw(performance.now()); } });
  if (!rest) draw(now);
  // která scéna je na řadě: synchronně změníme jen stav, animace se spustí až po usazení scrollu
  let best = 0;
  scenes.forEach((a, k) => { const d = s < a.at ? a.at - s : Math.max(0, s - (a.to || a.at)); const db = s < scenes[best].at ? scenes[best].at - s : Math.max(0, s - (scenes[best].to || scenes[best].at)); if (d < db) best = k; });
  const near = s < scenes[best].at ? scenes[best].at - s : Math.max(0, s - (scenes[best].to || scenes[best].at));
  if (best !== cur) syncScene(best);
  else if (played === cur && near > 0.35) stopScene();
  tryPlayScene();
  if (!still || (!L.m && s < 4.96)) run();
}
function run() { if (booted && !raf && !document.hidden) { if (performance.now() - last > 120) last = performance.now() - 16; raf = requestAnimationFrame(loop); } }
function wake() { rest = false; run(); }
// než návštěvník sám pohne stránkou, vrací prohlížeč jen uloženou polohu: tam se skočí, film se nepřehrává
let settled = false;
const settle = () => { settled = true; };
addEventListener('load', () => setTimeout(settle, 700));
['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((ev) => addEventListener(ev, settle, { passive: true, once: true }));
addEventListener('scroll', () => { lastScroll = performance.now(); S = read(); if (!settled || L.m) { s = S; } wake(); scheduleSettle(); }, { passive: true });
document.addEventListener('visibilitychange', wake);
canvas.addEventListener('webglcontextrestored', wake); // telefon na pozadí grafiku občas zahodí; jakmile ji vrátí, obraz se nakreslí znovu
let lastTouchX = 0, lastTouchY = 0, lastTouchT = 0;
addEventListener('touchstart', (e) => {
  touch = true; touchDown = true; clearTimeout(settleTimer);
  if (e.touches.length === 1) {
    const t = e.touches[0];
    lastTouchX = t.clientX; lastTouchY = t.clientY; lastTouchT = e.timeStamp;
    if (!e.target.closest('a, button, header, .isl') && inHeroPhone(t.clientX, t.clientY)) {
      Object.assign(drag, { on: true, lock: 0, x: t.clientX, y: t.clientY, lx: t.clientX, ly: t.clientY, lt: e.timeStamp, holdUntil: 0, lastTick: Math.round(spin / 45) });
    }
    poke(t.clientX, t.clientY); kick(t.clientX, t.clientY, 0, 0);
  }
}, { passive: true });
addEventListener('touchmove', (e) => {
  if (drag.on && e.touches.length === 1) {
    const t = e.touches[0];
    if (drag.lock === 0) {
      const tx = t.clientX - drag.x, ty = t.clientY - drag.y;
      if (Math.hypot(tx, ty) < 9) return;
      if (Math.abs(tx) > Math.abs(ty) * 1.35) { drag.lock = 1; spinV = 0; }
      else { drag.on = false; drag.lock = -1; return; }
    }
    if (drag.lock === 1) {
      const dx = t.clientX - drag.lx, dt = Math.max(8, e.timeStamp - drag.lt) / 1000;
      spin += dx * 0.58;
      spinV = lerp(spinV, clamp((dx * 0.58) / dt, -760, 760), 0.45);
      const tick = Math.round(spin / 45);
      if (tick !== drag.lastTick) { drag.lastTick = tick; sfx.tick(); }
      drag.lx = t.clientX; drag.lt = e.timeStamp;
      wake();
    }
  }
}, { passive: true }); // vodorovný tah patří stránce díky touch-action, takže posouvání na nic nečeká
addEventListener('touchmove', (e) => {
  if (s <= 7.9 || s >= 8.15 || e.touches.length !== 1) return;
  const t = e.touches[0], dt = Math.max(8, e.timeStamp - lastTouchT) / 1000;
  kick(t.clientX, t.clientY, (t.clientX - lastTouchX) / dt, (t.clientY - lastTouchY) / dt);
  lastTouchX = t.clientX; lastTouchY = t.clientY; lastTouchT = e.timeStamp;
}, { passive: true });
const endTouchDrag = () => {
  if (drag.on) {
    if (drag.lock === 1) { drag.holdUntil = performance.now() + 1400; wake(); }
    drag.on = false; drag.lock = 0;
  }
  touchDown = false; scheduleSettle();
};
addEventListener('touchend', endTouchDrag, { passive: true });
addEventListener('touchcancel', endTouchDrag, { passive: true });
addEventListener('wheel', () => { touch = false; }, { passive: true });
addEventListener('keydown', () => { touch = false; });
addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch' || e.button || e.target.closest('a, button, header, .isl, .hero-copy') || !inHeroPhone(e.clientX, e.clientY)) return;
  e.preventDefault();
  Object.assign(drag, { on: true, lock: 1, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, lt: e.timeStamp, holdUntil: 0, lastTick: Math.round(spin / 45) });
  spinV = spinXV = 0;
  body.classList.add('spinning');
  wake();
});
const endPtrDrag = () => {
  if (!drag.on || drag.lock !== 1 || !body.classList.contains('spinning')) return;
  drag.on = false; drag.lock = 0;
  body.classList.remove('spinning');
  drag.holdUntil = performance.now() + (Math.abs(spin) > 30 || Math.abs(spinV) > 70 ? 1500 : 120);
  wake();
};
addEventListener('pointerup', endPtrDrag);
addEventListener('pointercancel', endPtrDrag);
if (matchMedia('(hover: hover)').matches) addEventListener('pointermove', (e) => {
  if (drag.on && drag.lock === 1 && e.pointerType !== 'touch') {
    const dx = e.clientX - drag.lx, dy = e.clientY - drag.ly, dt = Math.max(8, e.timeStamp - drag.lt) / 1000;
    spin += dx * 0.45;
    spinX = clamp(spinX - dy * 0.18, -24, 24);
    spinV = lerp(spinV, clamp((dx * 0.45) / dt, -720, 720), 0.45);
    spinXV = lerp(spinXV, clamp((-dy * 0.18) / dt, -240, 240), 0.45);
    const tick = Math.round(spin / 45);
    if (tick !== drag.lastTick) { drag.lastTick = tick; sfx.tick(); }
    drag.lx = e.clientX; drag.ly = e.clientY; drag.lt = e.timeStamp;
    wake();
    return;
  }
  if (!drag.on) body.classList.toggle('can-spin', !L.m && s < 0.25 && !away && !e.target.closest('a, button, header, .isl, .hero-copy') && inHeroPhone(e.clientX, e.clientY));
  const dt = Math.max(8, e.timeStamp - ptr.t) / 1000, vx = (e.clientX - ptr.cx) / dt, vy = (e.clientY - ptr.cy) / dt;
  ptr.t = e.timeStamp; ptr.cx = e.clientX; ptr.cy = e.clientY;
  ptr.tx = (e.clientX / innerWidth) * 2 - 1; ptr.ty = (e.clientY / innerHeight) * 2 - 1;
  poke(e.clientX, e.clientY); kick(e.clientX, e.clientY, vx, vy);
  if (!calm && !away && (scenes[cur]?.dark || s > 8.9)) wake();
}, { passive: true });
for (const id of ['c0', 'c1', 'c3']) $(id)?.addEventListener('pointerenter', (e) => { if (e.currentTarget.classList.contains('told') && settled) sfx.tick(); });
let rz = 0;
// Safari se při změně rozměrů drží zastávky, na které zrovna stojí. Proto se přitahování na chvíli vypne a pak znovu vybere tu nejbližší.
let snapT = 0;
const topOf = (to) => (typeof to === 'number' ? to * L.sh : to.getBoundingClientRect().top + scrollY);
function place(to) { // čas záběru, nebo prvek pod ním
  html.classList.add('jump');
  scrollTo({ top: topOf(to), behavior: 'instant' });
  S = s = read(); v = 0;
  let best = 0;
  scenes.forEach((a, k) => { const d = s < a.at ? a.at - s : Math.max(0, s - (a.to || a.at)); const db = s < scenes[best].at ? scenes[best].at - s : Math.max(0, s - (scenes[best].to || scenes[best].at)); if (d < db) best = k; });
  if (best !== cur) syncScene(best);
  film.syncOver?.();
  cancelAnimationFrame(snapT);
  snapT = requestAnimationFrame(() => { snapT = requestAnimationFrame(() => { html.classList.remove('jump'); }); });
}
function relayout() {
  if (!booted) return;
  const at = S, under = more ? scrollY - END * L.sh : 0, held = film.held?.(); // kdo čte obsah pod záběrem, zůstane, kde je; místo se musí vzít dřív, než se stránka přepočítá
  html.classList.add('jump');
  layout();
  if (under > 1) { place(END); if (!film.spot?.(held)) scrollTo({ top: END * L.sh + under, behavior: 'instant' }); } else place(at);
  measureIsland();
  film.after?.();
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
  const top = topOf(at);
  if (calm) { scrollTo({ top, behavior: 'instant' }); return; }
  if (Math.abs(top - scrollY) < 1.3 * L.sh) { touch = false; scrollTo({ top, behavior: 'smooth' }); return; }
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
  const id = a.hash.slice(1), t = stops.find((p) => p.el.id === id)?.at ?? (more && $(id));
  if (t === undefined || t === null || t === false) return;
  e.preventDefault();
  go(t);
  history.replaceState(null, '', a.hash === '#top' ? location.pathname + location.search : a.hash);
});

// ---------- „Drž“: opravdu zmáčkne tlačítko na telefonu ----------
const HOLD = 620;
let h0 = 0, hr = 0, held = false;
function holdFrame(now) {
  const k = clamp((now - h0) / HOLD);
  hold.style.setProperty('--k', k.toFixed(3));
  if (k < 1) hr = requestAnimationFrame(holdFrame);
  else { held = true; clearTimeout(hintT); pill('Drž'); endHold(); runDemo(); }
}
function startHold(e) {
  if (e.button) return;
  e.preventDefault();
  held = false;
  alive(); clean(); load(chats[turn]); if (studio && !calm) { lights(false, true); cam.to = LEAN; } // pod prstem světla zhasnou, po podržení se od tlačítka rozsvítí
  hold.classList.add('down'); pulse(); sfx.click(true);
  spr.to = 1; wake();
  h0 = performance.now(); hr = requestAnimationFrame(holdFrame);
}
function endHold() {
  if (!hold.classList.contains('down')) return;
  cancelAnimationFrame(hr);
  hold.classList.remove('down'); hold.style.setProperty('--k', '0'); sfx.click(false);
  spr.to = 0; wake();
  if (!held) { cam.to = 0; lights(true); heroLoop(2600); }
}
const runDemo = () => { sfx.chime(); answer(alive()); };
let hintT = 0;
function pill(text) { hold.classList.toggle('longer', text !== 'Drž'); hold.firstElementChild.textContent = text; hold.style.setProperty('--far', '0px'); F.holdW = hold.offsetWidth; wake(); }
function hint(e) { // krátké ťuknutí nestačí, tlačítko to řekne
  if (e.type !== 'pointerup' || held || !hold.classList.contains('down')) return;
  clearTimeout(hintT); pill('Drž dýl'); hintT = setTimeout(pill, 1900, 'Drž');
}
hold.addEventListener('pointerdown', startHold);
hold.addEventListener('pointerup', hint);
['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => hold.addEventListener(ev, endHold));
hold.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) { alive(); clean(); load(chats[turn]); if (studio && !calm) { lights(false, true); cam.to = LEAN; } spr.to = 1; wake(); setTimeout(runDemo, 380); } } });
hold.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- start ----------
/** Při obnovení stránky a návratu zpátky vrátí, kde kdo skončil. Prohlížeč by to netrefil, před startem má stránka jinou výšku. */
function kept() {
  try {
    const type = performance.getEntriesByType('navigation')[0]?.type, [y, w] = JSON.parse(sessionStorage.getItem('blynkr_y') || '[]');
    return (type === 'reload' || type === 'back_forward') && w === innerWidth ? y : null;
  } catch { return null; } // soukromé okno
}
if (more) {
  history.scrollRestoration = 'manual';
  addEventListener('pagehide', () => { try { sessionStorage.setItem('blynkr_y', JSON.stringify([Math.round(scrollY), innerWidth])); } catch { /* soukromé okno */ } });
}
function start() {
  if (booted) return;
  booted = true;
  // na zamčené obrazovce je dnešní datum (o víkendu pondělí, scéna je z práce)
  const day = new Date();
  day.setDate(day.getDate() + ([1, 0, 0, 0, 0, 0, 2][day.getDay()]));
  try { $('today').textContent = new Intl.DateTimeFormat('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long' }).format(day); } catch { /* zůstane text z HTML */ }
  load(chat); layout(); buildLift(); setLids(1); measureIsland();
  const back = more ? kept() : null, id = back === null ? location.hash.slice(1) : '', at = id && stops.find((p) => p.el.id === id), el = id && !at && more?.querySelector(`#${CSS.escape(id)}`);
  place(el || (at ? at.at : more ? (back || 0) / L.sh : read())); // kdo sjel dolů, ještě než se scéna rozběhla, začne nahoře
  fresh = Boolean(studio) && !calm && s < 0.2; if (fresh) { lights(false, true); lamp.x = 0; cam.x = cam.to = 1; curtain = develop().catch((e) => console.warn('displej:', e.message)); } // úvod začíná potmě a zblízka nad chatem
  pick(0, true);
  step(0); draw(performance.now()); // písmena se nejdřív postaví na svoje místa
  // úvodní mrknutí jednou za návštěvu; telefon se při něm přitočí
  let seen = true;
  try { seen = !!sessionStorage.getItem('blynkr_intro'); sessionStorage.setItem('blynkr_intro', '1'); } catch { /* soukromé okno */ }
  if (!calm && s < 0.2 && !fresh) { spin = seen ? -34 : -170; }
  if (!seen && !calm && s < 0.2) {
    lidBusy = true; setLids(0); lids.classList.add('show'); html.classList.add('cut');
    const hold0 = spin; spin = 0;
    const logoFor = performance.now() - (performance.getEntriesByType('paint')[0]?.startTime ?? performance.now()); // logo už je vidět od prvního vykreslení
    const ready = curtain;
    curtain = new Promise((go) => { setTimeout(async () => { await ready; go(); lids.classList.remove('show'); spin = hold0; await lidTo(1, 620); lidBusy = false; html.classList.remove('cut'); wake(); }, clamp(620 - logoFor, 140, 620)); });
  }
  html.classList.add('run');
  wake();
}
// písmena pro studio; Safari je kreslí přes obrázek, tam se na ně pár milisekund čeká
const begun = Promise.all([studio && studio.alphabet(ALPHABET, innerWidth <= 900 ? 256 : 512), styled]).then(start);
// fotky se rozbalí předem a po jedné, ať na ně nečeká první příjezd scény
addEventListener('load', () => setTimeout(async () => { for (const i of set.querySelectorAll('.cam img, .card > img')) { try { await i.decode(); } catch { /* nenačetla se, scéna se obejde bez ní */ } } }, 500));
// písmo a obrázky dorazí později: přeměřit, co závisí na textu
Promise.all([begun, document.fonts?.ready]).then(() => { layout(); liftOf = null; buildLift(); if (cur >= 0 && cur <= 4 && played === cur && !dawning) play(scenes[cur].at); measureIsland(); wake(); });
// pro obsah pod záběrem na úvodní stránce
export const film = {
  L, R, END, DEEP, makeBeam, sun, swing, detail, crisp, isl, styled, begun, calm, curve, studio, lend, shoot, letters, hang, follow, pose, stands, aim, mix, project, matrix: screenMatrix, pace, ptr, go, wave, squeeze, snap, BLACK, dy: 0, sfx,
  label, measureIsland, tint, wake, show, drawEnd, islandWork, idleIsland, fit: relayout, flash: (el) => blink(el), scene: () => scenes[cur], isSettled, onSettle: null, syncOver: null, after: null, over: false,
};
