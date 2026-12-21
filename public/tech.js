// blynkr /tech – ukázka v telefonu a pohyb při scrollu
// Pohyb kopíruje skutečný iPhone: akční tlačítko, Dynamic Island, oznámení, Vložit a odeslání zprávy.
// Žádné skenování, záře ani psaní po písmenech: blynkr odpověď nepíše před tebou, rovnou ji zkopíruje.
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = getComputedStyle(document.documentElement);
// pružiny ze stylů (linear(), když ho prohlížeč umí), ať JS a CSS hýbou stejně
const SPRING = root.getPropertyValue('--spring').trim() || 'cubic-bezier(0.25, 1, 0.5, 1)';
const POP = root.getPropertyValue('--spring-pop').trim() || 'cubic-bezier(0.34, 1.45, 0.64, 1)';
const OUT = 'cubic-bezier(0.4, 0, 1, 1)';

// úvodní mrknutí (jednou za návštěvu)
const intro = $('intro');
let introBusy = false;
if (calm || sessionStorage.getItem('blynkr_intro')) intro.classList.add('done');
else {
  introBusy = true;
  sessionStorage.setItem('blynkr_intro', '1');
  document.documentElement.style.overflow = 'hidden';
  const at = (ms, c) => setTimeout(() => intro.classList.add(c), ms);
  at(60, 's1'); at(700, 's2'); at(1080, 's3'); at(1330, 's4');
  setTimeout(() => { introBusy = false; document.documentElement.style.overflow = ''; document.querySelector('.hero').classList.add('act'); }, 1450);
  setTimeout(() => intro.classList.add('done'), 2500);
}

// ---------- telefon ----------
const chats = [
  { n: 'Saša', i: 'S', t: [['them', 'jak se dneska máš?'], ['me', 'dneska uz toho mam fakt dost xd'], ['them', 'a co víkend, máš něco v plánu?']],
    r: 'zatim nic, ale jestli mas tip tak se necham premluvit xd' },
  { n: 'Kája', i: 'K', t: [['them', 'takže ty taky lezeš? 😄'], ['me', 'jo, hlavně boulder'], ['them', 'tak to mi musíš ukázat, kam chodíš']],
    r: 've čtvrtek jdu na smíchov, pojď se mnou a uvidíš' },
  { n: 'Petr – práce', i: 'P', t: [['them', 'Ahoj, stihneš tu prezentaci do pátku?'], ['me', 'Ahoj, jasně, už na ní dělám.'], ['them', 'Super. Přidáš tam i čísla za listopad?']],
    r: 'Jasně, doplním je a ve čtvrtek ti ji pošlu ke kontrole.' },
];

const stage = document.querySelector('.stage');
const phone = $('phone'), screen = $('screen'), thr = $('thr'), field = $('field'), send = $('send');
const ntf = $('ntf'), ntfT = $('ntfT'), ntfB = $('ntfB');
const flash = $('flash'), paste = $('paste'), island = $('island');
let idx = 0, busy = false, auto = 0, demoTok = 0, seqStep = 0;

const bubble = (who, text) => Object.assign(document.createElement('p'), { className: `m ${who}`, textContent: text });
const placeholder = () => Object.assign(document.createElement('span'), { className: 'ph', textContent: 'iMessage' });

function load(c) {
  $('whoN').textContent = c.n;
  $('whoI').textContent = c.i;
  thr.replaceChildren(...c.t.map(([w, t]) => bubble(w, t)));
  field.replaceChildren(placeholder());
  field.classList.remove('full');
  send.classList.remove('ready');
}

// screenshot jako v iOS: po záblesku se obrazovka zmenší do rohu a odjede
function shot() {
  if (calm) return;
  const t = document.createElement('div');
  t.className = 'shot';
  ['.st', '.who', '.thr', '.bar'].forEach((sel) => {
    const k = screen.querySelector(sel).cloneNode(true);
    k.removeAttribute('id'); k.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    t.append(k);
  });
  screen.insertBefore(t, flash);
  setTimeout(() => t.remove(), 1800);
}

// --- jednotlivé kroky; live() vrátí false, když mezitím začalo něco jiného ---
// 1. podržení akčního tlačítka: tlačítko se zamáčkne, snímek, Dynamic Island ukáže, že zkratka běží
async function beatPress(live) {
  stage.classList.add('press', 'on');
  await sleep(150);
  if (!live()) return false;
  stage.classList.remove('press');
  flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go');
  shot();
  island.classList.add('run');
  return true;
}
// 2. čtení: pozornost jde po zprávách odshora
async function beatRead(live) {
  thr.classList.add('reading');
  for (const m of thr.querySelectorAll('.m')) {
    m.classList.add('focus');
    await sleep(430);
    if (!live()) return false;
    m.classList.remove('focus');
  }
  thr.classList.remove('reading');
  return true;
}
// 3. hotovo: v ostrůvku fajfka, pak shora spadne oznámení s celou odpovědí
async function beatReply(c, live) {
  island.classList.add('done');
  await sleep(520);
  if (!live()) return false;
  island.classList.remove('run', 'done');
  stage.classList.remove('on');
  ntfT.textContent = 'blynkr · Zkopírováno';
  ntfB.textContent = c.r;
  ntf.classList.add('show');
  return true;
}
// 4. vložení a odeslání: Vložit nad polem, text v poli, bublina vyjede z pole nahoru
async function beatPaste(c, live) {
  ntf.classList.remove('show');
  await sleep(420);
  if (!live()) return false;
  paste.classList.add('show');
  await sleep(560);
  if (!live()) return false;
  paste.classList.add('tap');
  await sleep(110);
  paste.classList.remove('show', 'tap');
  field.textContent = c.r; field.classList.add('full'); send.classList.add('ready');
  await sleep(950);
  if (!live()) return false;
  sendMessage(c.r);
  return true;
}

// odeslání jako v iMessage: bublina vyjede z pole a ostatní zprávy se posunou (FLIP)
function sendMessage(text) {
  const from = field.getBoundingClientRect();
  thr.querySelector('.dlv')?.remove();
  const tops = new Map([...thr.children].map((el) => [el, el.getBoundingClientRect().top]));
  field.replaceChildren(placeholder()); field.classList.remove('full'); send.classList.remove('ready');
  const mine = bubble('me', text);
  const dl = Object.assign(document.createElement('p'), { className: 'dlv', textContent: 'Doručeno' });
  thr.append(mine, dl);
  if (calm) return;
  for (const [el, top] of tops) {
    const dy = top - el.getBoundingClientRect().top;
    if (Math.abs(dy) > 0.5) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 580, easing: SPRING });
  }
  const to = mine.getBoundingClientRect();
  mine.animate([{ transform: `translate(${from.right - to.right}px, ${from.top - to.top}px) scale(0.94)`, opacity: 0.6 }, { transform: 'none', opacity: 1 }],
    { duration: 620, easing: SPRING });
  dl.animate([{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }], { duration: 900 });
  setTimeout(() => { while (thr.firstElementChild !== mine && thr.firstElementChild.offsetTop < 6) thr.firstElementChild.remove(); }, 700);
}

// ukázka dokola (než člověk začne scrollovat)
async function run() {
  if (busy || seqStep > 0) return;
  busy = true;
  clearTimeout(auto);
  const my = demoTok, live = () => my === demoTok;
  const c = chats[idx];
  if (calm) {
    ntfT.textContent = 'blynkr · Zkopírováno'; ntfB.textContent = c.r; ntf.classList.add('show');
    await sleep(2600);
    if (!live()) return;
  } else {
    if (!(await beatPress(live))) return;
    await sleep(450);
    if (!live() || !(await beatRead(live))) return;
    await sleep(200);
    if (!live() || !(await beatReply(c, live))) return;
    await sleep(2200);
    if (!live() || !(await beatPaste(c, live))) return;
    await sleep(2600);
    if (!live()) return;
  }
  ntf.classList.remove('show');
  idx = (idx + 1) % chats.length;
  load(chats[idx]);
  busy = false;
  auto = setTimeout(run, 2000);
}

load(chats[0]);
auto = setTimeout(run, introBusy ? 2700 : 1400);

// tlačítko „Podrž pro ukázku“: zleva se plní, pak se spustí ukázka
const hold = $('hold');
const HOLD = 650;
let t0 = 0, raf = 0;
function frame(now) {
  const k = Math.min(1, (now - t0) / HOLD);
  hold.style.setProperty('--k', k.toFixed(3));
  if (k < 1) raf = requestAnimationFrame(frame);
  else { release(); run(); }
}
function press(e) {
  if (busy) return;
  e.preventDefault();
  clearTimeout(auto);
  hold.classList.add('down');
  t0 = performance.now();
  raf = requestAnimationFrame(frame);
}
function release() {
  cancelAnimationFrame(raf);
  hold.classList.remove('down');
  hold.style.setProperty('--k', '0');
  if (!busy) { clearTimeout(auto); auto = setTimeout(run, 4000); }
}
hold.addEventListener('pointerdown', press);
['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => hold.addEventListener(ev, release));
hold.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !busy) { e.preventDefault(); run(); } });
hold.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- scény ----------
// pásy s ukázkami: zdvojit obsah pro plynulou smyčku
document.querySelectorAll('.belt').forEach((b) => {
  [...b.children].forEach((c) => { const k = c.cloneNode(true); k.setAttribute('aria-hidden', 'true'); b.append(k); });
});

// benzínka: o kolik nové oznámení posune starší dolů
const stack = $('stack');
function measureStack() { const n = stack.querySelector('.pn.new'); stack.style.setProperty('--nh', `${n.offsetHeight + 10}px`); }
measureStack();
addEventListener('resize', measureStack);

// e-mail: blynkr ho přečte (popisky), odpověď přijde jako oznámení, vloží se a odešle
const REPLY = 'Hi Sarah, of course. I’ll send the updated proposal by Thursday morning. A call works for me on Wednesday after 2 pm, does that suit you? Best,';
let mailRun = 0;
async function runMail() {
  const my = ++mailRun, live = () => my === mailRun;
  const step = (ms) => sleep(calm ? 0 : ms).then(live);
  const rtext = $('rtext'), pn = $('mailPn'), pnB = $('mailPnB'), sent = $('sent'), sendb = $('sendb'), pasteM = $('pasteM');
  const anns = document.querySelectorAll('.ann');
  rtext.textContent = ''; rtext.classList.remove('pasted'); sent.classList.remove('on'); sendb.classList.remove('off', 'press');
  pn.classList.remove('show'); pasteM.classList.remove('show', 'tap'); anns.forEach((a) => a.classList.remove('on'));
  pnB.textContent = REPLY;
  if (!(await step(650))) return;
  for (const a of anns) { a.classList.add('on'); if (!(await step(240))) return; }
  if (!(await step(420))) return;
  pn.classList.add('show');
  if (!(await step(2000))) return;
  pn.classList.remove('show');
  if (!(await step(380))) return;
  pasteM.classList.add('show');
  if (!(await step(560))) return;
  pasteM.classList.add('tap');
  if (!(await step(110))) return;
  pasteM.classList.remove('show', 'tap');
  rtext.textContent = REPLY; rtext.classList.add('pasted');
  if (!(await step(1300))) return;
  sendb.classList.add('press');
  if (!(await step(150))) return;
  sendb.classList.add('off'); sent.classList.add('on');
}

// ukazatel scén, menu a aktivace scén
const scenes = [...document.querySelectorAll('.scene')];
const nav = $('nav');
const pgN = $('pgN');
$('pgT').textContent = String(scenes.length).padStart(2, '0');
const navLinks = [...document.querySelectorAll('.links a')];
// menu: podtržení u sekce, kde právě jsi (u úvodu až od prvního kroku)
function markNav(sc) {
  const key = sc.classList.contains('hero') ? (sc.dataset.step && sc.dataset.step !== '0' ? 'jak' : '') : (sc.dataset.nav || '');
  navLinks.forEach((a) => a.classList.toggle('on', !!key && a.getAttribute('href') === `#${key}`));
}
let curK = -1;
function setCurrent(sc) {
  const k = scenes.indexOf(sc);
  document.body.classList.toggle('dark', sc.dataset.theme === 'dark');
  document.body.classList.toggle('last', k === scenes.length - 1);
  markNav(sc);
  if (k === curK) return;
  const dir = k > curK ? 1 : -1;
  curK = k;
  pgN.textContent = String(k + 1).padStart(2, '0');
  pgN.style.setProperty('--dir', String(dir));
  pgN.classList.remove('roll'); void pgN.offsetWidth; pgN.classList.add('roll');
}
const so = new IntersectionObserver((es) => es.forEach((en) => {
  const sc = en.target;
  const need = sc.classList.contains('hero') ? 0.01 : 0.45;
  if (en.intersectionRatio >= need) {
    if (!sc.classList.contains('act') && !(introBusy && sc.classList.contains('hero'))) {
      sc.classList.add('act');
      if (sc.classList.contains('biz')) runMail();
    }
    setCurrent(sc);
  } else if (!en.isIntersecting) {
    sc.classList.remove('act'); // při dalším příjezdu se pohyb přehraje znovu
    if (sc.classList.contains('biz')) mailRun++;
  }
}), { threshold: [0, 0.01, 0.45] });
scenes.forEach((sc) => so.observe(sc));
if (!introBusy) requestAnimationFrame(() => scenes[0].classList.add('act'));

// lišta
function onScroll() { nav.classList.toggle('solid', scrollY > 20); }
addEventListener('scroll', onScroll, { passive: true });
onScroll();

// ---------- filmové přechody mezi scénami ----------
// obsah každé scény zabalit, aby se dal posouvat a zmenšovat zvlášť
const wrapped = scenes.map((sc) => {
  if (sc.classList.contains('hero')) return sc.querySelector('.pin');
  const inner = document.createElement('div');
  inner.className = 'sc-in';
  while (sc.firstChild) inner.append(sc.firstChild);
  sc.append(inner);
  return inner;
});
function relayout() {
  scenes.forEach((sc, k) => {
    if (sc.classList.contains('hero')) return;
    sc.style.padding = '';
    const cs = getComputedStyle(sc);
    const inner = wrapped[k];
    inner.style.padding = cs.padding;
    inner.style.justifyContent = cs.justifyContent;
    inner.style.alignItems = cs.alignItems;
    sc.style.padding = '0';
  });
}
relayout();
addEventListener('resize', relayout);
let ticking = false;
function film() {
  ticking = false;
  const vh = innerHeight;
  scenes.forEach((sc, k) => {
    const next = scenes[k + 1];
    if (!next) return;
    const top = next.getBoundingClientRect().top;
    const p = Math.max(0, Math.min(1, 1 - top / vh));
    if (p <= 0 || p >= 1) { if (wrapped[k].dataset.p !== String(p)) { wrapped[k].dataset.p = String(p); wrapped[k].style.transform = p ? `translateY(${vh * 0.45}px) scale(0.9)` : ''; sc.style.setProperty('--dim', p ? '0.6' : '0'); } return; }
    wrapped[k].dataset.p = String(p);
    wrapped[k].style.transform = `translateY(${p * vh * 0.45}px) scale(${1 - p * 0.1})`;
    sc.style.setProperty('--dim', (p * 0.6).toFixed(3));
  });
}
if (!calm) {
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(film); } }, { passive: true });
  film();
}

// ---------- sekvence v úvodu: scroll provede telefonem krok za krokem ----------
const hero = document.querySelector('.hero');
const pin = hero.querySelector('.pin');
let seqTok = 0;
function offsetIn(el, top) { let x = 0, y = 0; while (el && el !== top) { x += el.offsetLeft; y += el.offsetTop; el = el.offsetParent; } return [x, y]; }
function measure() {
  const mobile = innerWidth <= 900;
  const [x, y] = offsetIn(stage, pin);
  const cx = x + stage.offsetWidth / 2, cy = y + phone.offsetHeight / 2 + phone.offsetTop;
  const tx = mobile ? innerWidth / 2 : innerWidth / 2 + Math.min(40, innerWidth * 0.02);
  const ty = mobile ? innerHeight * 0.63 : innerHeight / 2 + 20;
  hero.style.setProperty('--dx', `${tx - cx}px`);
  hero.style.setProperty('--dy', `${ty - cy}px`);
  hero.style.setProperty('--zs', mobile ? '0.88' : '1.08');
}
measure();
addEventListener('resize', measure);

function resetPhone() {
  demoTok++; busy = false; clearTimeout(auto);
  stage.classList.remove('on', 'press');
  island.classList.remove('run', 'done');
  thr.classList.remove('reading');
  ntf.classList.remove('show'); paste.classList.remove('show', 'tap');
  flash.classList.remove('go');
  idx = 0; load(chats[0]);
}
async function playStep(n) {
  const my = ++seqTok, live = () => my === seqTok;
  resetPhone();
  const c = chats[0];
  if (n === 0) { auto = setTimeout(run, 1200); return; }
  if (n === 1) {
    await sleep(calm ? 0 : 650);
    if (live()) await beatPress(live);
    return;
  }
  if (n === 2) {
    stage.classList.add('on'); island.classList.add('run');
    await sleep(calm ? 0 : 450);
    if (live()) await beatRead(live);
    return;
  }
  if (n === 3) {
    stage.classList.add('on'); island.classList.add('run');
    await sleep(calm ? 0 : 500);
    if (live()) await beatReply(c, live);
    return;
  }
  if (n === 4) {
    await sleep(calm ? 0 : 250);
    if (live()) await beatPaste(c, live);
  }
}
function seqScroll() {
  const vh = innerHeight;
  const total = hero.offsetHeight - vh;
  const p = Math.max(0, Math.min(1, -hero.getBoundingClientRect().top / total));
  const q = p * 4;
  // plynulé hodnoty pro obří slova a přesun telefonu
  hero.style.setProperty('--q', q.toFixed(4));
  hero.style.setProperty('--t', Math.min(1, q * 1.15).toFixed(4));
  if (!hero.classList.contains('moved') && q > 0.001) { measure(); hero.classList.add('moved'); }
  const n = Math.round(q);
  if (n === seqStep) return;
  seqStep = n;
  hero.dataset.step = String(n);
  hero.classList.toggle('seq-on', n > 0);
  if (curK === 0) markNav(hero);
  playStep(n);
}
hero.dataset.step = '0';
addEventListener('scroll', seqScroll, { passive: true });
seqScroll();

// ---------- obří slova, vějíř a kroky: řídí je poloha scény na obrazovce ----------
const driven = [...document.querySelectorAll('.photo, .deck-s, .who-s, .vs, .steps, .end')];
const deckS = document.querySelector('.deck-s');
let tick2 = false;
function drive() {
  tick2 = false;
  const vh = innerHeight;
  driven.forEach((sc) => {
    const top = sc.getBoundingClientRect().top;
    if (top > vh * 1.1 || top < -vh * 1.6) return;
    const r = Math.max(-1.2, Math.min(1.4, -top / vh)); // −1 přijíždí, 0 sedí, + odjíždí
    sc.style.setProperty('--r', r.toFixed(4));
    if (sc === deckS) {
      const f = calm ? 1 : Math.max(0, Math.min(1, 1 + r * 1.35));
      sc.style.setProperty('--f', f.toFixed(4));
      // oznámení spadnou, až se vějíř rozevře
      if (f > 0.92) sc.classList.add('fanned');
      else if (f < 0.55) sc.classList.remove('fanned');
    }
  });
}
addEventListener('scroll', () => { if (!tick2) { tick2 = true; requestAnimationFrame(drive); } }, { passive: true });
addEventListener('resize', drive);
drive();

// ---------- hra: stejná zpráva, jiný člověk ----------
const TONES = [
  ['Kamarád', 'jo jasne, v kolik a kde?'],
  ['Rande', 'pro tebe si čas udělám. co máš v plánu?'],
  ['Šéf', 'Ano, v sobotu můžu. Pošli mi prosím, v kolik.'],
  ['Máma', 'jasně mami, přijedu na oběd'],
  ['Ex', 'v sobotu nemůžu. měj se'],
];
const tone = document.querySelector('.tone');
const tabs = document.querySelector('.t-tabs');
const tPill = tabs.querySelector('.t-pill');
const tBtns = [...tabs.querySelectorAll('button')];
const tWho = $('tWho'), tReply = $('tReply'), tDots = document.querySelector('.t-dots');
let tK = 0, tRun = 0, tAuto = 0, tUser = false;

// černý jezdec přepínače dojede pod vybrané tlačítko
function placePill(k, instant) {
  const b = tBtns[k];
  if (instant) tPill.style.transition = 'none';
  tPill.style.width = `${b.offsetWidth}px`;
  tPill.style.height = `${b.offsetHeight}px`;
  tPill.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
  if (instant) { void tPill.offsetWidth; tPill.style.transition = ''; }
}
placePill(0, true);
addEventListener('resize', () => placePill(tK, true));

// jméno se přetočí: staré odjede nahoru, nové přijede zdola
async function roll(el, text) {
  if (calm) { el.textContent = text; return; }
  el.getAnimations().forEach((a) => a.cancel());
  const out = el.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-75%)', opacity: 0 }], { duration: 150, easing: OUT, fill: 'forwards' });
  await out.finished.catch(() => {});
  el.textContent = text;
  out.cancel();
  el.animate([{ transform: 'translateY(75%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 580, easing: SPRING });
}

async function setTone(k) {
  if (k === tK) return;
  tK = k;
  const my = ++tRun, live = () => my === tRun;
  tBtns.forEach((b, j) => { b.classList.toggle('on', j === k); b.setAttribute('aria-pressed', String(j === k)); });
  placePill(k);
  roll(tWho, TONES[k][0]);
  if (calm) { tReply.textContent = TONES[k][1]; return; }
  // stará bublina zmizí, blynkr „píše…“ jako v iMessage, nová bublina vyskočí
  tReply.getAnimations().forEach((a) => a.cancel());
  const gone = tReply.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(0.85)', opacity: 0 }], { duration: 160, easing: OUT, fill: 'forwards' });
  await gone.finished.catch(() => {});
  if (!live()) return;
  tDots.classList.add('on');
  await sleep(720);
  if (!live()) return;
  tDots.classList.remove('on');
  tReply.textContent = TONES[k][1];
  gone.cancel();
  tReply.animate([{ transform: 'scale(0.55)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 730, easing: POP });
}
tBtns.forEach((b) => b.addEventListener('click', () => { tUser = true; clearInterval(tAuto); setTone(Number(b.dataset.k)); }));
new IntersectionObserver((es) => {
  const on = es[0].intersectionRatio >= 0.45;
  clearInterval(tAuto);
  if (on) placePill(tK, true);
  if (on && !tUser && !calm) tAuto = setInterval(() => setTone((tK + 1) % TONES.length), 3800);
}, { threshold: [0, 0.45] }).observe(tone);

// ---------- náklon podle rychlosti scrollu (jen obří slova a pásy, nejvýš 4°) ----------
let lastY = scrollY, lastT = performance.now(), lastScroll = 0, skew = 0, skewRaf = 0;
function skewLoop(now) {
  const v = (scrollY - lastY) / Math.max(1, now - lastT); // px za ms
  lastY = scrollY; lastT = now;
  const target = Math.max(-4, Math.min(4, -v * 2.4));
  skew += (target - skew) * 0.18;
  document.documentElement.style.setProperty('--skew', `${skew.toFixed(2)}deg`);
  if (now - lastScroll < 160 || Math.abs(skew) > 0.03) skewRaf = requestAnimationFrame(skewLoop);
  else { skew = 0; document.documentElement.style.setProperty('--skew', '0deg'); skewRaf = 0; }
}
if (!calm) addEventListener('scroll', () => {
  lastScroll = performance.now();
  if (!skewRaf) { lastT = performance.now(); skewRaf = requestAnimationFrame(skewLoop); }
}, { passive: true });

