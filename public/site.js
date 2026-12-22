// Úvodní stránka: tlačítka podle zařízení, živý Chromík a vyzkoušení. O ceně a učení (data-billing) se píše,
// jen když je zapnuté placení: bez něj server nic neukládá.
import { chromik } from './chromik.js';
import { SCENES } from './ukazky.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const odpovedi = (n) => (n === 1 ? 'odpověď' : n >= 2 && n <= 4 ? 'odpovědi' : 'odpovědí');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const ua = navigator.userAgent;
const iphone = /iPhone|iPod/.test(ua);
const phone = iphone || /Android/i.test(ua) || (/Macintosh|iPad/.test(ua) && navigator.maxTouchPoints > 1);
// prohlížeč uvnitř jiné appky (odkaz ze storky na Instagramu a podobně); zkratka se z něj přidat nedá
const inApp = /Instagram|FBAN|FBAV|FB_IAB|FBIOS|Messenger|TikTok|musical_ly|Bytedance|Snapchat|Twitter|LinkedInApp|Line\//i.test(ua);

async function json(url) {
  try {
    const r = await fetch(url, { cache: 'no-store' });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

// ---------- hlavní tlačítko ----------
const ctas = [$('cta'), $('dock-cta'), $('end-cta')];
if (phone && !iphone) {
  // Android a iPad: akční tlačítko nemají, stačí jim snímek chatu
  for (const a of ctas) { a.href = '/napsat'; a.textContent = 'Nahrát screenshot chatu'; }
}
$('alt').hidden = phone;
if (iphone && inApp) {
  for (const a of ctas) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      location.href = `x-safari-https://${location.host}/navod${location.search}`; // i s kódem od kamaráda
      // když se Safari neotevřelo, stránka je pořád vidět: ukážeme ruční cestu
      setTimeout(() => {
        if (document.visibilityState !== 'visible') return;
        $('inapp').hidden = false;
        $('inapp').scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
      }, 900);
    });
  }
}

// tlačítko dole na mobilu: ukáže se, když není vidět žádné z hlavních
if (phone && 'IntersectionObserver' in window && matchMedia('(max-width: 699px)').matches) {
  const dock = $('dock');
  const seen = new Set();
  let typing = false;
  const show = () => {
    const on = !seen.size && !typing;
    dock.classList.toggle('on', on);
    dock.setAttribute('aria-hidden', String(!on));
    $('dock-cta').tabIndex = on ? 0 : -1;
  };
  document.body.classList.add('has-dock');
  const watch = new IntersectionObserver((list) => { for (const e of list) seen[e.isIntersecting ? 'add' : 'delete'](e.target); show(); });
  for (const el of [$('cta'), $('end-cta'), $('scene')]) watch.observe(el);
  addEventListener('focusin', (e) => { typing = e.target.matches('input'); show(); });
  addEventListener('focusout', () => { typing = false; show(); });
}

// ---------- Chromík nahoře ----------
// Jede podle stejné smyčky jako telefon: kouká na tlačítko, na oznámení, do chatu a zasměje se.
// Když člověk pohne myší nebo klepne, podívá se za ním.
const face = chromik($('face'), { low: -0.16 });
{
  const clock = document.querySelector('.hw-action')?.getAnimations?.()[0];
  const spot = { button: '.hw-action', note: '.note-body', chat: '.compose' };
  const plan = [[0], [9, 'button'], [25, 'note', 'klid', 1], [30, 'note'], [43], [57, 'chat'], [74, 'chat', 'smich'], [93]];
  // co je v telefonu na chatu: po každé smyčce přijde jiná konverzace
  const STORIES = [
    null, // Saša: je rovnou ve stránce
    ['Kuba', 'čau, hrajem v pátek fotbal', 'jj pocitej se mnou', 'super! a neseženeš ještě někoho? chybí nám dva', 'zkusim brachu, dam vedet'],
    ['Nový zákazník', 'Dobrý den, děláte i weby pro kavárny?', 'Dobrý den, ano, dělám.', 'Výborně. Šlo by to stihnout do měsíce?', 'Pošlete mi prosím podklady, termín Vám pak potvrdím.'],
    ['Máma', 'Ahoj, jak se máš?', 'ahoj mami, dobry', 'To jsem ráda. Přijedeš v neděli na oběd?', 'jeste nevim, dam vedet. a co bude dobryho?'],
  ];
  const spots = [...document.querySelectorAll('[data-s]')];
  const read = (k) => spots.find((x) => x.dataset.s === k).textContent;
  STORIES[0] = [read('who'), read('a'), read('b'), read('c'), read('r')];
  let story = 0;
  let turned = false;
  const tell = ([who, a, b, c, r]) => { const all = { who, a, b, c, r, letter: who[0] }; for (const x of spots) x.textContent = all[x.dataset.s]; };
  let part = -1;
  let guest = 0;
  let laugh = 0;
  const at = (sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const tick = () => {
    const pc = ((clock?.currentTime || 0) % 10000) / 100;
    // vymění se ve chvíli, kdy je chat zakrytý (@keyframes veil)
    if (pc < 90) turned = false; else if (pc >= 95.2 && pc < 97.4 && !turned) { turned = true; story = (story + 1) % STORIES.length; tell(STORIES[story]); }
    const now = performance.now();
    if (now < laugh || document.hidden) return;
    let i = plan.findLastIndex(([from]) => pc >= from);
    if (i === part) return;
    part = i;
    const [, where, mood = 'klid', light = 0] = plan[i];
    face.mood(mood);
    face.glow(light);
    if (now < guest) return;
    if (where) face.lookAt(...at(spot[where]), 4000); else face.look(0, 0, 0);
  };
  if (clock && !calm) setInterval(tick, 100);
  addEventListener('pointermove', (e) => {
    if (scrollY > innerHeight) return;
    guest = performance.now() + 1600;
    face.lookAt(e.clientX, e.clientY, 1600);
  }, { passive: true });
  document.querySelector('.peek').addEventListener('pointerdown', () => { laugh = performance.now() + 1500; part = -1; face.mood('smich'); face.blink(); });
  addEventListener('scroll', () => { if (scrollY < innerHeight * 1.5) face.turn(scrollY * -0.0007, 0); }, { passive: true });
}
const last = chromik($('end-face'), { night: true });
addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') last.lookAt(e.clientX, e.clientY, 1600); }, { passive: true });
$('end-cta').addEventListener('pointerenter', () => last.mood('smich'));
$('end-cta').addEventListener('pointerleave', () => last.mood('klid'));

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
const chips = (h) => [h.short && 'krátká zpráva', h.long && 'delší zpráva', h.small && 'malé písmeno na začátku', h.big && 'velké písmeno na začátku', h.bare && 'bez háčků', h.marks && 's háčky', h.dot && 'tečka na konci', h.laugh && `„${h.laugh}“`, h.emoji].filter(Boolean).slice(0, 4);
function sentence(h) {
  const how = [h.short && 'krátce', h.small && 'malými písmeny', h.bare && 'bez háčků', h.marks && 's háčky'].filter(Boolean);
  const list = how.length > 1 ? `${how.slice(0, -1).join(', ')} a\u00a0${how.at(-1)}` : how[0];
  const end = [list && `Píšeš ${list}.`, h.dot ? 'Na konci děláš tečku.' : h.open && 'Tečku na konci nedáváš.', h.laugh && `Směješ se ‚${h.laugh}‘.`, h.emoji && `Používáš ${h.emoji}.`].filter(Boolean);
  return end.slice(0, 3).join(' ');
}

const buddy = chromik($('try-face'));
const talk = $('talk');
const made = new Map(); // tón → slib odpovědi
const TONE = { auto: 'Podle chatu', flirt: 'Víc flirtu', humor: 'Víc humoru', short: 'Stručně', warm: 'Mile' };
let scene = 'kamarad';
let said = '';
let turn = 0; // když člověk začne znovu, staré odpovědi se zahodí

// kouká za prstem i za myší
for (const t of ['pointermove', 'pointerdown']) $('scene').addEventListener(t, (e) => buddy.lookAt(e.clientX, e.clientY, 1400), { passive: true });

function bubble(from, text) {
  const p = document.createElement('p');
  p.className = `say ${from} pop`;
  if (text === null) { p.classList.add('dots'); p.setAttribute('aria-label', 'píše'); p.innerHTML = '<i></i><i></i><i></i>'; } else p.textContent = text;
  talk.append(p);
  return p;
}
const only = (id) => { for (const x of ['write', 'hold', 'retry']) $(x).hidden = x !== id; };

function write(tone) {
  if (!made.has(tone)) {
    made.set(tone, fetch('api/try', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: said, tone, scene }) })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((d) => { if (!d?.reply) made.delete(tone); return d?.reply ? d : null; }));
  }
  return made.get(tone);
}

async function start(text) {
  said = text.replace(/\s+/g, ' ').trim().slice(0, 160);
  if (!said) { $('try-text').focus(); return; }
  const my = ++turn;
  made.clear();
  $('try-text').blur();
  only(null);
  $('starts').hidden = true;
  bubble('me', said);
  buddy.look(0.2, -0.45, 1200);
  const h = habits(said);
  $('traits').replaceChildren(...chips(h).map((t, i) => { const li = document.createElement('li'); li.textContent = t; li.style.animationDelay = `${0.2 + i * 0.12}s`; return li; }));
  $('traits').hidden = !$('traits').children.length;
  const about = sentence(h);
  if (about) {
    $('know').textContent = `„${about}“`;
    $('know-note').textContent = 'Tohle jde poznat z jedné tvojí zprávy. Po pár chatech ví víc a najdeš to v nastavení. Učení tam i vypneš.';
  }
  write('auto'); // ať je odpověď hotová, než člověk tlačítko podrží
  await wait(650);
  if (my !== turn) return;
  const dots = bubble('them', null);
  await wait(calm ? 300 : 1300);
  if (my !== turn) return;
  dots.remove();
  bubble('them', SCENES[scene].chat[1]);
  buddy.look(0, -0.5, 2500);
  only('hold');
}

let mine = null; // bublina s napsanou odpovědí
async function answer(tone) {
  const my = turn;
  const pills = [...$('moods').children];
  for (const p of pills) { p.setAttribute('aria-pressed', String(p.dataset.tone === tone)); p.disabled = true; }
  mine?.remove();
  only(null);
  buddy.mood('premysli');
  buddy.look(0.25, 0.3, 4000);
  mine = bubble('me', null);
  const [d] = await Promise.all([write(tone), wait(calm ? 0 : 480)]);
  if (my !== turn) return;
  mine.remove();
  for (const p of pills) p.disabled = false;
  if (!d) {
    mine = null;
    buddy.mood('sok');
    $('try-note').textContent = 'Nejde se připojit. Zkontroluj internet a zkus to znovu.';
    only('hold');
    return;
  }
  mine = bubble('me', d.reply);
  mine.classList.add('made');
  buddy.mood('smich');
  buddy.look(0.2, -0.45, 1600);
  setTimeout(() => { if (my === turn) buddy.mood('klid'); }, 2200);
  $('try-note').textContent = d.ready ? 'Připravená ukázka. Opravdové odpovědi píše umělá inteligence podle tvého chatu.' : 'Tohle napsala umělá inteligence podle tvojí zprávy. Nic z toho se neukládá.';
  $('moods').hidden = false;
  only('retry');
}

$('write').addEventListener('submit', (e) => { e.preventDefault(); start($('try-text').value); });
$('try-text').addEventListener('input', (e) => { // kouká na to, co člověk píše
  const r = e.target.getBoundingClientRect();
  buddy.lookAt(r.left + Math.min(r.width, e.target.value.length * 8.5), r.top, 2500);
});
$('starts').addEventListener('click', (e) => { const p = e.target.closest('.pill'); if (p) start(p.textContent); });
$('moods').addEventListener('click', (e) => {
  const p = e.target.closest('.pill');
  if (!p || p.disabled) return;
  answer(p.dataset.tone);
  const box = $('moods');
  box.scrollTo({ left: p.offsetLeft - (box.clientWidth - p.offsetWidth) / 2, behavior: 'smooth' });
});
const pill = (text, data) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'pill'; b.textContent = text; Object.assign(b.dataset, data); return b; };
function again() {
  turn += 1;
  mine = null;
  const s = SCENES[scene];
  talk.replaceChildren();
  bubble('them', s.chat[0]);
  talk.classList.toggle('mail', Boolean(s.mail));
  $('with').textContent = s.who;
  $('try-to').textContent = s.to;
  $('starts').replaceChildren(...s.starts.map((t) => pill(t)));
  $('moods').replaceChildren(...s.tones.map((t) => { const b = pill(TONE[t], { tone: t }); b.setAttribute('aria-pressed', String(t === 'auto')); return b; }));
  $('traits').hidden = true;
  $('try-note').textContent = 'Nic z\u00a0téhle zkoušky se neukládá.';
  $('try-text').value = '';
  $('moods').hidden = true;
  $('starts').hidden = false;
  buddy.mood('klid');
  only('write');
}
$('retry').addEventListener('click', () => { again(); if (!phone) $('try-text').focus(); });
$('scenes').replaceChildren(...Object.entries(SCENES).map(([id, s]) => { const b = pill(s.pick, { scene: id }); b.className = 'who-btn'; b.setAttribute('aria-pressed', String(id === scene)); return b; }));
$('scenes').addEventListener('click', (e) => {
  const p = e.target.closest('.who-btn');
  if (!p || p.dataset.scene === scene) return;
  scene = p.dataset.scene;
  for (const b of $('scenes').children) b.setAttribute('aria-pressed', String(b === p));
  again();
  buddy.blink();
  const box = $('scenes'); // na mobilu se řada posune, ať je vybrané vidět celé
  box.scrollTo({ left: p.offsetLeft - 20, behavior: calm ? 'auto' : 'smooth' });
});
again();
{
  const hold = $('hold');
  let timer = 0;
  const go = () => { clearTimeout(timer); timer = 0; hold.classList.remove('down'); navigator.vibrate?.(12); answer('auto'); };
  hold.addEventListener('pointerdown', () => { hold.classList.add('down'); buddy.lookAt(innerWidth / 2, hold.getBoundingClientRect().top, 1500); timer = setTimeout(go, 450); });
  for (const t of ['pointerup', 'pointerleave', 'pointercancel']) hold.addEventListener(t, () => { if (timer) { clearTimeout(timer); timer = 0; hold.classList.remove('down'); } });
  hold.addEventListener('click', () => { if (!hold.hidden) go(); }); // stačí i klepnout, nebo Enter
  hold.addEventListener('contextmenu', (e) => e.preventDefault());
}

// ---------- pozvánka ----------
/** Kdo už v tomhle prohlížeči otevřel nastavení, má tu rovnou svůj kód. Ostatním QR kód otevře web. */
async function invite(terms) {
  $('inv-p').textContent = `Ty dostaneš ${terms.me}\u00a0${odpovedi(terms.me)} zdarma, kamarád ${terms.friend}\u00a0navíc.${terms.off ? ` S\u00a0předplatným máš k\u00a0tomu ${terms.off}\u00a0% slevu na další platbu.` : ''}`;
  let mine = null;
  try {
    const post = (url, o) => fetch(url, { method: 'POST', ...o }).then((r) => (r.ok ? r.json() : null));
    let t = localStorage.getItem('codepsat_t');
    const web = localStorage.getItem('codepsat_web');
    if (!t && web) t = (await post('api/link', { headers: { 'X-Codepsat-Id': web } }))?.t;
    if (t) mine = (await post('api/account', { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t }) }))?.invite;
  } catch { /* soukromé okno nebo bez připojení */ }
  const link = mine?.url || `${location.origin}/`;
  $('inv-qr').src = mine ? `/qr.svg?p=${mine.code}` : '/qr.svg?k=web';
  $('inv-state').textContent = mine ? 'Tohle je tvoje pozvánka. Odměna přijde, až ji kamarád začne používat.' : 'Tenhle kód otevře web. Svoji pozvánku s odměnou najdeš v\u00a0nastavení: podrž tlačítko na ploše.';
  $('inv-send').addEventListener('click', async () => {
    if (navigator.share && phone) { try { await navigator.share({ text: 'Nevíš, co odepsat? codepsat to napíše tak, jak píšeš ty.', url: link }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(link); $('inv-send').textContent = 'Odkaz je zkopírovaný'; setTimeout(() => { $('inv-send').textContent = 'Poslat odkaz'; }, 2500); } catch { $('inv-state').textContent = link; }
  });
  $('pozvi').hidden = false;
}

// ---------- cena a učení ----------
(async () => {
  const s = await json('api/status');
  const free = s?.billing ? s.free : null;
  const gift = s?.invite && /(?:^|; )codepsat_p=/.test(document.cookie) ? s.invite.friend : 0; // přišel přes odkaz od kamaráda
  if (gift) $('cta-note').textContent = `Od kamaráda máš ${gift}\u00a0${odpovedi(gift)} navíc. Celkem ${free + gift} zdarma.`;
  else if (free) $('cta-note').textContent = `${free}\u00a0${odpovedi(free)} zdarma. Bez registrace.`;
  if (s?.invite) invite(s.invite);
  if (!s?.billing) return;
  for (const el of document.querySelectorAll('[data-billing]')) el.hidden = false;
  const plan = await json('api/plan');
  $('price-free').textContent = `${free === 1 ? 'První odpověď' : `${free < 5 ? 'První' : 'Prvních'} ${free}\u00a0${odpovedi(free)}`}, bez registrace a bez karty.`;
  if (plan?.available) {
    const [amount, ...every] = plan.label.split(' '); // „10 Kč měsíčně“: uvnitř částky je pevná mezera
    $('price-big').textContent = amount;
    $('price-unit').textContent = every.join(' ');
    $('price').hidden = false;
  }
  if (plan?.manage) $('price-plus').textContent += ' Zrušíš kdykoli v\u00a0nastavení.';
  $('pricing').hidden = false;
  $('menu-price').hidden = false;
})();

// Dřívější verze webu byla appka, která se ukládala do prohlížeče. Tady ji odhlásíme, ať neukazuje staré stránky.
navigator.serviceWorker?.getRegistrations().then((list) => list.forEach((r) => r.unregister())).catch(() => {});
