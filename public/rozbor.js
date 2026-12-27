// /rozbor: člověk vybere nahrávku obrazovky, pár screenshotů nebo export z WhatsAppu, telefon z toho složí celý chat a AI ho rozebere.
// Video ani export telefon neopustí. Na server jdou jen kusy chatu jako obrázky a nakonec přepis, server si nenechá nic.
// Po rozboru se člověk ptá sám, jednu otázku po druhé. Každá je vlastní rozbor téhož chatu, telefon si ho proto do zavření okna drží.
import { readMovie, readStills, sidesOf } from './rozbor-film.js';
import { textZ, exportZ, konecZ, cisla } from './rozbor-wa.js';
import { souboj } from './rozbor-souboj.js';
import { tvar, kresliOci } from './rozbor-oci.js';
import { obrazek } from './rozbor-obrazek.js';
import { sfx } from './tech3-audio.js';

const $ = (id) => document.getElementById(id);
const html = document.documentElement;
const page = $('page');
const bubliny = souboj({ vyhra: () => sfx.click(true), ptej: zeptej, posli });
const KEY = 'blynkr_rozbor';
const kept = {
  get: () => { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } },
  set: (v) => { try { if (v) sessionStorage.setItem(KEY, JSON.stringify(v)); else sessionStorage.removeItem(KEY); } catch { /* soukromé okno */ } },
};
const cislo = (n) => n.toLocaleString('cs-CZ');
const zprav = (n) => `${cislo(n)}\u00a0${n === 1 ? 'zpráva' : n >= 2 && n <= 4 ? 'zprávy' : 'zpráv'}`;
const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; };
const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
/** Jednopísmenné předložky a spojky nezůstanou viset na konci řádku. Jen v tom, co se čte, ne ve zprávách ke zkopírování. */
const vlnka = (t) => { const x = /(^|[\s„(])([aikosuvz]) (?=\S)/gi; return String(t ?? '').replace(x, '$1$2\u00a0').replace(x, '$1$2\u00a0'); }; // dvakrát kvůli „a v“
/** Jméno do obří bubliny: bez emoji a příjmení, ať se vejde. */
function kratke(jmeno) {
  const t = String(jmeno || '').replace(/[^\p{L}\p{N}\s.'’_-]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (t.length <= 12) return t || 'Protějšek';
  const w = t.split(' ');
  const k = w[0].length > 2 && !w[0].endsWith('.') ? w[0] : w.slice(0, 2).join(' '); // „MUDr. Novák“ ani „Al Bundy“ se na první slovo zkrátit nedá
  return k.length <= 16 ? k : `${k.slice(0, 15)}…`;
}

// ---------- co je zrovna vidět ----------
function stav(name, { head, lead = '' } = {}) {
  page.dataset.stav = name;
  page.classList.remove('bez');
  html.classList.remove('snap', 'volne');
  if (head) $('head').textContent = head;
  $('lead').textContent = lead;
  $('lead').hidden = !lead;
  $('okno').hidden = name !== 'cte';
  $('upload').hidden = name !== 'start' && name !== 'chyba';
  $('kdo').hidden = name !== 'kdo';
  $('cesta').hidden = name !== 'hotovo';
  $('again').hidden = name === 'start';
}
const nahoru = () => scrollTo({ top: 0, behavior: 'instant' });

const PROBLEM = {
  neni_chat: ['Chat na tom není vidět', 'Nahraj obrazovku, jak projíždíš jednu otevřenou konverzaci.'],
  malo: ['Tohle je málo', 'Z\u00a0pár zpráv se toho moc poznat nedá. Projeď delší kus chatu.'],
  skupina: ['Skupinu neumím', 'Rozsoudím jen dva. Vyber jiný chat.'],
  video: ['Tohle video neumím přečíst', 'Zkus nahrávku obrazovky z iPhonu nebo pár screenshotů chatu.'],
  obrazek: ['Tenhle obrázek neumím přečíst', 'Zkus screenshot chatu nebo nahrávku obrazovky.'],
  soubor: ['Tohle neumím přečíst', 'Vyber nahrávku obrazovky, screenshoty nebo export z WhatsAppu.'],
  export: ['Tohle není export z WhatsAppu', 'Ve WhatsAppu otevři chat, klepni na jméno a dej Exportovat chat.'],
  dnes_dost: ['Pro dnešek je dost', 'Víc rozborů za den to zatím nedá. Zkus to zítra.'],
  vypnuto: ['Rozbor je teď vypnutý', 'Zkus to později.'],
  refusal: ['Tenhle chat AI rozebrat nechce', 'Zkus jiný.'],
  offline: ['Nejde se připojit', 'Zkontroluj internet a zkus to znovu.'],
};
let zkusit = null; // co udělá „Zkusit znovu“, když jde navázat

function chyba(code, retry = null) {
  const [head, lead] = PROBLEM[code] || ['Rozbor se nepovedl', 'Zkus to ještě jednou.'];
  nahoru();
  stav('chyba', { head, lead });
  zkusit = retry;
  $('znovu').hidden = !retry;
  $('drop-label').textContent = 'Nahrát jiný chat';
  bubliny.hadka({ otazky: false, slova: ['to ty', 'ne, to ty'] });
  $('head').textContent = head;
  $('head').focus({ preventScroll: true });
}

// ---------- okno s chatem ----------
/** Nejdřív ukazuje snímky tak, jak je telefon čte, pak pomalu projíždí složený chat od nejstarší zprávy. */
const okno = (() => {
  const c = $('pas');
  const g = c.getContext('2d');
  let strips = [];
  let timer = 0;
  let at = 0;
  let shown = 0;
  const loop = (now) => {
    timer = requestAnimationFrame(loop);
    const dt = Math.min(50, now - (loop.last || now));
    loop.last = now;
    const all = strips.reduce((n, s) => n + s.height, 0);
    if (!all) return;
    at = (at + dt * 0.5) % Math.max(1, all - c.height * 0.5);
    let y = -at;
    g.fillStyle = '#0B0C0E';
    g.fillRect(0, 0, c.width, c.height);
    for (const s of strips) { if (y < c.height && y + s.height > 0) g.drawImage(s, 0, Math.round(y)); y += s.height; }
  };
  return {
    start() { strips = []; at = 0; shown = 0; g.fillStyle = '#0B0C0E'; g.fillRect(0, 0, c.width, c.height); },
    frame(source) { shown += 1; if (shown % 4 === 1) { try { g.drawImage(source, 0, 0, c.width, c.height); } catch { /* snímek už zmizel */ } } },
    chat(list) { strips = list; at = 0; loop.last = 0; cancelAnimationFrame(timer); timer = requestAnimationFrame(loop); },
    stop() { cancelAnimationFrame(timer); strips = []; },
  };
})();

// ---------- čtení ----------
let beh = null; // právě běžící rozbor; nový ho zruší

async function post(url, options, signal) {
  let r;
  try { r = await fetch(url, { method: 'POST', signal, ...options }); } catch (e) { throw signal?.aborted ? e : Object.assign(new Error('síť'), { code: 'offline' }); }
  if (r.ok) return r;
  const d = await r.json().catch(() => ({}));
  throw Object.assign(new Error(d.code || r.status), { code: d.code || 'chyba', status: r.status });
}

/** Úseky, které na sebe v nahrávce nenavázaly, se můžou kouskem překrývat. Stejné zprávy na švu se nechají jen jednou. */
function spoj(a, b) {
  const same = (x, y) => x[0] === y[0] && x[1] === y[1];
  for (let n = Math.min(40, a.length, b.length); n > 0; n -= 1) {
    if (n === 1 && a.at(-1)[1].length < 12) break;
    let ok = true;
    for (let i = 0; i < n && ok; i += 1) ok = same(a[a.length - n + i], b[i]);
    if (ok) return [...a, ...b.slice(n)];
  }
  return [...a, ...b];
}

/** Začátek čtení: okno, kde poletí chat, a pod ním počty zpráv. */
function cti(jmeno) {
  sfx.shutter();
  nahoru();
  stav('cte', { head: 'Čtu váš chat', lead: 'Nech stránku otevřenou, za chvilku to máš.' });
  okno.start();
  bubliny.cte(jmeno && kratke(jmeno));
}

async function take(list) {
  const files = [...(list || [])];
  if (!files.length) return;
  const wa = files.find((f) => /\.(zip|txt)$/i.test(f.name) || /^(application\/(x-)?zip|text\/plain)/.test(f.type));
  if (wa) { vezmiExport(wa); return; }
  const movie = files.find((f) => f.type.startsWith('video/') || /\.(mov|mp4|m4v)$/i.test(f.name));
  const stills = movie ? [] : files.filter((f) => f.type.startsWith('image/')).sort((a, b) => a.lastModified - b.lastModified || a.name.localeCompare(b.name, 'cs', { numeric: true }));
  if (!movie && !stills.length) { chyba('soubor'); return; }
  beh?.abort();
  beh = new AbortController();
  const { signal } = beh;
  kept.set(null);
  cti();
  const pust = rozsvit();
  try {
    const { id, kusu } = await (await post('api/rozbor/zacatek', {}, signal)).json();
    const pieces = [];
    const jobs = [];
    let busy = 0;
    const queue = [];
    let moc = false;
    const count = (k) => pieces.reduce((n, p) => n + (p.radky?.filter((r) => r[0] === k).length || 0), 0);
    const pump = () => { while (busy < 5 && queue.length) { busy += 1; queue.shift()().finally(() => { busy -= 1; pump(); }); } };
    const send = async (p, blob) => {
      for (let i = 0; ; i += 1) {
        try {
          const d = await (await post('api/rozbor/kus', { headers: { 'content-type': 'image/jpeg', 'x-rozbor': id, 'x-strany': p.sides }, body: blob }, signal)).json();
          Object.assign(p, d);
          const jm = pieces.map((x) => x.jmeno).find(Boolean);
          bubliny.pocty(count('L'), count('P'), jm && kratke(jm));
          return;
        } catch (e) {
          if (signal.aborted || ['stary_listek', 'vypnuto', 'moc_kusu'].includes(e.code)) throw e;
          if (i >= 3) { if (e.code === 'offline') throw e; p.radky = []; p.lost = true; return; } // jeden nepřečtený kus rozbor nezastaví
          await wait(900 * (i + 1));
        }
      }
    };
    const onPiece = ({ run, y, canvas }) => {
      const p = { run, y, sides: sidesOf(canvas) };
      if (kusu > 0 && pieces.length >= kusu) { moc = true; canvas.width = 0; return; } // delší chat se přečte jen po strop
      if (pieces.length < 30) { // do okna jich stačí třicet, na víc telefon nemusí mít paměť
        p.small = document.createElement('canvas');
        p.small.width = 600;
        p.small.height = Math.round((canvas.height / canvas.width) * 600);
        p.small.getContext('2d').drawImage(canvas, 0, 0, 600, p.small.height);
      }
      pieces.push(p);
      const blob = new Promise((ok) => { canvas.toBlob((b) => { canvas.width = 0; ok(b); }, 'image/jpeg', 0.8); }); // iPhone paměť plátna jinak drží dál
      jobs.push(new Promise((ok, no) => {
        queue.push(async () => { try { await send(p, await blob); ok(); } catch (e) { no(e); } });
      }));
      jobs.at(-1).catch(() => {}); // chyba se vyřídí až u všech najednou
      pump();
    };
    const options = { onPiece, onFrame: (source) => okno.frame(source), signal };
    let up;
    try { ({ up } = movie ? await readMovie(movie, options) : await readStills(stills, options)); } catch (e) { throw signal.aborted || e.code === 'obrazek' ? e : Object.assign(e, { code: 'video' }); }
    if (!pieces.length) throw Object.assign(new Error('nic'), { code: 'video' });
    pieces.sort((a, b) => (up ? b.run - a.run : a.run - b.run) || a.y - b.y);
    okno.chat(pieces.map((p) => p.small).filter(Boolean));
    await Promise.all(jobs);
    if (signal.aborted) return;
    const good = pieces.filter((p) => p.chat !== false && p.radky?.length);
    if (!good.length) throw Object.assign(new Error('není chat'), { code: 'neni_chat' });
    if (good.filter((p) => p.skupina).length > good.length / 3) throw Object.assign(new Error('skupina'), { code: 'skupina' });
    const byRun = new Map();
    for (const p of good) byRun.set(p.run, [...(byRun.get(p.run) || []), ...p.radky]);
    const radky = [...byRun.values()].reduce(spoj);
    const jmeno = good.map((p) => p.jmeno).find(Boolean) || '';
    const vysek = !moc && (pieces.some((p) => p.lost) || byRun.size > 2); // kus chatu v nahrávce chybí
    await rozeber({ id, radky, jmeno, vysek }, signal);
  } catch (e) {
    if (signal.aborted) return;
    chyba(e.code === 'stary_listek' ? '' : e.code, ['offline', 'chyba', 'stary_listek'].includes(e.code) || !PROBLEM[e.code] ? () => take(files) : null);
  } finally {
    pust();
    okno.stop();
  }
}

/** Displej při čtení nezhasne: iPhone by stránku uspal a čtení by se zastavilo. Vrací, čím to zase pustit. */
function rozsvit() {
  let lock = null;
  let konec = false;
  navigator.wakeLock?.request('screen').then((l) => { lock = l; if (konec) l.release(); }).catch(() => {});
  return () => { konec = true; lock?.release().catch(() => {}); };
}

// ---------- export z WhatsAppu ----------
async function vezmiExport(file) {
  beh?.abort();
  beh = new AbortController();
  const { signal } = beh;
  kept.set(null);
  cti();
  try {
    const chat = exportZ(await textZ(file), file.name);
    if (signal.aborted) return;
    if (chat.skupina) throw Object.assign(new Error('skupina'), { code: 'skupina' });
    if (chat.jmena.length < 2 || chat.zpravy.length < 12) throw Object.assign(new Error('málo'), { code: 'malo' });
    if (chat.druhy >= 0) { await pustExport(chat, 1 - chat.druhy, signal); return; }
    stav('kdo', { head: 'Kdo z\u00a0toho jsi ty?', lead: 'Ťukni na sebe.' }); // ze jména souboru to poznat nejde
    [...$('kdo').children].forEach((b, i) => { b.textContent = chat.jmena[i]; b.onclick = () => pustExport(chat, i, signal); });
    bubliny.kdo(kratke(chat.jmena[0]), kratke(chat.jmena[1]));
    $('head').focus({ preventScroll: true });
  } catch (e) { if (!signal.aborted) chyba(e.code || 'export'); }
}

async function pustExport(chat, ja, signal) {
  const { radky, left } = konecZ(chat.zpravy, ja);
  const spocteno = cisla(chat.zpravy, ja);
  cti(chat.jmena[1 - ja]);
  okno.chat(nakresli(radky.slice(-60)));
  bubliny.pocty(spocteno.oni, spocteno.ja);
  const pust = rozsvit();
  try {
    const { id } = await (await post('api/rozbor/zacatek', {}, signal)).json();
    await rozeber({ id, radky, left, jmeno: chat.jmena[1 - ja], cisla: spocteno, okno: 2200 }, signal);
  } catch (e) {
    if (!signal.aborted) chyba(e.code, PROBLEM[e.code] && e.code !== 'offline' ? null : () => { beh = new AbortController(); pustExport(chat, ja, beh.signal); });
  } finally { pust(); okno.stop(); }
}

/** Export obrázek nemá, konec chatu se proto do okna nakreslí. */
function nakresli(radky) {
  const Q = 1.5; // okno je 600 bodů široké, počítá se se čtyřmi sty
  const FONT = '500 17px -apple-system, system-ui, sans-serif';
  const g0 = document.createElement('canvas').getContext('2d');
  g0.font = FONT;
  const rows = radky.map(([k, t]) => {
    if (k === 'T') return { k, h: 44, lines: [t] };
    const lines = [''];
    for (const word of t.slice(0, 400).split(' ')) {
      const longer = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
      if (g0.measureText(longer).width <= 264) lines[lines.length - 1] = longer; else lines.push(word);
    }
    return { k, lines, h: lines.length * 22 + 23, w: Math.min(294, Math.max(...lines.map((l) => g0.measureText(l).width)) + 30) };
  });
  const out = [];
  while (rows.length) { // po pásech, jedno dlouhé plátno by iPhone neunesl
    const part = rows.splice(0, 20);
    const c = document.createElement('canvas');
    c.width = 400 * Q;
    c.height = Math.round(part.reduce((n, r) => n + r.h, 0) * Q);
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.scale(Q, Q);
    let y = 0;
    for (const r of part) {
      if (r.k === 'T') { g.font = '600 13px -apple-system, system-ui, sans-serif'; g.fillStyle = '#6B6E76'; g.textAlign = 'center'; g.fillText(r.lines[0], 200, y + 28); } else {
        const x = r.k === 'P' ? 400 - 14 - r.w : 14;
        g.fillStyle = r.k === 'P' ? '#00C2F5' : '#E9E9EB';
        g.beginPath();
        g.roundRect(x, y, r.w, r.h - 5, 19);
        g.fill();
        g.font = FONT; g.fillStyle = '#000'; g.textAlign = 'left';
        r.lines.forEach((l, i) => g.fillText(l, x + 15, y + 26 + i * 22, 266));
      }
      y += r.h;
    }
    out.push(c);
  }
  return out;
}

// ---------- rozbor ----------
async function rozeber(chat, signal) {
  const v = { P: 0, L: 0, T: 0 };
  for (const [k] of chat.radky) v[k] += 1;
  const { ja, oni } = chat.cisla || { ja: v.P, oni: v.L };
  const premyslej = () => {
    if (signal.aborted || page.dataset.stav === 'mysli') return;
    okno.stop();
    stav('mysli', { head: 'Kdo z\u00a0vás to\u00a0kazí?', lead: `${zprav(ja + oni)} přečteno. ${chat.left ? `Rozebírám posledních ${cislo(v.P + v.L)}.` : 'Porota se radí.'}` });
    bubliny.mysli(kratke(chat.jmeno));
  };
  // export je přečtený hned, chat má ale chvilku proletět oknem
  const pockat = setTimeout(premyslej, chat.okno || 0);
  const info = { jmeno: chat.jmeno, ja, oni, vysek: chat.vysek, cisla: chat.cisla, konec: chat.left ? v.P + v.L : 0 };
  let done = null;
  try {
    const r = await post('api/rozbor/vysledek', { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: chat.id, radky: chat.radky, jmeno: chat.jmeno, left: chat.left, cisla: chat.cisla }) }, signal);
    const reader = r.body.getReader();
    const text = new TextDecoder();
    let rest = '';
    const part = {};
    for (;;) {
      const { value, done: end } = await reader.read();
      rest += end ? '' : text.decode(value, { stream: true });
      const lines = rest.split('\n');
      rest = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        const d = JSON.parse(line);
        if (d.cast === 'chyba') throw Object.assign(new Error(d.code), { code: d.code });
        if (d.cast === 'konec') { done = d.v; continue; }
        if (!('v' in d)) continue;
        if (d.cast === 'ty' || d.cast === 'druhy') (part[d.cast] ||= []).push(d.v); else part[d.cast] = d.v;
        if (part.jednou_vetou) { clearTimeout(pockat); ukaz(part, info, false); }
      }
      if (end) break;
    }
    if (!done) throw Object.assign(new Error('nedopsáno'), { code: 'chyba' });
  } catch (e) {
    clearTimeout(pockat);
    if (signal.aborted) return;
    chyba(e.code || 'offline', PROBLEM[e.code] && e.code !== 'offline' ? null : () => { beh = new AbortController(); rozeber({ ...chat, okno: 0 }, beh.signal); });
    return;
  }
  ptame = { id: chat.id, radky: chat.radky, jmeno: chat.jmeno, left: chat.left, cisla: chat.cisla };
  hotovo = { v: done, info };
  ukaz(done, info, true);
  uloz();
  sfx.chime();
}

// ---------- otázky po rozboru: každá je vlastní rozbor ----------
let ptame = null; // chat, nad kterým se člověk ptá: přesně to, co šlo na rozbor
let hotovo = null;
let fronta = Promise.resolve(); // AI řeší jednu otázku po druhé
const uloz = () => kept.set({ ...hotovo, chat: ptame, padlo: bubliny.padlo });
const NEJDE = {
  dnes_dost: 'Na dnešek je otázek dost. Zkus to zítra.',
  dost_otazek: 'Na tenhle chat už je otázek dost.',
  refusal: 'Na tohle AI odpovědět nechce. Zkus to jinak.',
  prazdna: 'Tomuhle nerozumím. Zkus to napsat celou větou.',
  offline: 'Nejde se připojit. Zkontroluj internet.',
  vypnuto: 'Otázky jsou teď vypnuté. Zkus to později.',
};

function zeptej(k) {
  const { signal } = (beh ||= new AbortController());
  fronta = fronta.then(async () => {
    if (signal.aborted) return;
    const dotaz = () => post('api/rozbor/otazka', { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...ptame, otazka: k.id || k.otazka, padlo: bubliny.padlo.map((x) => ({ otazka: x.otazka, proc: x.v.proc })) }) }, signal);
    try {
      let r;
      try { r = await dotaz(); } catch (e) {
        if (e.code !== 'stary_listek') throw e;
        ptame.id = (await (await post('api/rozbor/zacatek', {}, signal)).json()).id; // lístek platí půl hodiny od poslední otázky
        r = await dotaz();
      }
      const v = await r.json();
      if (v.kdo === 'vazne') { hotovo.v = { ...hotovo.v, vazne: v }; page.dataset.stav = ''; ukaz(hotovo.v, hotovo.info, true); uloz(); return; } // tady už nejde o souboj
      bubliny.verdikt(k, { ...v, proc: vlnka(v.proc) });
      uloz();
      setTimeout(() => verdiktObrazek(k).catch(() => {}), 2600); // ať je po ťuknutí na Poslat dál hned
    } catch (e) { if (!signal.aborted) bubliny.nejde(k, NEJDE[e.code] || 'Tohle se nepovedlo. Zkus to ještě jednou.'); }
  });
}

/** Obrázek verdiktu, každý se kreslí jen jednou. Součet se mění s každou otázkou, ten vždycky znovu. */
function verdiktObrazek(k) {
  const novy = () => obrazek({ otazka: k.otazka, id: k.id, v: k.v, jmena: bubliny.jmena, tituly: bubliny.tituly, oci: bubliny.oci, logo: document.querySelector('.brand-link img') });
  if (!k.v) return novy();
  if (k.obrazV !== k.v) { k.obrazV = k.v; k.obraz = novy(); k.obraz.catch(() => { k.obrazV = null; }); }
  return k.obraz;
}
/** Pošle verdikt dál jako obrázek. Kde systém sdílet neumí, tam se stáhne. */
async function posli(k, tlacitko) {
  const napis = (t) => { tlacitko.textContent = t; setTimeout(() => { tlacitko.textContent = 'Poslat dál'; }, 2400); };
  try {
    const blob = await verdiktObrazek(k);
    const soubor = new File([blob], 'blynkr.jpg', { type: 'image/jpeg' });
    if (navigator.canShare?.({ files: [soubor] })) {
      try { await navigator.share({ files: [soubor] }); return; } catch (e) { if (e.name === 'AbortError') return; if (e.name === 'NotAllowedError' && k.v) { napis('Ještě jednou'); return; } } // Safari chce čerstvé ťuknutí, obrázek už je hotový
    }
    const a = el('a'); a.href = URL.createObjectURL(blob); a.download = 'blynkr.jpg'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    napis('Staženo');
  } catch { napis('Nejde to, udělej screen'); }
}

// ---------- výsledek ----------
const bublina = (k, t, more = '') => el('p', `say ${k === 'P' ? 'me' : 'them'}${more}`, t);
const doba = (m) => (m < 1 ? 'hned' : m < 60 ? `za ${m}\u00a0min` : `za ${(m / 60).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })}\u00a0h`);

/** Otázky, na které stačí spočítat zprávy. Ty z exportu znají i časy. */
function pocitane({ ja, oni, cisla: c }) {
  const out = [{ otazka: 'Kdo víc píše?', L: zprav(oni), P: zprav(ja), podil: oni / (ja + oni) }];
  if (c?.prvni && c.prvni[0] + c.prvni[1]) out.push({ otazka: 'Kdo se ozve první?', L: `${cislo(c.prvni[1])}×`, P: `${cislo(c.prvni[0])}×`, pozn: 'po dlouhém tichu', podil: c.prvni[1] / (c.prvni[0] + c.prvni[1]) });
  if (c?.odpoved) out.push({ otazka: 'Kdo odepisuje rychleji?', L: doba(c.odpoved[1]), P: doba(c.odpoved[0]), pozn: 'obvykle', podil: (c.odpoved[0] + 1) / (c.odpoved[0] + c.odpoved[1] + 2) });
  return out;
}

/** Jedna věc, kterou někdo kazí: co dělá, na čem je to vidět a co místo toho. */
function vec(x, side) {
  const box = el('article', 'vec');
  const talk = el('div', 'talk');
  for (const q of x.dukaz) talk.append(bublina(q.k, q.t));
  box.append(el('h3', '', vlnka(x.co)), talk);
  if (x.jinak) {
    const fix = el('div', 'jinak');
    fix.append(el('b', '', side === 'ty' ? (x.zprava ? 'Příště napiš' : 'Příště') : (x.zprava ? 'Zkus na to napsat' : 'Co s tím')));
    fix.append(x.zprava ? bublina('P', x.jinak, ' made') : el('p', '', vlnka(x.jinak)));
    box.append(fix);
  }
  return box;
}

function pomoc({ rekni, linky }) {
  const box = el('div', 'deska cerna sama pomoc');
  box.append(el('p', '', vlnka(rekni)));
  for (const l of linky) {
    const a = el('a');
    a.href = `tel:${l.cislo.replace(/\s/g, '')}`;
    a.append(el('b', '', l.cislo), `${l.kdo} `, el('small', '', l.jak));
    box.append(a);
  }
  return box;
}

/** Tvář bubliny i nad jejím rozborem: kouká do toho, co je pod ní, občas na tebe. */
const tvare = [];
function oci(barva) {
  const c = el('canvas', 'oci'); c.setAttribute('aria-hidden', 'true');
  tvare.push({ c, g: c.getContext('2d'), tv: tvar(), barva, od: Math.random() * 4, vidno: false });
  oci.hlidej ||= new IntersectionObserver((list) => { for (const e of list) { const t = tvare.find((x) => x.c === e.target); if (t) t.vidno = e.isIntersecting; } oci.jede ||= requestAnimationFrame(oci.krok); });
  oci.hlidej.observe(c);
  return c;
}
oci.krok = (now) => {
  oci.jede = 0;
  const dt = Math.min(0.05, (now - (oci.last || now)) / 1000); oci.last = now;
  for (let i = tvare.length - 1; i >= 0; i -= 1) if (!tvare[i].c.isConnected && tvare[i].byl) { oci.hlidej.unobserve(tvare[i].c); tvare.splice(i, 1); }
  let nekdo = false;
  for (const t of tvare) {
    t.byl ||= t.c.isConnected;
    if (!t.vidno) continue;
    nekdo = true;
    const d = Math.min(3, devicePixelRatio || 1); const w = t.c.clientWidth; const h = t.c.clientHeight;
    if (t.c.width !== Math.round(w * d)) { t.c.width = Math.round(w * d); t.c.height = Math.round(h * d); }
    const s = now / 1000 + t.od; const naTebe = s % 6.5 < 1.5; const rada = t.rad && now < t.rad;
    t.tv.nalada(rada ? 'radost' : naTebe ? 'litost' : 'klid');
    if (naTebe || rada) t.tv.kouka(0, 0); else t.tv.kouka(-0.55 + 0.35 * Math.sin(s * 2.2), 0.85);
    t.tv.krok(dt);
    t.g.setTransform(d, 0, 0, d, 0, 0); t.g.clearRect(0, 0, w, h);
    kresliOci(t.g, t.tv, w / 2, h / 2, h * 0.3, t.barva);
  }
  if (nekdo) oci.jede = requestAnimationFrame(oci.krok); else oci.last = 0;
};

/** Části pod soubojem v pořadí, v jakém mají být pod sebou. Každá má klíč, ať se při dopisování přidávají jen nové. */
function casti(v, info) {
  const out = [];
  const zle = v.vazne?.druh === 'nasili';
  const deska = (id, barva, nadpis) => () => { const d = el('section', `deska ${barva}`); d.id = id; if (!v.vazne) d.append(oci(barva === 'bila' ? '#000' : '#fff')); d.append(el('h2', '', nadpis)); return d; };
  if (v.vazne) out.push(['pomoc', () => pomoc(v.vazne)]);
  if (v.ty?.length) { out.push(['ty', deska('d-ty', 'cerna', 'Tady to kazíš ty')]); v.ty.forEach((x, i) => out.push([`ty${i}`, () => vec(x, 'ty'), 'd-ty'])); }
  if (v.druhy?.length) { out.push(['druhy', deska('d-druhy', 'bila', `${zle ? 'Tohle dělá' : 'Tady to kazí'} ${info.jmeno ? kratke(info.jmeno) : 'druhá strana'}`)]); v.druhy.forEach((x, i) => out.push([`druhy${i}`, () => vec(x, 'druhy'), 'd-druhy'])); }
  if (('funguje' in v || 'udelej' in v) && !v.ty?.length && !v.druhy?.length) out.push(['nikdo', () => el('h2', 'nikdo', 'Tady to nekazí nikdo')]);
  if (v.funguje && !zle) out.push(['jde', () => { const d = el('section', 'jde'); d.append(el('h2', '', 'Tohle vám jde'), ...v.funguje.map((x) => el('p', '', vlnka(x)))); return d; }]);
  return out;
}

/** Konec: co s tím dneska, hotová zpráva a co z chatu poznat nejde. */
function zaver(v, info) {
  const dnes = $('dnes');
  dnes.replaceChildren();
  let mrkne = null;
  if (!v.vazne && v.udelej) { dnes.append(oci('#fff')); mrkne = tvare.at(-1).tv; }
  if (v.udelej) dnes.append(el('h2', '', 'Co s\u00a0tím dneska'), el('p', 'udelej', vlnka(v.udelej)));
  if (v.zprava && v.vazne?.druh !== 'nasili') {
    const b = el('button', 'nahrat', 'Zkopírovat zprávu');
    b.type = 'button';
    b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(v.zprava); b.textContent = 'Zkopírováno, stačí vložit'; sfx.chime(); mrkne?.spiklenec(900); setTimeout(() => { b.textContent = 'Zkopírovat zprávu'; }, 2600); } catch { b.textContent = 'Podrž zprávu a zkopíruj ji'; }
    });
    dnes.append(bublina('P', v.zprava, ' made'), b);
  }
  const pozn = [];
  if (v.nevim) { const p = el('p'); p.append(el('b', '', 'Co z\u00a0chatu poznat nejde'), vlnka(v.nevim)); pozn.push(p); }
  if (info.konec) pozn.push(el('p', '', `Rozbor čte posledních ${cislo(info.konec)} zpráv. Počty nahoře jsou z\u00a0celého chatu.`));
  if (info.vysek) pozn.push(el('p', '', 'V\u00a0nahrávce kousek chatu chyběl. Když ho projedeš o něco pomaleji, bude rozbor přesnější.'));
  $('poznamky').replaceChildren(...pozn);
}

let videt = new Set();
function ukaz(v, info, whole, padlo = []) {
  const zmenit = (id, t) => { const x = $(id); if (x.textContent === t) return false; x.textContent = t; x.hidden = !t; return true; };
  const zacatek = page.dataset.stav !== 'hotovo';
  if (zacatek) {
    okno.stop();
    videt = new Set();
    $('casti').replaceChildren();
    stav('hotovo');
    page.classList.toggle('bez', Boolean(v.vazne));
    $('veta').textContent = '';
    $('vzorec').textContent = ''; $('vzorec').hidden = true;
  }
  const jine = [zmenit('veta', vlnka(v.jednou_vetou)), zmenit('vzorec', vlnka(v.vzorec))].includes(true);
  if (zacatek) {
    nahoru();
    if (v.vazne) bubliny.ticho(); else { bubliny.vysledek({ jm: kratke(info.jmeno), cisla: pocitane(info) }); html.classList.add('snap'); }
    $('veta').focus({ preventScroll: true });
  } else if (jine) bubliny.prepocti({ hned: false });

  const parts = casti(v, info);
  const keys = parts.map((p) => p[0]);
  // na konci platí celý výsledek: když se liší od toho, co přicházelo průběžně, postaví se znovu
  if (whole && [...videt].some((k) => !keys.includes(k))) { videt = new Set(); $('casti').replaceChildren(); }
  for (const [key, make, kam] of parts) {
    if (videt.has(key)) continue;
    videt.add(key);
    (kam ? $(kam) : $('casti')).append(make());
  }
  if (whole) {
    const [a, b] = [$('d-ty'), $('d-druhy')];
    if (!a !== !b) (a || b).classList.add('sama');
    zaver(v, info);
  }
  $('pise').hidden = whole;
  $('zaver').hidden = !whole;
  $('ptej').hidden = !whole || Boolean(v.vazne);
  if (whole && !v.vazne) bubliny.otazky(padlo);
}
// v listu s rozborem se na počítači posouvá volně, u otázek se drží zastávek
addEventListener('scroll', () => { if (!html.classList.contains('snap')) return; const r = $('vysledek').getBoundingClientRect(); html.classList.toggle('volne', r.top < -40 && r.bottom > innerHeight + 40); }, { passive: true });

// ---------- ovládání ----------
function znova() {
  beh?.abort();
  beh = null;
  okno.stop();
  kept.set(null);
  zkusit = null;
  $('znovu').hidden = true;
  $('drop-label').textContent = 'Nahrát chat';
  nahoru();
  stav('start', { head: 'Kdo z\u00a0vás to\u00a0kazí?', lead: 'Nahraj celý chat a\u00a0blynkr vás rozsoudí. I\u00a0s\u00a0důkazy.' });
  bubliny.hadka();
}
$('file').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; take(files); });
$('znovu').addEventListener('click', () => zkusit?.());
$('again').addEventListener('click', znova);
$('slib').querySelector('a').addEventListener('click', (e) => { e.preventDefault(); $('jak').scrollIntoView({ behavior: 'smooth' }); });
$('ptej').addEventListener('click', () => $('otazky').firstElementChild?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
let deep = 0;
addEventListener('dragenter', (e) => { e.preventDefault(); deep += 1; });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('dragleave', () => { deep -= 1; });
addEventListener('drop', (e) => { e.preventDefault(); deep = 0; if (!['cte', 'mysli'].includes(page.dataset.stav)) take(e.dataTransfer?.files); });

const last = kept.get();
if (last?.v?.jednou_vetou && last.chat) { // prohlížeč stránku mezitím zavřel, rozbor i s otázkami zůstal v tomhle okně
  ptame = last.chat; hotovo = { v: last.v, info: last.info };
  ukaz(last.v, last.info, true, last.padlo);
} else bubliny.otevri();

// ---------- ukázka nahrávání: krok vedle telefonu svítí, když se zrovna děje ----------
(() => {
  const chat = $('nahr-chat'); const finger = $('nahr-prst'); const cc = $('nahr-cc'); const rec = $('nahr-rec'); const ostrov = $('nahr-ostrov');
  const postup = [...$('postup').children];
  const lines = [['T', 'so 18:20'], ['L', 'dorazíš zítra?'], ['P', 'jo jasně'], ['L', 'fakt?'], ['P', 'slibuju'], ['T', 'ne 16:45'], ['P', 'hele dneska to nestihnu'], ['L', 'aha'], ['P', 'vynahradím ti to'], ['L', 'v pohodě'], ['T', 'út 20:12'], ['L', 'koukám že na fotbal čas je'], ['P', 'to je něco jinýho'], ['L', 'jasně'], ['P', 'co je?'], ['L', 'nic'], ['P', 'tak co teda'], ['L', 'fakt nic'], ['T', 'pá 9:03'], ['P', 'dobrý ráno 🙂'], ['L', 'čau'], ['P', 'pořád naštvaná?'], ['L', 'ne'], ['P', 'dobře'], ['L', 'jen dobře?'], ['T', 'dnes 18:31'], ['P', 'můžem si promluvit?'], ['L', 'o čem'], ['P', 'o nás'], ['L', 'tak povídej']];
  for (const [k, t] of lines) chat.append(el('p', k, t));
  const mez = (x) => Math.min(1, Math.max(0, x));
  const ven = (x) => 1 - (1 - mez(x)) ** 3; // rychle vyrazí, měkce dojede
  let run = 0; let last = 0; let t = 0; let y = 0; let v = 0; let next = 0; let drag = 0; let konec = 0; let ted = -1;
  const krok = (i) => { if (i === ted) return; ted = i; postup.forEach((li, n) => li.classList.toggle('ted', n === i)); };
  const prst = (x, yy, vidno, tisk = 0) => { finger.style.opacity = vidno ? 1 : 0; if (vidno) finger.style.transform = `translate(${x}px, ${yy}px) scale(${1 - tisk * 0.16})`; };
  const centrum = (k) => { cc.style.opacity = k; cc.style.transform = `translateY(${(k - 1) * 46}px) scale(${0.9 + k * 0.1})`; };
  const step = (now) => {
    run = requestAnimationFrame(step);
    const dt = Math.min(40, now - (last || now));
    last = now; t += dt;
    if (t < 1500) { krok(0); prst(0, 0, false); return; }
    if (t < 4300) { // Ovládací centrum: stáhnout z rohu, ťuknout na kolečko, zavřít
      krok(1);
      const k = ven((t - 1700) / 520); const tuk = t > 2900 && t < 3080;
      centrum(t < 3700 ? k : 1 - ven((t - 3700) / 380));
      nahrSvetle(t > 1950 && t < 3850);
      if (t < 2150) prst(250, 16 + mez((t - 1560) / 460) * 190, t > 1560); else if (t < 3180) { const m = ven((t - 2350) / 460); prst(250 - m * 27, 206 + m * 107, t > 2350, tuk ? 1 : 0); } else prst(0, 0, false);
      if (t > 2990) rec.classList.add('zap');
      if (t > 3560) ostrov.classList.add('bezi');
      next = 4500; return;
    }
    $('nahr-cas').textContent = `0:${String(1 + Math.floor((t - 4300) / 1000)).padStart(2, '0')}`;
    const top = Math.max(0, chat.offsetHeight - 398);
    if (konec) { // nahoře se nahrávání zastaví a po chvilce to jede znovu
      const c = t - konec;
      if (c > 500) krok(3);
      prst(130, 24, c > 650 && c < 1250, c > 950 && c < 1130 ? 1 : 0);
      if (c > 1080) { ostrov.classList.remove('bezi'); rec.classList.remove('zap'); }
      if (c > 3200) chat.style.opacity = 0;
      if (c > 3480) { y = 0; v = 0; t = 0; konec = 0; drag = 0; chat.style.transform = 'none'; chat.style.opacity = 1; centrum(0); }
      return;
    }
    krok(2);
    if (t > next) { drag = 150; next = t + 1050; }
    if (drag > 0) { // prst táhne chat dolů, pak ho pustí a chat dojíždí jako na iPhonu
      const k = 1 - drag / 150;
      v = 0.75 + k * 1.05;
      prst(162, 230 + k * 170, true);
      drag -= dt;
    } else { v *= 0.998 ** dt; prst(0, 0, false); }
    y = Math.min(top, y + v * dt);
    chat.style.transform = `translate3d(0, ${y}px, 0)`;
    if (y >= top) konec = t;
  };
  const nahrSvetle = (ano) => { $('nahr').querySelector('.nahr-hodiny').style.color = ano ? '#fff' : ''; };
  chat.style.transition = 'opacity 0.24s';
  finger.style.transition = 'opacity 0.16s';
  centrum(0);
  new IntersectionObserver(([e]) => { cancelAnimationFrame(run); last = 0; if (e.isIntersecting) run = requestAnimationFrame(step); }).observe($('nahr'));
})();
