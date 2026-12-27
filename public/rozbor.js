// /rozbor: člověk vybere nahrávku obrazovky, pár screenshotů nebo export z WhatsAppu, telefon z toho složí celý chat a AI ho rozebere.
// Video ani export telefon neopustí. Na server jdou jen kusy chatu jako obrázky a nakonec přepis, server si nenechá nic.
import { readMovie, readStills, sidesOf } from './rozbor-film.js';
import { textZ, exportZ, konecZ, cisla } from './rozbor-wa.js';
import { maskot } from './maskot.js';
import { sfx } from './tech3-audio.js';

const $ = (id) => document.getElementById(id);
const face = maskot($('face'));
const KEY = 'blynkr_rozbor';
const kept = {
  get: () => { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } },
  set: (v) => { try { if (v) sessionStorage.setItem(KEY, JSON.stringify(v)); else sessionStorage.removeItem(KEY); } catch { /* soukromé okno */ } },
};
const zprav = (n) => `${n.toLocaleString('cs-CZ')}\u00a0${n === 1 ? 'zpráva' : n >= 2 && n <= 4 ? 'zprávy' : 'zpráv'}`;
const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; };
const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

// ---------- co je zrovna vidět ----------
function stav(name, { head, lead = '' }) {
  $('page').dataset.stav = name;
  $('head').textContent = head;
  $('lead').textContent = lead;
  $('lead').hidden = !lead;
  $('okno').hidden = name !== 'cte';
  $('upload').hidden = name !== 'start' && name !== 'chyba';
  $('kdo').hidden = name !== 'kdo';
  $('vysledek').hidden = name !== 'hotovo';
  $('pomer').hidden = name !== 'hotovo';
  $('again').hidden = name === 'start';
}

const PROBLEM = {
  neni_chat: ['Chat na tom není vidět', 'Nahraj obrazovku, jak projíždíš jednu otevřenou konverzaci.'],
  malo: ['Tohle je málo', 'Z pár zpráv se toho moc poznat nedá. Projeď delší kus chatu.'],
  skupina: ['Skupinu rozebrat neumím', 'Zvládnu chat dvou lidí. Vyber jiný.'],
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
  stav('chyba', { head, lead });
  zkusit = retry;
  $('znovu').hidden = !retry;
  $('drop-label').textContent = 'Vybrat jinou nahrávku';
  $('rada').hidden = true;
  face.mood('sok');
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
    at = (at + dt * 0.34) % Math.max(1, all - c.height * 0.5);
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
  sfx.shutter();
  stav('cte', { head: 'Čtu váš chat', lead: 'Nech stránku otevřenou, za chvilku to máš.' });
  okno.start();
  scrollTo({ top: 0 });
  const pust = rozsvit();
  try {
    const { id, kusu } = await (await post('api/rozbor/zacatek', {}, signal)).json();
    const pieces = [];
    const jobs = [];
    let busy = 0;
    const queue = [];
    let moc = false;
    const count = () => pieces.reduce((n, p) => n + (p.radky?.filter((r) => r[0] !== 'T').length || 0), 0);
    const pump = () => { while (busy < 5 && queue.length) { busy += 1; queue.shift()().finally(() => { busy -= 1; pump(); }); } };
    const send = async (p, blob) => {
      for (let i = 0; ; i += 1) {
        try {
          const d = await (await post('api/rozbor/kus', { headers: { 'content-type': 'image/jpeg', 'x-rozbor': id, 'x-strany': p.sides }, body: blob }, signal)).json();
          Object.assign(p, d);
          if (count()) $('lead').textContent = `Přečteno ${zprav(count())}. Nech stránku otevřenou.`;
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
      const small = document.createElement('canvas'); // do okna stačí polovina
      small.width = 400;
      small.height = Math.round(canvas.height / 2);
      small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
      p.small = small;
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
    okno.chat(pieces.map((p) => p.small));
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
  sfx.shutter();
  stav('cte', { head: 'Čtu váš chat', lead: 'Nech stránku otevřenou, za chvilku to máš.' });
  okno.start();
  scrollTo({ top: 0 });
  try {
    const chat = exportZ(await textZ(file), file.name);
    if (signal.aborted) return;
    if (chat.skupina) throw Object.assign(new Error('skupina'), { code: 'skupina' });
    if (chat.jmena.length < 2 || chat.zpravy.length < 12) throw Object.assign(new Error('málo'), { code: 'malo' });
    if (chat.druhy >= 0) { await pustExport(chat, 1 - chat.druhy, signal); return; }
    stav('kdo', { head: 'Kdo z\u00a0toho jsi ty?' }); // ze jména souboru to poznat nejde
    [...$('kdo').children].forEach((b, i) => { b.textContent = chat.jmena[i]; b.onclick = () => pustExport(chat, i, signal); });
    $('head').focus({ preventScroll: true });
  } catch (e) { if (!signal.aborted) chyba(e.code || 'export'); }
}

async function pustExport(chat, ja, signal) {
  const { radky, left } = konecZ(chat.zpravy, ja);
  stav('cte', { head: 'Čtu váš chat', lead: 'Nech stránku otevřenou, za chvilku to máš.' });
  okno.chat(nakresli(radky.slice(-60)));
  const pust = rozsvit();
  try {
    const { id } = await (await post('api/rozbor/zacatek', {}, signal)).json();
    await rozeber({ id, radky, left, jmeno: chat.jmena[1 - ja], cisla: cisla(chat.zpravy, ja) }, signal);
  } catch (e) {
    if (!signal.aborted) chyba(e.code, PROBLEM[e.code] && e.code !== 'offline' ? null : () => { beh = new AbortController(); pustExport(chat, ja, beh.signal); });
  } finally { pust(); okno.stop(); }
}

/** Export obrázek nemá, konec chatu se proto do okna nakreslí. */
function nakresli(radky) {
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
    c.width = 400;
    c.height = part.reduce((n, r) => n + r.h, 0);
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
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
  stav('cte', { head: 'Hledám, kde se to láme', lead: `${zprav(ja + oni)} přečteno. ${chat.left ? `Rozebírám posledních ${(v.P + v.L).toLocaleString('cs-CZ')}, chvilku to potrvá.` : 'Teď to chvilku skládám dohromady.'}` });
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
        if (part.jednou_vetou) ukaz(part, info, false);
      }
      if (end) break;
    }
    if (!done) throw Object.assign(new Error('nedopsáno'), { code: 'chyba' });
  } catch (e) {
    if (signal.aborted) return;
    chyba(e.code || 'offline', PROBLEM[e.code] && e.code !== 'offline' ? null : () => { beh = new AbortController(); okno.start(); rozeber(chat, beh.signal); });
    return;
  }
  kept.set({ v: done, info });
  ukaz(done, info, true);
  sfx.chime();
}

// ---------- výsledek ----------
const bubble = (k, t, more = '') => el('p', `say ${k === 'P' ? 'me' : 'them'}${more}`, t);

function vec(x, side) {
  const box = el('article', 'vec');
  box.append(el('h3', '', x.co));
  const talk = el('div', 'talk');
  for (const q of x.dukaz) talk.append(bubble(q.k, q.t));
  box.append(talk);
  if (x.jinak) {
    const fix = el('div', 'jinak');
    fix.append(el('b', '', side === 'ty' ? (x.zprava ? 'Příště napiš' : 'Příště') : (x.zprava ? 'Zkus na to napsat' : 'Co s tím')));
    fix.append(x.zprava ? bubble('P', x.jinak, ' made') : el('p', '', x.jinak));
    box.append(fix);
  }
  return box;
}

/** Části rozboru v pořadí, v jakém mají být pod sebou. Každá má klíč, ať se při dopisování přidávají jen nové. */
function casti(v, info) {
  const out = [];
  const add = (key, make) => out.push([key, make]);
  const zle = v.vazne?.druh === 'nasili';
  if (v.vazne) {
    add('pomoc', () => {
      const box = el('div', 'vec pomoc');
      box.append(el('p', 'vec-text', v.vazne.rekni));
      for (const l of v.vazne.linky) {
        const a = el('a');
        a.href = `tel:${l.cislo.replace(/\s/g, '')}`;
        const who = el('span', '', l.kdo);
        who.append(el('small', '', l.jak));
        a.append(el('b', '', l.cislo), who);
        box.append(a);
      }
      return box;
    });
  }
  if (info.cisla?.prvni) {
    add('cisla', () => {
      const t = el('table', 'cisla');
      const top = t.createTHead().insertRow();
      top.append(el('td'), ...[info.jmeno || 'Druhá strana', 'Ty'].map((x) => { const h = el('th', '', x); h.scope = 'col'; return h; }));
      const body = t.createTBody();
      const line = (name, more, [me, them], f) => { const h = el('th', '', name); h.scope = 'row'; h.append(el('small', '', more)); body.insertRow().append(h, el('td', '', f(them)), el('td', '', f(me))); };
      line('Ozve se první', 'když je 8 hodin ticho', info.cisla.prvni, (n) => `${n.toLocaleString('cs-CZ')}×`);
      line('Odepisuje', 'obvykle', info.cisla.odpoved, (m) => (m < 1 ? 'hned' : m < 60 ? `za ${m}\u00a0min` : `za ${(m / 60).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })}\u00a0h`));
      return t;
    });
  }
  const done = 'funguje' in v || 'udelej' in v;
  if (v.ty?.length) { add('h-ty', () => el('h2', '', 'Tady to kazíš ty')); v.ty.forEach((x, i) => add(`ty${i}`, () => vec(x, 'ty'))); }
  if (v.druhy?.length) { add('h-druhy', () => el('h2', '', `${zle ? 'Tohle dělá' : 'Tady to kazí'} ${info.jmeno || 'druhá strana'}`)); v.druhy.forEach((x, i) => add(`druhy${i}`, () => vec(x, 'druhy'))); }
  if (done && !v.ty?.length && !v.druhy?.length) add('nikdo', () => el('h2', '', 'Tady to nekazí nikdo'));
  if (v.funguje && !zle) {
    add('h-jde', () => el('h2', '', 'Tohle vám jde'));
    add('jde', () => { const ul = el('ul', 'jde'); for (const x of v.funguje) ul.append(el('li', '', x)); return ul; });
  }
  if (v.udelej) add('h-dnes', () => el('h2', '', 'Co s tím dneska'));
  if (v.udelej) {
    add('dnes', () => { const box = el('div', 'vec dnes'); box.id = 'dnes'; box.append(el('p', 'vec-text', v.udelej)); return box; });
  }
  if (v.zprava && !zle) {
    add('zprava', () => {
      const box = document.createDocumentFragment();
      const b = el('button', 'cta', 'Zkopírovat zprávu');
      b.type = 'button';
      b.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(v.zprava); b.textContent = 'Zkopírováno, stačí vložit'; sfx.chime(); setTimeout(() => { b.textContent = 'Zkopírovat zprávu'; }, 2600); } catch { b.textContent = 'Podrž zprávu a zkopíruj ji'; }
      });
      box.append(bubble('P', v.zprava, ' made'), b);
      return box;
    });
  }
  if (v.nevim) add('nevim', () => { const p = el('p', 'nevim'); p.append(el('b', '', 'Co z chatu poznat nejde'), v.nevim); return p; });
  if (info.konec && v.nevim) add('konec', () => el('p', 'nevim', `Rozbor čte posledních ${info.konec.toLocaleString('cs-CZ')} zpráv. Počty nahoře jsou z\u00a0celého chatu.`));
  if (info.vysek && v.nevim) add('vysek', () => el('p', 'nevim', 'V nahrávce kousek chatu chyběl. Když ho projedeš o něco pomaleji, bude rozbor přesnější.'));
  return out;
}

let videt = new Set();
function ukaz(v, info, whole) {
  if ($('page').dataset.stav !== 'hotovo') {
    okno.stop();
    videt = new Set();
    $('casti').replaceChildren();
    stav('hotovo', { head: v.jednou_vetou, lead: v.vzorec || '' });
    const all = info.ja + info.oni;
    $('oni').textContent = `${info.jmeno || 'Druhá strana'} ${zprav(info.oni)}`;
    $('ja').textContent = `Ty ${zprav(info.ja)}`;
    $('oni').style.width = `${Math.round((info.oni / all) * 100)}%`;
    $('ja').style.width = `${Math.round((info.ja / all) * 100)}%`;
    scrollTo({ top: 0 });
    $('head').focus({ preventScroll: true });
  }
  $('head').textContent = v.jednou_vetou || '';
  $('lead').textContent = v.vzorec || '';
  $('lead').hidden = !v.vzorec;
  const parts = casti(v, info);
  const keys = parts.map((p) => p[0]);
  // na konci platí celý výsledek: když se liší od toho, co přicházelo průběžně, postaví se znovu
  if (whole && [...videt].some((k) => !keys.includes(k))) { videt = new Set(); $('casti').replaceChildren(); }
  for (const [key, make] of parts) {
    if (videt.has(key)) continue;
    videt.add(key);
    const node = make();
    if (key === 'zprava') $('dnes')?.append(node);
    else { if (!whole) node.classList.add('prijde'); $('casti').append(node); }
  }
  $('pise').hidden = whole;
  $('konec').hidden = !whole;
}

// ---------- ovládání ----------
function znova() {
  beh?.abort();
  okno.stop();
  kept.set(null);
  zkusit = null;
  $('znovu').hidden = true;
  $('rada').hidden = false;
  $('drop-label').textContent = 'Vybrat nahrávku';
  stav('start', { head: 'Kdo z\u00a0vás to kazí?', lead: 'Nahraj celý chat. Dozvíš se, co kazíš ty, co druhá strana a\u00a0co dneska napsat.' });
  face.mood('klid');
  scrollTo({ top: 0 });
}
$('file').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; take(files); });
$('znovu').addEventListener('click', () => zkusit?.());
$('again').addEventListener('click', znova);
$('dalsi').addEventListener('click', znova);
let deep = 0;
addEventListener('dragenter', (e) => { e.preventDefault(); deep += 1; });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('dragleave', () => { deep -= 1; });
addEventListener('drop', (e) => { e.preventDefault(); deep = 0; if ($('page').dataset.stav !== 'cte') take(e.dataTransfer?.files); });

const last = kept.get();
if (last?.v?.jednou_vetou) ukaz(last.v, last.info, true); // prohlížeč stránku mezitím zavřel, rozbor zůstal v tomhle okně

// ---------- ukázka nahrávání ----------
(() => {
  const chat = $('nahr-chat');
  const finger = $('nahr-prst');
  const lines = [['T', 'so 18:20'], ['L', 'dorazíš zítra?'], ['P', 'jo jasně'], ['L', 'fakt?'], ['P', 'slibuju'], ['T', 'ne 16:45'], ['P', 'hele dneska to nestihnu'], ['L', 'aha'], ['P', 'vynahradím ti to'], ['L', 'v pohodě'], ['T', 'út 20:12'], ['L', 'koukám že na fotbal čas je'], ['P', 'to je něco jinýho'], ['L', 'jasně'], ['P', 'co je?'], ['L', 'nic'], ['P', 'tak co teda'], ['L', 'fakt nic'], ['T', 'pá 9:03'], ['P', 'dobrý ráno 🙂'], ['L', 'čau'], ['P', 'pořád naštvaná?'], ['L', 'ne'], ['P', 'dobře'], ['L', 'jen dobře?'], ['T', 'dnes 18:31'], ['P', 'můžem si promluvit?'], ['L', 'o čem'], ['P', 'o nás'], ['L', 'tak povídej']];
  for (const [k, t] of lines) chat.append(el('p', k, t));
  let run = 0;
  let y = 0; let v = 0; let t = 0; let last = 0; let next = 1100; let drag = 0; let end = 0;
  const step = (now) => {
    run = requestAnimationFrame(step);
    const dt = Math.min(40, now - (last || now));
    last = now;
    t += dt;
    const top = Math.max(0, chat.offsetHeight - 398);
    $('nahr-cas').textContent = `0:${String(1 + Math.floor(t / 1000)).padStart(2, '0')}`;
    if (end) { // nahoře chvilku postojí a začne znovu
      finger.style.opacity = 0;
      if (t > end) { chat.style.opacity = 0; if (t > end + 260) { y = 0; v = 0; t = 0; end = 0; next = 1100; chat.style.transform = 'none'; chat.style.opacity = 1; } }
      return;
    }
    if (t > next) { drag = 150; next = t + 1050; }
    if (drag > 0) { // prst táhne chat dolů, pak ho pustí a chat dojíždí jako na iPhonu
      const k = 1 - drag / 150;
      v = 0.75 + k * 1.05;
      finger.style.opacity = 1;
      finger.style.transform = `translateY(${230 + k * 170}px)`;
      drag -= dt;
    } else { v *= 0.998 ** dt; finger.style.opacity = 0; }
    y = Math.min(top, y + v * dt);
    chat.style.transform = `translate3d(0, ${y}px, 0)`;
    if (y >= top) end = t + 1300;
  };
  chat.style.transition = 'opacity 0.24s';
  finger.style.transition = 'opacity 0.16s';
  new IntersectionObserver(([e]) => { cancelAnimationFrame(run); last = 0; if (e.isIntersecting) run = requestAnimationFrame(step); }).observe(chat.parentElement);
})();
