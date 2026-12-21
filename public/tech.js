// blynkr /tech – úvodní ukázka (podrž → přečte → napíše → vložíš) a objevování při scrollu
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// úvodní mrknutí (jednou za návštěvu)
const intro = document.getElementById('intro');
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

const chats = [
  { n: 'Saša', i: 'S', t: [['them', 'jak se dneska máš?'], ['me', 'dneska uz toho mam fakt dost xd'], ['them', 'a co víkend, máš něco v plánu?']],
    r: 'zatim nic, ale jestli mas tip tak se necham premluvit xd' },
  { n: 'Kája', i: 'K', t: [['them', 'takže ty taky lezeš? 😄'], ['me', 'jo, hlavně boulder'], ['them', 'tak to mi musíš ukázat, kam chodíš']],
    r: 've čtvrtek jdu na smíchov, pojď se mnou a uvidíš' },
  { n: 'Petr – práce', i: 'P', t: [['them', 'Ahoj, stihneš tu prezentaci do pátku?'], ['me', 'Ahoj, jasně, už na ní dělám.'], ['them', 'Super. Přidáš tam i čísla za listopad?']],
    r: 'Jasně, doplním je a ve čtvrtek ti ji pošlu ke kontrole.' },
];

const stage = document.querySelector('.stage');
const phone = $('phone'), thr = $('thr'), field = $('field'), send = $('send');
const ntf = $('ntf'), ntfT = $('ntfT'), ntfB = $('ntfB');
const scan = $('scan'), flash = $('flash'), paste = $('paste');
let idx = 0, busy = false, auto;

// screenshot jako v iOS: po záblesku se obrazovka zmenší do rohu a odjede
const screen = $('screen');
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

function bubble(who, text, isNew) {
  const p = document.createElement('p');
  p.className = `m ${who}${isNew ? ' new' : ''}`;
  p.textContent = text;
  return p;
}

function load(c) {
  $('whoN').textContent = c.n;
  $('whoI').textContent = c.i;
  thr.replaceChildren(...c.t.map(([w, t]) => bubble(w, t)));
  field.replaceChildren(Object.assign(document.createElement('span'), { className: 'ph', textContent: 'iMessage' }));
  field.classList.remove('full');
  send.classList.remove('ready');
}

let demoTok = 0, seqStep = 0;
async function run() {
  if (busy || seqStep > 0) return;
  busy = true;
  clearTimeout(auto);
  const c = chats[idx];
  const my = demoTok;
  const wait = (ms) => new Promise((r, x) => setTimeout(() => (my === demoTok ? r() : x(0)), ms));
  try {

  if (calm) {
    stage.classList.add('on');
    ntfT.textContent = 'blynkr · Zkopírováno'; ntfB.textContent = c.r; ntf.classList.add('show');
    await wait(2500);
  } else {
    // stisk akčního tlačítka + screenshot
    stage.classList.add('press'); phone.classList.add('press');
    await wait(140);
    phone.classList.remove('press');
    flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go');
    shot();
    await wait(260);
    stage.classList.remove('press');
    stage.classList.add('on');

    // čtení chatu
    ntfT.textContent = 'blynkr'; ntfB.textContent = 'Čtu chat'; ntf.classList.add('show', 'busy');
    scan.classList.remove('go'); void scan.offsetWidth; scan.classList.add('go');
    const ms = [...thr.children];
    for (const m of ms) { await wait(260); m.classList.add('read'); }
    await wait(300);
    ntfB.textContent = 'Píšu odpověď';
    await wait(1100);
    ms.forEach((m) => m.classList.remove('read'));

    // hotovo
    ntf.classList.remove('busy');
    ntfT.textContent = 'blynkr · Zkopírováno';
    ntfB.textContent = c.r;
    stage.classList.remove('on');
    await wait(1700);
    ntf.classList.remove('show');
    await wait(500);

    // vložení a odeslání
    paste.classList.add('show');
    await wait(650);
    paste.classList.remove('show');
    field.textContent = c.r; field.classList.add('full'); send.classList.add('ready');
    await wait(900);
    load({ ...c, t: [] }); // vyprázdní pole
    $('whoN').textContent = c.n; $('whoI').textContent = c.i;
    thr.replaceChildren(...c.t.map(([w, t]) => bubble(w, t)));
    const mine = bubble('me', c.r, true);
    const dl = Object.assign(document.createElement('p'), { className: 'dlv', textContent: 'Doručeno' });
    thr.append(mine, dl);
    void mine.offsetWidth; mine.classList.remove('new');
    while (thr.firstElementChild !== mine && thr.firstElementChild.offsetTop < 6) thr.firstElementChild.remove();
    await wait(2600);
  }

  } catch { return; }
  stage.classList.remove('on');
  ntf.classList.remove('show');
  idx = (idx + 1) % chats.length;
  load(chats[idx]);
  busy = false;
  auto = setTimeout(run, 2400);
}

load(chats[0]);
auto = setTimeout(run, introBusy ? 2700 : 1300);

// tlačítko „Podrž“: kruh se naplní, pak se spustí ukázka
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
// nadpisy rozdělit na slova (každé vyjede zpoza masky)
document.querySelectorAll('.split').forEach((h) => {
  let n = 0;
  const walk = (el) => {
    [...el.childNodes].forEach((node) => {
      if (node.nodeType === 3) {
        const parts = node.textContent.split(/( +)/);
        const frag = document.createDocumentFragment();
        parts.forEach((t) => {
          if (!t) return;
          if (/^ +$/.test(t)) { frag.append(' '); return; }
          const w = document.createElement('span'); w.className = 'w';
          const inner = document.createElement('span'); inner.textContent = t;
          inner.style.setProperty('--i', String(n++));
          w.append(inner); frag.append(w);
        });
        node.replaceWith(frag);
      } else if (node.nodeType === 1) walk(node);
    });
  };
  walk(h);
});

// pořadí zpoždění pro prvky ve scéně, které ho nemají v CSS
document.querySelectorAll('.scene').forEach((sc) => {
  sc.querySelectorAll('[data-a]').forEach((el, k) => {
    if (!getComputedStyle(el).getPropertyValue('--d').trim()) el.style.setProperty('--d', `${0.25 + k * 0.12}s`);
  });
});

// pásy s ukázkami: zdvojit obsah pro plynulou smyčku
document.querySelectorAll('.belt').forEach((b) => {
  [...b.children].forEach((c) => { const k = c.cloneNode(true); k.setAttribute('aria-hidden', 'true'); b.append(k); });
});

// text se „dešifruje“ zleva doprava, jako když ho AI právě čte
const GLYPHS = 'abcdeghijklmnoprstuvyzáčéěířšůž';
async function decode(node, alive) {
  if (!node || node.nodeType !== 3) return;
  const full = node.__t || (node.__t = node.textContent);
  if (calm) { node.textContent = full; return; }
  const n = full.length, steps = 16;
  for (let f = 0; f <= steps; f++) {
    if (!alive()) { node.textContent = full; return; }
    const done = Math.floor((f / steps) * n);
    let out = full.slice(0, done);
    for (let c = done; c < n; c++) out += full[c] === ' ' ? ' ' : GLYPHS[(Math.random() * GLYPHS.length) | 0];
    node.textContent = out;
    await wait(32);
  }
  node.textContent = full;
}

// e-mail: blynkr ho přečte, rozebere a napíše odpověď (spustí se při každém příjezdu)
const REPLY = 'Hi Sarah, of course. I’ll send the updated proposal by Thursday morning. A call works for me on Wednesday after 2 pm, does that suit you? Best,';
let mailRun = 0;
async function runMail() {
  const my = ++mailRun, alive = () => my === mailRun;
  const w = (ms) => wait(calm ? 0 : ms).then(alive);
  const rtext = $('rtext'), pn = $('mailPn'), pnT = $('mailPnT'), pnB = $('mailPnB'), sent = $('sent'), sendb = $('sendb');
  const lis = document.querySelectorAll('.ann');
  rtext.textContent = ''; rtext.classList.remove('typing'); sent.classList.remove('on'); sendb.classList.remove('off');
  pn.classList.remove('show'); lis.forEach((l) => l.classList.remove('on'));
  if (!(await w(1100))) return;
  pnT.textContent = 'blynkr'; pnB.textContent = 'Čtu e-mail'; pn.classList.add('show', 'busy');
  for (const li of lis) { if (!(await w(280))) return; li.classList.add('on'); decode(li.lastChild, alive); }
  if (!(await w(500))) return;
  pnB.textContent = 'Píšu odpověď';
  if (!(await w(700))) return;
  pn.classList.remove('show', 'busy');
  rtext.classList.add('typing');
  for (let k = 1; k <= REPLY.length; k++) { if (!(await w(calm ? 0 : 14 + Math.random() * 22))) return; rtext.textContent = REPLY.slice(0, k); }
  rtext.classList.remove('typing');
  if (!(await w(600))) return;
  sendb.classList.add('off'); sent.classList.add('on');
}

// ukazatel scén a aktivace
const scenes = [...document.querySelectorAll('.scene')];
const nav = $('nav');
const pgN = $('pgN');
$('pgT').textContent = String(scenes.length).padStart(2, '0');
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
// menu: podtržení u sekce, kde právě jsi (u úvodu až od prvního kroku)
const navLinks = [...document.querySelectorAll('.links a')];
function markNav(sc) {
  const key = sc.classList.contains('hero') ? (sc.dataset.step && sc.dataset.step !== '0' ? 'jak' : '') : (sc.dataset.nav || '');
  navLinks.forEach((a) => a.classList.toggle('on', !!key && a.getAttribute('href') === `#${key}`));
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
    sc.classList.remove('act'); // při dalším příjezdu se animace přehrají znovu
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

// ---------- sekvence v úvodu: scroll provede telefonem ----------
const hero = document.querySelector('.hero');
const pin = hero.querySelector('.pin');
let seqTok = 0;
function offsetIn(el, root) { let x = 0, y = 0; while (el && el !== root) { x += el.offsetLeft; y += el.offsetTop; el = el.offsetParent; } return [x, y]; }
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
  stage.classList.remove('on', 'press'); phone.classList.remove('press');
  ntf.classList.remove('show', 'busy'); paste.classList.remove('show');
  scan.classList.remove('go'); flash.classList.remove('go');
  idx = 0; load(chats[0]);
}
async function playStep(n) {
  const my = ++seqTok;
  const w = (ms) => new Promise((r) => setTimeout(r, calm ? 0 : ms)).then(() => my === seqTok);
  resetPhone();
  const c = chats[0];
  if (n === 0) { auto = setTimeout(run, 1200); return; }
  if (n === 1) {
    if (!(await w(700))) return;
    stage.classList.add('press'); phone.classList.add('press');
    if (!(await w(160))) return;
    phone.classList.remove('press');
    flash.classList.add('go');
    shot();
    return;
  }
  if (n === 2) {
    stage.classList.add('on');
    ntfT.textContent = 'blynkr'; ntfB.textContent = 'Čtu chat'; ntf.classList.add('show', 'busy');
    if (!(await w(500))) return;
    scan.classList.add('go');
    for (const m of [...thr.children]) { if (!(await w(300))) return; m.classList.add('read'); }
    return;
  }
  if (n === 3) {
    stage.classList.add('on');
    ntfT.textContent = 'blynkr'; ntfB.textContent = 'Píšu odpověď'; ntf.classList.add('show', 'busy');
    if (!(await w(1100))) return;
    ntf.classList.remove('busy'); ntfT.textContent = 'blynkr · Zkopírováno'; ntfB.textContent = '';
    for (let k = 1; k <= c.r.length; k++) { if (!(await w(24))) return; ntfB.textContent = c.r.slice(0, k); }
    if (!(await w(500))) return;
    stage.classList.remove('on');
    return;
  }
  if (n === 4) {
    if (!(await w(500))) return;
    paste.classList.add('show');
    if (!(await w(700))) return;
    paste.classList.remove('show');
    field.textContent = c.r; field.classList.add('full'); send.classList.add('ready');
    if (!(await w(900))) return;
    load(c);
    const mine = bubble('me', c.r, true);
    const dl = Object.assign(document.createElement('p'), { className: 'dlv', textContent: 'Doručeno' });
    thr.append(mine, dl);
    void mine.offsetWidth; mine.classList.remove('new');
    while (thr.firstElementChild !== mine && thr.firstElementChild.offsetTop < 6) thr.firstElementChild.remove();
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

// ---------- obří slova a vějíř: řídí je poloha scény na obrazovce ----------
const driven = [...document.querySelectorAll('.photo, .deck-s, .who-s, .vs, .steps, .end')];
let tick2 = false;
function drive() {
  tick2 = false;
  const vh = innerHeight;
  driven.forEach((sc) => {
    const top = sc.getBoundingClientRect().top;
    if (top > vh * 1.1 || top < -vh * 1.6) return;
    const r = Math.max(-1.2, Math.min(1.4, -top / vh)); // −1 přijíždí, 0 sedí, + odjíždí
    sc.style.setProperty('--r', r.toFixed(4));
    if (sc.classList.contains('deck-s')) sc.style.setProperty('--f', calm ? '1' : Math.max(0, Math.min(1, 1 + r * 1.35)).toFixed(4));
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
const tBtns = [...document.querySelectorAll('.t-tabs button')];
const tWho = $('tWho'), tReply = $('tReply');
let tK = 0, tRun = 0, tAuto = 0, tUser = false;
async function setTone(k) {
  tK = k;
  const my = ++tRun, alive = () => my === tRun;
  tBtns.forEach((b, j) => { b.classList.toggle('on', j === k); b.setAttribute('aria-pressed', String(j === k)); });
  tWho.textContent = TONES[k][0];
  decode(tWho.firstChild, alive);
  const text = TONES[k][1];
  if (calm) { tReply.textContent = text; return; }
  tReply.classList.add('typing');
  for (let c = tReply.textContent.length; c > 0; c -= 3) { if (!alive()) return; tReply.textContent = tReply.textContent.slice(0, Math.max(0, c - 3)); await wait(12); }
  tReply.textContent = '';
  await wait(260);
  for (let c = 1; c <= text.length; c++) { if (!alive()) return; tReply.textContent = text.slice(0, c); await wait(22 + Math.random() * 28); }
  tReply.classList.remove('typing');
}
tBtns.forEach((b) => b.addEventListener('click', () => { tUser = true; clearInterval(tAuto); setTone(Number(b.dataset.k)); }));
new IntersectionObserver((es) => {
  const on = es[0].intersectionRatio >= 0.45;
  clearInterval(tAuto);
  if (on && !tUser && !calm) tAuto = setInterval(() => setTone((tK + 1) % TONES.length), 3600);
}, { threshold: [0, 0.45] }).observe(tone);

// ---------- náklon podle rychlosti scrollu ----------
let lastY = scrollY, lastT = performance.now(), lastScroll = 0, skew = 0, skewRaf = 0;
function skewLoop(now) {
  const v = (scrollY - lastY) / Math.max(1, now - lastT); // px za ms
  lastY = scrollY; lastT = now;
  const target = Math.max(-7, Math.min(7, -v * 3.2));
  skew += (target - skew) * 0.2;
  document.documentElement.style.setProperty('--skew', `${skew.toFixed(2)}deg`);
  if (now - lastScroll < 160 || Math.abs(skew) > 0.03) skewRaf = requestAnimationFrame(skewLoop);
  else { skew = 0; document.documentElement.style.setProperty('--skew', '0deg'); skewRaf = 0; }
}
if (!calm) addEventListener('scroll', () => {
  lastScroll = performance.now();
  if (!skewRaf) { lastT = performance.now(); skewRaf = requestAnimationFrame(skewLoop); }
}, { passive: true });

// ---------- světlo a dotek ----------
// studiové světlo na modrých scénách jde pomalu za myší
const lit = [...document.querySelectorAll('.hero .pin, .biz, .deck-s, .tone, .steps')];
if (!calm && matchMedia('(pointer: fine)').matches) {
  let tx = 50, lx = 50, lraf = 0;
  const step = () => {
    lx += (tx - lx) * 0.07;
    lit.forEach((el) => el.style.setProperty('--lx', `${lx.toFixed(2)}%`));
    lraf = Math.abs(tx - lx) > 0.05 ? requestAnimationFrame(step) : 0;
  };
  addEventListener('pointermove', (e) => { tx = 25 + (e.clientX / innerWidth) * 50; if (!lraf) lraf = requestAnimationFrame(step); }, { passive: true });
}

// karty v pásech se rozsvítí pod myší
const beltsEl = document.querySelector('.belts');
if (beltsEl && matchMedia('(pointer: fine)').matches) {
  beltsEl.addEventListener('pointermove', (e) => {
    const c = e.target.closest('.card');
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty('--cx', `${((e.clientX - r.left) / r.width) * c.offsetWidth}px`);
    c.style.setProperty('--cy', `${((e.clientY - r.top) / r.height) * c.offsetHeight}px`);
  }, { passive: true });
}
