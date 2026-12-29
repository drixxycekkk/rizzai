// „Ty, nebo blynkr?“ Člověk odepíše na pět zpráv, blynkr na ně odepíše taky, jako on, a kamarádi hádají, kdo psal co.
// Dvě stejné černé bubliny, jedna z nich lže. Prozradí se očima: na úvodu je na chvilku otevře, když si myslí, že se nikdo nedívá,
// a když někoho nachytá, roztáhne se přes celou obrazovku a mrkne.
// Bubliny i oči jedou na pružinách (rozbor-oci.js). Když všechno stojí a nikdo nekouká, nic se nekreslí.
import { tvar, pruzina, hyb } from './rozbor-oci.js';
import { velkeOci } from './oci-platno.js';
import { ZPRAVY, NEJDELSI } from './ty-zpravy.js';
import { sfx } from './tech3-audio.js';
import { storka } from './ty-obrazek.js';

const $ = (id) => document.getElementById(id);
const page = $('ty'), html = document.documentElement, tma = $('tma'), A = $('A'), B = $('B');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const vlna = (s) => String(s).replace(/(^|\s)([aikosuvzAIKOSUVZ]) (?=\S)/g, '$1$2\u00a0');
const mez = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const BLUE = '#00C2F5';
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* soukromé okno */ } } };
const stav = (s) => { page.dataset.stav = s; };
const napis = (h, p = '') => { $('h').textContent = vlna(h); $('p').textContent = vlna(p); };
const pod = (t) => { $('pod').textContent = vlna(t); };
/** Tlačítka dole. co = [text, co udělá]; bez něj zmizí. */
let naHlavni = null, naVedle = null;
function tlacitka(hlavni, vedle) {
  for (const [b, x] of [[$('hlavni'), hlavni], [$('vedle'), vedle]]) { b.hidden = !x; if (x) b.textContent = x[0]; b.disabled = false; }
  naHlavni = hlavni?.[1]; naVedle = vedle?.[1];
}
$('hlavni').addEventListener('click', () => { sfx.click(true); naHlavni?.(); });
$('vedle').addEventListener('click', () => { sfx.tick(); naVedle?.(); });

// ---------- pohyb ----------
/** Věc na pružinách: kde je, jak je velká a jestli má oči. */
function hrac(e) {
  const c = e.querySelector('canvas'), g = c?.getContext('2d'), tv = c && tvar();
  const me = {
    e, tv, x: pruzina(0), y: pruzina(0), s: pruzina(1), vid: pruzina(0), oci: false, tuhost: 330, tlum: 25, w: 0, h: 0, hh: 20,
    zmer() {
      if (!c || e.hidden) return;
      const d = Math.min(devicePixelRatio || 1, 3); me.w = e.offsetWidth; me.h = e.offsetHeight;
      const [w, h] = [Math.round(me.w * d), Math.round(me.h * d)]; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } g.setTransform(d, 0, 0, d, 0, 0);
      me.hh = mez(Math.min(me.h * (me.h > 190 ? 0.14 : 0.1), me.w * 0.075), 11, 42);
    },
    /** Skočí na místo z velikosti `z`. */
    prijd(z = 0.5, dy = 30) { me.s.x = z; me.s.v = 0; me.s.c = 1; me.y.x = dy; me.y.v = 0; me.y.c = 0; me.x.x = me.x.c = 0; e.style.opacity = ''; rozbehni(); },
    otevri(nalada = 'klid') { me.oci = true; tv.nalada(nalada); tv.zavri(false); me.vid.c = 1; rozbehni(); },
    zavri() { me.vid.c = 0; rozbehni(); },
    krok(dt) {
      hyb(me.x, me.tuhost, me.tlum, dt); hyb(me.y, me.tuhost, me.tlum, dt); hyb(me.s, me.tuhost, me.tlum, dt);
      e.style.transform = `translate3d(${me.x.x.toFixed(2)}px, ${me.y.x.toFixed(2)}px, 0) scale(${me.s.x.toFixed(4)})`;
      let zije = [me.x, me.y, me.s].some((p) => Math.abs(p.x - p.c) > 0.0008 * (p === me.s ? 1 : 60) || Math.abs(p.v) > 0.01 * (p === me.s ? 1 : 60));
      if (!g) return zije;
      hyb(me.vid, 420, 34, dt);
      if (me.oci) {
        tv.krok(dt); g.clearRect(0, 0, me.w, me.h);
        const v = mez(me.vid.x);
        if (v > 0.02) { // víčka se rozevřou z rovné čárky
          g.save(); const x = me.w * 0.5, y = me.h * (me.h > 190 ? 0.36 : me.h > 128 ? 0.27 : 0.36);
          g.translate(x, y); g.scale(1, 0.06 + 0.94 * v); g.translate(-x, -y); g.globalAlpha = mez(v * 5); velkeOci(g, tv, x, y, me.hh, BLUE); g.restore();
        } else if (!me.vid.c) me.oci = false;
        zije = true;
      }
      return zije;
    },
  };
  return me;
}
const zpr = hrac($('zprava')), a = hrac(A), b = hrac(B), pis = hrac($('pis'));
const vsichni = [zpr, a, b, pis];

// velké oči ve tmě
const velke = { tv: tvar(), g: $('oci').getContext('2d'), okno: [0, 0, 0, 0, 40], ven: pruzina(0), zije: false, x: pruzina(0), y: pruzina(0), w: 0, h: 0, hh: 60, cte: 0, bdi: 0 }; // bdi: do kdy nemrká, ať mrknutí jedním okem není oběma
function zmerTmu() {
  const d = Math.min(devicePixelRatio || 1, innerWidth > 900 ? 1.5 : 2.5), c = $('oci');
  velke.w = innerWidth; velke.h = tma.offsetHeight || innerHeight; c.width = Math.round(velke.w * d); c.height = Math.round(velke.h * d); velke.g.setTransform(d, 0, 0, d, 0, 0);
  velke.hh = mez(Math.min(velke.w * 0.15, velke.h * 0.14), 34, 118);
}
function krokTmy(dt, now) {
  if (tma.hidden) return false;
  hyb(velke.ven, velke.ven.c ? 150 : 260, velke.ven.c ? 22 : 30, dt); hyb(velke.x, 60, 13, dt); hyb(velke.y, 60, 13, dt);
  const v = mez(velke.ven.x, 0, 1), [t, r, bt, l, rad] = velke.okno, k = 1 - v;
  tma.style.clipPath = v > 0.999 ? 'none' : `inset(${(t * k).toFixed(1)}px ${(r * k).toFixed(1)}px ${(bt * k).toFixed(1)}px ${(l * k).toFixed(1)}px round ${(rad + 20 * v * k * 4).toFixed(1)}px)`;
  if (velke.cte) { // čte: oči jedou po řádcích
    const u = ((now - velke.cte) / 900) % 1, radek = Math.floor((now - velke.cte) / 900) % 3;
    velke.tv.kouka(u < 0.86 ? -0.8 + 1.6 * (u / 0.86) : 0.8 - 1.6 * ((u - 0.86) / 0.14), 0.1 + radek * 0.28);
  }
  velke.tv.krok(dt); velke.g.clearRect(0, 0, velke.w, velke.h);
  if (v > 0.35) { velke.g.globalAlpha = mez((v - 0.35) * 3); velkeOci(velke.g, velke.tv, velke.w / 2 + velke.x.x, velke.h * 0.41 + velke.y.x, velke.hh, BLUE, velke.bdi > now); velke.g.globalAlpha = 1; }
  if (!velke.ven.c && v < 0.004) { tma.hidden = true; html.classList.remove('tmave'); return false; }
  return true;
}
/** Zčerná celá obrazovka. odkud = prvek, ze kterého se černá rozleje. */
function zatmi(odkud, text, nalada = 'klid') {
  const r = odkud.getBoundingClientRect();
  tma.hidden = false; zmerTmu();
  velke.okno = [r.top, innerWidth - r.right, velke.h - r.bottom, r.left, 44]; velke.ven.x = 0; velke.ven.v = 0; velke.ven.c = 1;
  velke.tv.nalada(nalada); velke.tv.zavri(false); velke.tv.kouka(0, 0); $('tmaT').textContent = vlna(text);
  html.classList.add('tmave'); barva('#000000'); rozbehni();
}
/** Tma se stáhne do prvku (nebo doprostřed). */
function rozsvit(kam) {
  const r = kam?.getBoundingClientRect() || { top: velke.h / 2, bottom: velke.h / 2, left: innerWidth / 2, right: innerWidth / 2 };
  velke.okno = [r.top, innerWidth - r.right, velke.h - r.bottom, r.left, 10]; velke.ven.c = 0; velke.cte = 0; $('tmaT').textContent = ''; barva(BLUE); rozbehni();
}
const barva = (c) => document.querySelector('meta[name=theme-color]').setAttribute('content', c);

let bezi = 0, minule = 0;
function rozbehni() { if (!bezi) { minule = performance.now(); bezi = requestAnimationFrame(snimek); } }
function snimek(now) {
  const dt = Math.min(0.05, (now - minule) / 1000); minule = now;
  let dal = krokTmy(dt, now);
  if (tma.hidden || velke.ven.x < 0.999) for (const h of vsichni) if (!h.e.hidden) dal = h.krok(dt) || dal;
  bezi = dal ? requestAnimationFrame(snimek) : 0;
}

/** Písmo odpovědi: co největší, aby se vešla do bubliny a nahoře zbylo místo na oči. */
function vejdi(e, text) {
  const s = e.querySelector('span'); s.textContent = vlna(text);
  const w = e.clientWidth, misto = e.clientHeight * (e.clientHeight > 190 ? 0.56 : e.clientHeight > 128 ? 0.47 : 0.6);
  let p = mez(Math.min(w * 0.125, e.clientHeight * 0.27), 19, 66);
  for (; p > 16; p *= 0.92) { s.style.fontSize = `${p.toFixed(1)}px`; if (s.offsetHeight <= misto && s.scrollWidth <= s.clientWidth + 1) break; }
}
const jak = (kolik) => $('jak').replaceChildren(...Array.from({ length: kolik }, () => el('li')));
const dilek = (i, cls) => { const li = $('jak').children[i]; if (li) li.className = cls; };

// ---------- úvod: jedna z bublin není ty ----------
let hlidka = 0; // číslo běžícího příběhu na úvodu
function vykukuje() {
  const my = ++hlidka, ok = () => my === hlidka;
  (async () => {
    await sleep(1500);
    for (let i = 0; ok(); i += 1) {
      const h = i % 3 === 1 ? a : b, druhy = h === a ? b : a; // většinou ta druhá, jednou ta první: ani tady to není jisté
      h.otevri('lest'); h.tv.kouka(0.75, 0.1); await sleep(760); if (!ok()) return;
      h.tv.kouka(-0.8, 0.1); await sleep(820); if (!ok()) return;
      h.tv.kouka(0, h === b ? -0.8 : 0.8); await sleep(620); if (!ok()) return; // na tu vedle
      h.tv.kouka(0, 0); h.tv.nalada('klid'); await sleep(900); if (!ok()) return; // a na tebe
      h.tv.spiklenec(520); await sleep(760); if (!ok()) return;
      h.zavri(); druhy.y.v -= 40; rozbehni(); await sleep(2600);
    }
  })();
}
/** Něco se pohnulo: rychle zavřít oči a tvářit se, že nic. */
function mrtvi() { if (page.dataset.stav !== 'uvod' && page.dataset.stav !== 'zvu') return; for (const h of [a, b]) if (h.vid.c) { h.zavri(); h.s.v -= 1.1; } }
addEventListener('pointerdown', () => { mrtvi(); });

function uvod(titul, text, tlacitko, dal, poznamka) {
  stav('uvod'); napis(titul, text); tlacitka([tlacitko, dal]); pod(poznamka); jak(0);
  $('zprava').hidden = $('pis').hidden = $('seznam').hidden = $('jmeno').hidden = true;
  for (const e of [A, B]) { e.hidden = false; e.className = 'odp'; e.tabIndex = -1; e.setAttribute('aria-hidden', 'true'); }
  requestAnimationFrame(() => { for (const h of [a, b]) h.zmer(); vejdi(A, 'jo kdy'); vejdi(B, 'mozna kam'); a.prijd(0.6, 40); setTimeout(() => b.prijd(0.6, 40), 90); vykukuje(); });
}

// ---------- psaní ----------
let moje = [];
const pole = $('text');
const rostu = () => { pole.style.height = 'auto'; pole.style.height = `${pole.scrollHeight}px`; $('dal').disabled = !pole.value.trim(); };
pole.addEventListener('input', rostu);
pole.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!$('dal').disabled) $('pis').requestSubmit(); } });
$('dal').addEventListener('mousedown', (e) => e.preventDefault()); // tlačítko nesmí poli vzít kurzor, zavřela by se klávesnice
$('pis').addEventListener('pointerdown', (e) => { if (e.target === $('pis')) { e.preventDefault(); pole.focus(); } });
function otazka(i) {
  const z = ZPRAVY[i], m = $('zprava');
  m.querySelector('small').textContent = `${z.kdo}, ${z.cas}`; m.querySelector('p').textContent = vlna(z.text);
  m.hidden = false; $('pis').hidden = false; pole.value = ''; rostu();
  pole.setAttribute('aria-label', `${z.kdo} píše: ${z.text} Tvoje odpověď`);
  for (let k = 0; k < ZPRAVY.length; k += 1) dilek(k, k < i ? 'hotovo' : k === i ? 'ted' : '');
  zpr.prijd(0.55, 34); pis.prijd(i ? 0.8 : 0.5, i ? 20 : 50); sfx.tick();
}
function pisu() {
  hlidka += 1; moje = []; stav('pis'); jak(ZPRAVY.length); tlacitka();
  A.hidden = B.hidden = $('seznam').hidden = $('jmeno').hidden = true;
  $('h').textContent = 'Odepiš na pět zpráv';
  pod('Nic nevymýšlej. Čím víc to budeš ty, tím hůř tě poznají.');
  otazka(0); pole.focus({ preventScroll: true }); vyska();
}
$('pis').addEventListener('submit', async (e) => {
  e.preventDefault();
  const said = pole.value.replace(/\s+/g, ' ').trim().slice(0, NEJDELSI);
  if (!said || page.dataset.stav !== 'pis' || moje.length >= ZPRAVY.length) return;
  moje.push(said); sfx.click(true); store.set('blynkr_ty', JSON.stringify(moje));
  const i = moje.length;
  if (i < ZPRAVY.length) { otazka(i); pole.focus({ preventScroll: true }); return; } // pole zůstává vybrané, ať se klávesnice mezi zprávami nezavírá
  dilek(i - 1, 'hotovo'); pole.blur(); await ucSe();
});

/** Tma, oči jedou po řádcích a blynkr mezitím píše. */
let hra = null;
async function ucSe() {
  stav('uci'); zatmi($('pis'), 'Učím se být ty', 'klid'); velke.cte = performance.now();
  const start = Date.now();
  const r = await post('/api/ty', { odpovedi: moje });
  await sleep(Math.max(0, 2300 - (Date.now() - start)));
  if (!r.ok) {
    velke.cte = 0; velke.tv.nalada('litost'); velke.tv.kouka(0, 0.3);
    $('tmaT').textContent = vlna(r.status === 429 ? 'Dneska už toho bylo moc' : r.status === 422 ? 'Na tohle odepsat neumím' : 'Teď mi to nejde');
    await sleep(1700); rozsvit(null); $('pis').hidden = $('zprava').hidden = true;
    uvod(r.status === 429 ? 'Zkus to zítra' : 'Ještě jednou?', r.status === 422 ? 'Napiš to slušněji a zkus to znovu.' : 'Odpovědi máš pořád tady, stačí to zkusit znovu.', r.status === 422 ? 'Odepsat znovu' : 'Zkusit znovu', r.status === 422 ? pisu : () => ucSe(), '');
    return;
  }
  hra = r.data;
  velke.cte = 0; velke.tv.kouka(0, 0); velke.tv.nalada('radost'); $('tmaT').textContent = 'Mám tě'; sfx.chime();
  await sleep(1050);
  hotovo(); rozsvit(null);
}

// ---------- co z toho vyšlo ----------
function hotovo() {
  stav('hotovo'); scrollTo(0, 0); jak(0);
  $('zprava').hidden = $('pis').hidden = A.hidden = B.hidden = true;
  napis('Tvoje jsou ty černé', 'Modré si vymyslel blynkr. Kamarádi uvidí obě černé a budou hádat, kdo je kdo.');
  $('seznam').hidden = false;
  $('seznam').replaceChildren(...ZPRAVY.map((z, i) => { const d = el('div', 'dvojice'); d.append(el('p', 'oni', z.text), el('p', 'ja', hra.o[i]), el('p', 'on', hra.a[i])); return d; }));
  $('jmeno').hidden = false; $('jm').value = store.get('blynkr_jm') || '';
  tlacitka(['Poslat kamarádům', posli], ['Odepsat znovu', pisu]);
  pod('Odpovědi uvidí každý, komu odkaz pošleš. Po měsíci a půl se smažou.');
  $('h').focus({ preventScroll: true });
}
$('jmeno').addEventListener('submit', (e) => { e.preventDefault(); $('jm').blur(); });
$('jm').addEventListener('input', () => { ulozeno = null; });
let ulozeno = null; // { zadano, jmeno, url }: sdílení jde na iPhonu jen hned po klepnutí, proto se podruhé neukládá
async function posli() {
  const jmeno = $('jm').value.replace(/\s+/g, ' ').trim();
  if (!jmeno) { const f = $('jmeno'); f.classList.remove('chybi'); void f.offsetWidth; f.classList.add('chybi'); $('jm').focus(); pod('Ještě jméno, ať vědí, koho mají hledat.'); return; }
  store.set('blynkr_jm', jmeno);
  if (ulozeno?.zadano !== jmeno) {
    $('hlavni').disabled = true;
    const r = await post('/api/ty/ulozit', { o: hra.o, a: hra.a, sw: hra.sw, podpis: hra.podpis, jmeno });
    $('hlavni').disabled = false;
    if (!r.ok) { pod(r.status === 400 ? 'Tohle jméno nejde použít, zkus jiné.' : 'Odkaz se teď nepovedl. Zkus to za chvíli.'); return; }
    ulozeno = { zadano: jmeno, jmeno: r.data.jmeno || jmeno, url: r.data.url };
  }
  const zprava = `${ulozeno.jmeno}, nebo blynkr? Poznáš, co psal člověk?`;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ text: zprava, url: ulozeno.url }); poPoslani(); return; } catch (e) {
      if (e.name === 'AbortError') return;
      if (e.name === 'NotAllowedError') { tlacitka(['Odkaz je hotový, poslat', posli], ['Odepsat znovu', pisu]); return; } // mezitím vypršelo klepnutí
    }
  }
  try { await navigator.clipboard.writeText(ulozeno.url); sfx.chime(); poPoslani('Odkaz je zkopírovaný. Vlož ho do chatu nebo do storky.'); } catch { pod(ulozeno.url); }
}
/** Hra je venku. Kdo má blynkr, může si odpovědi vzít do telefonu, ostatní si ho můžou přidat. */
function poPoslani(text) {
  const t = hra.uci && store.get('codepsat_t'); // uci = server umí odpovědi vzít jako vzory
  obrazek(); tlacitka(['Poslat dalším', posli], ['Obrázek do storky', doStorky]);
  pod(text || (t ? 'A teď ať tak píše i ve tvém telefonu.' : 'Takhle umí odepisovat i ve tvých skutečných chatech.'));
  const x = el(t ? 'button' : 'a', '', t ? 'Naučit' : 'Přidat do iPhonu');
  if (t) { x.type = 'button'; x.addEventListener('click', () => nauc(t, x)); } else x.href = '/navod';
  $('pod').append(' ', x);
}
async function nauc(t, tl) {
  tl.disabled = true;
  const r = await post('/api/vzor', { t, hra: hra.o });
  if (!r.ok) { tl.disabled = false; pod('Teď se to nepovedlo. Zkus to za chvíli.'); return; }
  store.set('blynkr_ty', ''); sfx.chime(); pod('Hotovo. Od další odpovědi tak píše i v chatech.');
}
/** Obrázek do storky musí být hotový dřív, než se na něj klepne: sdílet jde na iPhonu jen hned. */
let obraz = null, obrazPro = '';
function obrazek() {
  if (obraz && obrazPro === ulozeno.jmeno) return obraz;
  obrazPro = ulozeno.jmeno;
  // nejlíp vypadá zpráva, kde se obě odpovědi podobají délkou a není z nich román
  const i = ZPRAVY.map((_, k) => [Math.abs(hra.o[k].length - hra.a[k].length) + Math.max(0, hra.o[k].length + hra.a[k].length - 70) - Math.min(24, hra.o[k].length), k]).sort((x, y) => x[0] - y[0])[0][1];
  const logo = document.querySelector('.znak img');
  obraz = storka({ jmeno: ulozeno.jmeno, z: ZPRAVY[i], dve: hra.sw[i] ? [hra.a[i], hra.o[i]] : [hra.o[i], hra.a[i]], logo });
  obraz.catch(() => { obraz = null; });
  return obraz;
}
async function doStorky() {
  let f; try { f = await obrazek(); } catch { pod('Obrázek se nepovedl. Pošli radši odkaz.'); return; }
  navigator.clipboard?.writeText(ulozeno.url).catch(() => {}); // do storky se k němu lepí nálepka s odkazem
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); pod('Do storky k němu přidej nálepku Odkaz, máš ho zkopírovaný.'); } catch { /* zavřeno */ } return; }
  const x = el('a'); x.href = URL.createObjectURL(f); x.download = f.name; x.click(); setTimeout(() => URL.revokeObjectURL(x.href), 10000);
  pod('Obrázek je stažený a odkaz zkopírovaný.');
}

// ---------- hádá kamarád ----------
const VEDLE = ['To jsem byl já', 'A zase já', 'Kdepak. Já', 'Pořád já', 'Já. Pokaždé'];
let kolo = 0, hity = [], ceka = null;
function hadam() {
  hlidka += 1; for (const h of [a, b]) { h.zavri(); h.oci = false; h.vid.x = 0; }
  stav('hadej'); kolo = 0; hity = []; jak(ZPRAVY.length); tlacitka(); $('h').textContent = 'Kdo je člověk?';
  for (const e of [A, B]) { e.tabIndex = 0; e.removeAttribute('aria-hidden'); }
  kolecko();
}
function kolecko() {
  const z = ZPRAVY[kolo], m = $('zprava'), nahore = hra.sw[kolo];
  m.querySelector('small').textContent = `${z.kdo}, ${z.cas}`; m.querySelector('p').textContent = vlna(z.text); m.hidden = false;
  A.hidden = B.hidden = false; A.className = B.className = 'odp'; A.disabled = B.disabled = false; ceka = null;
  dilek(kolo, 'ted'); pod(kolo ? '' : 'Ťukni na člověka.');
  const texty = nahore ? [hra.a[kolo], hra.o[kolo]] : [hra.o[kolo], hra.a[kolo]];
  for (const [h, i] of [[a, 0], [b, 1]]) {
    h.oci = false; h.vid.x = h.vid.c = 0; h.zmer(); h.e.querySelector('canvas').getContext('2d').clearRect(0, 0, h.w, h.h);
    h.e.dataset.kdo = (i === 0) === nahore ? 'ai' : 'clovek'; h.e.querySelector('small').textContent = ''; vejdi(h.e, texty[i]); h.e.setAttribute('aria-label', texty[i]);
  }
  zpr.prijd(0.55, 30); a.s.x = b.s.x = 0.001; setTimeout(() => a.prijd(0.6, 34), 130); setTimeout(() => b.prijd(0.6, 34), 220); sfx.tick();
}
for (const h of [a, b]) {
  h.e.addEventListener('pointerdown', () => { if (page.dataset.stav === 'hadej' && !h.e.disabled) { h.s.c = 0.955; rozbehni(); } });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) h.e.addEventListener(ev, () => { if (h.s.c === 0.955) { h.s.c = 1; rozbehni(); } });
  h.e.addEventListener('click', () => tip(h));
}
async function tip(h) {
  if (page.dataset.stav !== 'hadej' || h.e.disabled) return;
  A.disabled = B.disabled = true;
  const druha = h === a ? b : a, ano = h.e.dataset.kdo === 'clovek', ja = ano ? druha : h; // ja = blynkr
  const [clovek, i] = [ano ? h : druha, kolo];
  hity.push(ano); sfx.click(true);
  // vteřinka napětí: obě se nadechnou
  h.s.c = 1.02; druha.s.c = 0.97; rozbehni(); await sleep(430);
  clovek.e.querySelector('small').textContent = hra.jmeno; ja.e.querySelector('small').textContent = 'blynkr'; ja.e.classList.add('ai');
  dilek(i, ano ? 'ano skok' : 'ne skok'); setTimeout(() => dilek(i, ano ? 'ano' : 'ne'), 260);
  if (ano) {
    clovek.e.classList.add('kdo'); ja.e.classList.add('kdo');
    ja.otevri('sok'); ja.tv.kouka(0, ja === b ? -0.7 : 0.7); clovek.s.c = 1.012; ja.s.c = 0.93; sfx.chime(); pod(`Jo, to je ${hra.jmeno}.`);
    await klid(560); ja.tv.nalada('litost'); ja.tv.kouka(0, 0.35); await klid(1150);
  } else {
    zatmi(ja.e, VEDLE[hity.filter((x) => !x).length - 1] || 'Já', 'klid'); sfx.click(true); pod('');
    await klid(560); velke.bdi = performance.now() + 1000; velke.tv.spiklenec(720); await klid(1350);
    A.hidden = B.hidden = $('zprava').hidden = true; // pod tmou se vymění kolo
  }
  kolo += 1;
  if (kolo < ZPRAVY.length) { kolecko(); if (!ano) rozsvit($('jak').children[i]); } else konec(!ano);
}
/** Čekání, které jde klepnutím přeskočit. */
const klid = (ms) => new Promise((ok) => { const t = setTimeout(ok, ms); ceka = () => { clearTimeout(t); ok(); }; });
tma.addEventListener('click', () => { if (page.dataset.stav === 'hadej') ceka?.(); });

const VERDIKT = (n, kdo) => [`Ani jednou. blynkr je víc ${kdo} než ${kdo}.`, `blynkr je víc ${kdo} než ${kdo}.`, 'Hod mincí by dopadl líp.', 'Víc než půlka. Ale těsně.', 'Skoro. Jednou tě to stejně dostalo.', `Dobře ty. Tobě ${kdo} jen tak nikdo nepodstrčí.`][n];
async function konec(potme) {
  const n = hity.filter(Boolean).length;
  stav('konec'); B.hidden = $('zprava').hidden = true; napis(`${n} z\u00a05`);
  // verdikt říká sám blynkr
  A.hidden = false; A.className = 'odp ai'; A.disabled = true; A.querySelector('small').textContent = '';
  a.oci = false; a.vid.x = a.vid.c = 0; a.zmer(); vejdi(A, VERDIKT(n, hra.jmeno)); A.setAttribute('aria-label', VERDIKT(n, hra.jmeno));
  a.prijd(0.5, 50); setTimeout(() => { if (page.dataset.stav !== 'konec') return; a.otevri(n >= 4 ? 'litost' : n === 3 ? 'klid' : 'radost'); a.tv.kouka(0, n >= 4 ? 0.3 : 0); }, 420);
  tlacitka(['A poznají tebe?', () => { history.replaceState(null, '', '/ty'); hra = null; pisu(); }], ['Poslat výsledek', () => vysledek(n)]);
  pod(''); $('h').focus({ preventScroll: true });
  if (potme) rozsvit($('jak').children[4]);
  if (n >= 4) sfx.chime();
  if (hra.id && store.get(`ty_${hra.id}`)) { kolik(hra); return; } // podruhé se to nepočítá
  if (!hra.id) return;
  store.set(`ty_${hra.id}`, '1');
  const r = await post(`/api/ty/${hra.id}/konec`, { trefy: hity });
  if (r.ok && page.dataset.stav === 'konec') kolik(r.data);
}
/** Kolik lidí už hádalo a jak jim to šlo. Z pár lidí by číslo nic neříkalo. */
function kolik({ hralo, trefy }) {
  if (hralo >= 3) pod(`Zatím hádalo ${hralo} lidí a člověka poznali v ${Math.round((100 * trefy.reduce((x, y) => x + y, 0)) / (hralo * trefy.length))} případech ze 100.`);
}
async function vysledek(n) {
  const text = `${hra.jmeno}, nebo blynkr? Mám ${n} z 5. Kolik dáš ty?`, url = location.href;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(`${text} ${url}`); sfx.chime(); pod('Zkopírováno. Stačí vložit do chatu.'); } catch { pod(url); }
}

// ---------- společné ----------
async function post(url, body) {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout?.(25000) });
    return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) };
  } catch { return { ok: false, status: 0, data: {} }; }
}
/** S otevřenou klávesnicí je vidět jen kus stránky: hra se do něj musí vejít celá. */
function vyska() {
  const v = window.visualViewport, pise = page.dataset.stav === 'pis' && document.activeElement === pole;
  page.style.setProperty('--vyska', v && pise && v.height < innerHeight - 80 ? `${Math.round(v.height)}px` : '');
  if (pise) scrollTo(0, 0);
}
window.visualViewport?.addEventListener('resize', vyska);
pole.addEventListener('focus', () => setTimeout(vyska, 60)); pole.addEventListener('blur', () => setTimeout(vyska, 60));
// bublina mění výšku i sama, třeba když pod ní přibude řádek textu: písmo a oči se srovnají s ní
const hlidac = new ResizeObserver((list) => { for (const x of list) { const h = x.target === A ? a : b; if (h.e.hidden || (h.e.offsetWidth === h.w && h.e.offsetHeight === h.h)) continue; h.zmer(); vejdi(h.e, h.e.querySelector('span').textContent); rozbehni(); } });
hlidac.observe(A); hlidac.observe(B);
let zmenaT = 0;
addEventListener('resize', () => { clearTimeout(zmenaT); zmenaT = setTimeout(() => {
  if (!tma.hidden) zmerTmu();
  for (const h of [a, b]) if (!h.e.hidden) { h.zmer(); vejdi(h.e, h.e.querySelector('span').textContent); }
  rozbehni();
}, 80); });
addEventListener('pageshow', (e) => { if (e.persisted) rozbehni(); });

// ---------- start ----------
const poslana = document.querySelector('meta[name=hra]').content;
if (poslana && poslana !== 'neni' && !poslana.startsWith('%')) { try { hra = JSON.parse(poslana); } catch { hra = null; } }
if (hra) uvod(`${hra.jmeno}, nebo blynkr?`, 'Pět zpráv, na každou dvě odpovědi. Jednu psal člověk, druhou AI. Poznáš, která je která?', 'Hádat', hadam, '');
else if (poslana === 'neni') uvod('Tahle hra už skončila', 'Můžeš si ale založit vlastní. Odepiš na pět zpráv a kamarádi budou hádat, co psal člověk a co blynkr.', 'Jdu na to', pisu, 'Minuta. Bez registrace.');
else uvod('Poznají tě kamarádi?', 'Odepiš na pět zpráv. blynkr na ně odepíše taky, jako ty. Kamarádi hádají, kdo psal co.', 'Jdu na to', pisu, 'Minuta. Bez registrace.');
