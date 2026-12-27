// Souboj: dvě obří bubliny se přetlačují o každou otázku. Tahle část říká scéně (rozbor-scena.js), kam se mají bubliny roztáhnout,
// a drží nad nimi texty. Na začátku se jen hádají („ty“, „ne, ty“), při čtení ukazují počty zpráv a ve výsledku má každá otázka
// vlastní zastávku ve scrollu. Dokud AI verdikt nedopíše, bubliny se o něj přetahují.
import { scena } from './rozbor-scena.js';
import { OTAZKY } from './rozbor-otazky.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; };
const lerp = (a, b, t) => a + (b - a) * t;
const mez = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const hladce = (a, b, x) => { const t = mez((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const cislo = (n) => n.toLocaleString('cs-CZ');
/** „Kdo je“ se na konci řádku netrhá. */
const vazba = (t) => t.replace(/^Kdo (je|má|víc|se) /, 'Kdo\u00a0$1 ');

const Z = 2.2; // jména jsou v rozbor.css velká 220 px a na místě se jen zmenšují, ať zůstanou ostrá; tady se počítá se stovkou
const STRANY = ['L', 'P', 'S']; // druhá strana (bílá), ty (černá), odpověď mezi nimi (na modré)

/** vyhra(krok) se zavolá, když se u otázky poprvé ukáže verdikt. */
export function souboj({ vyhra } = {}) {
  const box = $('scena'); const head = $('head'); const dal = $('dal');
  const bub = Object.fromEntries(STRANY.map((s) => { const e = $(`b${s}`); return [s, { el: e, jm: e.querySelector('b'), co: e.querySelector('.co'), w: 1, pata: 84, stred: 46, text: null, male: 0.4, vBoji: 0.8 }]; }));
  let W = 0; let H = 0; let A = { x: 0, y: 0, w: 1, h: 1 }; let siroka = false; let mezera = 8; let K = 24; let MALE = 0.42; let BOJ = 0.86;
  let rezim = ''; let podil = 0.5; let videt = true; let boj = null; let bezi = null;
  const sc = scena($('platno'), polohy);
  for (const s of ['L', 'P']) { bub[s].dm = sc.hodnota(); bub[s].dy = sc.hodnota(); }
  const tikej = (f) => { bezi = f; sc.tik(f); };
  const skok = () => { bub.L.skok = true; bub.P.skok = true; }; // jména teď patří jinam: ať tam dojedou, ne přeskočí

  // ---------- rozměry ----------
  function zmer() {
    const r = box.getBoundingClientRect(); const a = $('arena').getBoundingClientRect();
    W = r.width; H = r.height; siroka = W > H * 1.1 && W >= (H < 500 ? 560 : 700); // stejně jako v rozbor.css
    const tablet = !siroka && W >= 600; // na výšku
    mezera = siroka ? 12 : 8; K = siroka ? mez(W * 0.03, 26, 48) : tablet ? 40 : 24;
    MALE = siroka ? 0.8 : tablet ? 0.66 : 0.42; BOJ = siroka ? 1.6 : tablet ? 1.4 : 0.86; // jméno v malé bublině a v půlce při souboji
    box.classList.toggle('siroka', siroka);
    A = { x: a.left - r.left, y: a.top - r.top, w: a.width, h: a.height };
    sc.rohy.velky = siroka ? mez(A.h * 0.11, 40, 68) : 46; sc.rohy.maly = siroka ? 18 : 13;
    sc.velikost(W, H, Math.min(devicePixelRatio || 1, W < 600 ? 3 : 2));
  }
  function napis(s, text) {
    const x = bub[s];
    if (x.text === text) return;
    x.text = text; x.jm.textContent = text;
    x.w = (x.jm.offsetWidth || 1) / Z;
    x.pata = /[gjpqyý,]/.test(text) ? 104 : 84; // kde slovo končí: „Ty“ sahá níž než „Honza“
    x.stred = text === text.toLowerCase() && !/^[\d\s]*$/.test(text) ? 57 : x.pata > 90 ? 51 : 46; // kde má na pohled prostředek
    x.skok = true;
    sc.prekresli();
  }
  /** Dva obdélníky z arény: f = díl bílé, g = mezera mezi nimi. */
  function postav(f, g = mezera, a = A, svisla = siroka) {
    const s = svisla ? a.x + a.w * f : a.y + a.h * f; const k = { l: a.x, t: a.y, r: a.x + a.w, b: a.y + a.h };
    return svisla ? { L: { ...k, r: s - g / 2 }, P: { ...k, l: s + g / 2 } } : { L: { ...k, b: s - g / 2 }, P: { ...k, t: s + g / 2 } };
  }
  const opri = (f, o = {}) => { podil = f; sc.cil(postav(f), { dotek: true, svisla: siroka, ...o }); };

  // ---------- texty jedou s bublinami ----------
  let daleko = 0; // jak daleko je prst od zastávky: 0 = stojí na ní, 1 = mezi dvěma
  const V = 92;   // výška slova v základní velikosti
  function polohy({ L, P, ohyb, osa }) {
    L = osa ? { ...L, r: L.r + ohyb } : { ...L, b: L.b + ohyb }; P = osa ? { ...P, l: P.l + ohyb } : { ...P, t: P.t + ohyb }; // slovo uhne i vyboulené spáře
    for (const [s, r] of [['L', L], ['P', P]]) {
      const x = bub[s]; const w = r.r - r.l; const h = r.b - r.t;
      let m; let y;
      if (rezim === 'duel') { // při souboji jméno roste s bublinou, po verdiktu má místo podle plánu
        m = lerp(x.male, x.vBoji, hladce(0.27, 0.6, siroka ? w / A.w : h / A.h)); y = (h - V * m) / 2;
        const k = !boj && plan.jm?.[s];
        if (k) { y = lerp(k.y ?? (h - V * k.m) / 2, y, daleko); m = lerp(k.m, m, daleko); }
      } else if (rezim === 'cte') { // počty zpráv: číslo dole, čí jsou, nahoře
        m = Math.min(siroka ? 1.7 : K > 30 ? 1 : 0.62, (w - 2 * K * 0.8) / x.w); y = h - V * m - K * 0.45;
      } else { // hádka a přemýšlení: slovo roste s bublinou
        m = Math.min((w - 2 * K) / x.w, (h / 2 - 8) / Math.max(x.pata - x.stred, x.stred - 11), siroka ? Math.min(3.4, h * 0.0061) : 2.2); y = h / 2 - x.stred * m;
      }
      // jméno se drží bubliny přesně; jen když se změní text nebo rozložení, dojede na nové místo pružinou
      m = Math.max(0.01, m) * 100;
      if (x.skok) { x.skok = false; if (x.bylM) { x.dm.x = x.bylM - m; x.dy.x = x.bylY - y; } }
      x.bylM = m + x.dm.x; x.bylY = y + x.dy.x;
      const mm = x.bylM / 100;
      const px = rezim === 'cte' ? K * 0.8 : s === 'P' && rezim === 'hadka' ? w - K - x.w * mm : K;
      x.el.style.transform = `translate3d(${r.l.toFixed(2)}px,${r.t.toFixed(2)}px,0)`;
      x.jm.style.transform = `translate3d(${px.toFixed(2)}px,${x.bylY.toFixed(2)}px,0) scale(${(mm / Z).toFixed(4)})`;
    }
  }

  // ---------- otázka nahoře ----------
  let otazkaT = 0;
  function otazka(text, hned = false) {
    clearTimeout(otazkaT);
    const t = vazba(text);
    if (hned || head.textContent === t) { head.textContent = t; head.classList.remove('pryc'); return; }
    head.classList.add('pryc');
    otazkaT = setTimeout(() => { head.textContent = t; head.classList.remove('pryc'); }, 130);
  }

  // ---------- přetlačování ----------
  function tlac(now) { // střídavě zatlačí jeden a druhý, pokaždé jinak silně
    if (now < boj.dalsi) return;
    boj.smer = -boj.smer;
    const s = boj.smer * (0.055 + Math.random() * 0.085);
    boj.dalsi = now + 230 + Math.random() * 190;
    opri(mez(0.5 + s, 0.3, 0.7), { pruznost: [230, 15] });
    sc.strc(s * (siroka ? A.w : A.h) * 5);
  }
  const zapas = (o) => { boj = { smer: Math.random() < 0.5 ? 1 : -1, dalsi: 0, ...o }; skok(); tikej(tik); };

  // Hádka na úvodu: u každé otázky se několikrát vystřídají a ke konci už křičí.
  const HADKA = [[0.5, 0, 'ty', 'ne, ty'], [0.68, 700, 'ty', 'ne, ty'], [0.33, 1500, 'ty', 'ne, ty'], [0.71, 2300, 'TY', 'ne, ty'], [0.27, 3100, 'TY', 'NE, TY'], [0.5, 3900, 'TY', 'NE, TY']];
  const UVOD = ['Kdo z\u00a0vás to\u00a0kazí?', ...['toxic', 'miluje', 'ghosting', 'drama', 'pravda', 'manipuluje', 'loyal', 'redflagy', 'vyspelost', 'partner'].map((id) => OTAZKY.find((o) => o.id === id).text)];
  let kolo = { n: 0, od: 0, faze: -1 };
  function hadej(now) {
    if (!kolo.od) kolo.od = now;
    const t = now - kolo.od;
    if (t > 4500) { kolo = { n: (kolo.n + 1) % UVOD.length, od: now, faze: -1 }; otazka(UVOD[kolo.n]); return; }
    let i = HADKA.length - 1; while (i > 0 && t < HADKA[i][1]) i -= 1;
    if (i === kolo.faze) return;
    kolo.faze = i;
    const [f, , l, p] = HADKA[i];
    napis('L', l); napis('P', p);
    opri(f, { pruznost: [210, 17] });
    if (i) sc.strc((f - 0.5) * (siroka ? A.w : A.h) * 3.4);
  }

  function tik(now) {
    if (!videt) return false;
    if (rezim === 'hadka') { hadej(now); return true; }
    if (rezim === 'mysli') {
      tlac(now);
      if (now > boj.otazka) { boj.n = (boj.n + 1) % OTAZKY.length; boj.otazka = now + 2300; otazka(OTAZKY[boj.n].text); }
      return true;
    }
    if (rezim === 'duel' && boj) {
      const k = kroky[ted - 1];
      if (k && now > boj.konec && hotovy(k)) { boj = null; rozhodni(k); } else tlac(now);
      return true;
    }
    return false;
  }

  // ---------- výsledek: zastávky ve scrollu ----------
  let kroky = []; let ted = -1; let jmeno = ''; let U = 1; let krok = 1; let spodek = 0; let dopsano = false; let usazeno = 0;
  let plan = { f: 0.5, g: 8, kde: [] };
  const hotovy = (k) => k.typ === 'cisla' || (k.typ === 'soucet' ? dopsano : Boolean(k.v));
  const tituly = (kdo) => kroky.filter((k) => k.typ === 'otazka' && (k.v?.kdo === kdo || k.v?.kdo === 'oba')).map((k) => k.titul);

  /** Vloží text do bubliny a vrátí, jak je vysoký. */
  function dej(s, w, ...nodes) {
    const { co } = bub[s];
    co.style.width = `${Math.max(80, w)}px`; co.style.height = 'auto';
    co.replaceChildren(...nodes);
    return co.offsetHeight;
  }
  const citace = (v) => { const t = el('div', 'talk'); for (const q of v.dukaz || []) t.append(el('p', `say ${q.k === 'P' ? 'me' : 'them'}`, q.t)); return t; };

  /** Co je u zastávky v bublinách a jak jsou velké: f = díl bílé, g = mezera, kde = v kterých je text, jm = velikost a výška jmen. */
  function rozloz(k) {
    const VELKE = siroka ? Math.min(2.7, A.h * 0.0042) : mez(H * 0.00165, 0.86, W < 600 ? 1.24 : 2);
    const osa = siroka ? A.w : A.h;
    const nahore = siroka ? K * 0.7 : K * 0.72; const dole = K * 0.85;
    const sirka = (f) => (siroka ? A.w * f - mezera / 2 : A.w) - 2 * K;
    const vejde = (s, w, strop = VELKE) => Math.min(strop, w / bub[s].w);
    /** Umístí text: na výšku pod jméno až k dolnímu kraji, na šířku dolů. */
    const usad = (s, m, vyska) => {
      const { co, pata } = bub[s]; const od = nahore + pata * m + 12;
      co.style.left = `${K}px`;
      if (siroka) co.style.top = `${A.h - co.offsetHeight - dole}px`; else { co.style.top = `${od}px`; co.style.height = `${Math.max(0, vyska - od - dole)}px`; }
    };
    skok();
    for (const s of STRANY) bub[s].co.replaceChildren();
    for (const s of ['L', 'P']) { bub[s].male = vejde(s, siroka ? A.w * 0.24 - 2 * K : A.w - 2 * K, MALE); bub[s].vBoji = vejde(s, siroka ? A.w * 0.4 - 2 * K : A.w - 2 * K, BOJ); }

    if (k.typ !== 'otazka') { // čísla a součet: text je v obou bublinách
      const soucet = k.typ === 'soucet';
      const jmena = soucet ? { L: tituly('L'), P: tituly('P') } : null;
      let f = soucet ? jmena.L.length / Math.max(1, jmena.L.length + jmena.P.length) || 0.5 : k.podil;
      if (siroka) f = mez(f, 0.34, 0.66);
      const vyska = {}; const m = {};
      const sloz = (husta) => {
        for (const s of ['L', 'P']) {
          const w = sirka(s === 'L' ? f : 1 - f);
          m[s] = vejde(s, w, soucet ? (siroka ? Math.min(1.1, A.h * 0.0036) : 0.5) : VELKE * (siroka ? 0.8 : 0.6));
          const node = soucet ? el('ul', husta ? 'tituly husta' : 'tituly') : el('p', 'kolik', k[s]);
          if (k.pozn) node.append(' ', el('small', '', k.pozn));
          if (soucet) node.append(...(jmena[s].length ? jmena[s] : ['nic']).map((t) => el('li', '', t)));
          vyska[s] = nahore + bub[s].pata * m[s] + 12 + dej(s, w, node) + dole;
        }
      };
      sloz(false);
      if (soucet && (siroka ? Math.max(vyska.L, vyska.P) : vyska.L + vyska.P + mezera) > A.h) sloz(true);
      if (!siroka) f = vyska.L + vyska.P + mezera > A.h ? vyska.L / (vyska.L + vyska.P) : mez(f, (vyska.L + mezera / 2) / A.h, 1 - (vyska.P + mezera / 2) / A.h);
      usad('L', m.L, A.h * f - mezera / 2); usad('P', m.P, A.h * (1 - f) - mezera / 2);
      return { f, g: mezera, kde: ['L', 'P'], jm: { L: { m: m.L, y: nahore }, P: { m: m.P, y: nahore } } };
    }

    const { v } = k;
    if (!v) return { f: 0.5, g: mezera, kde: [] };
    const proc = () => el('p', 'proc', v.proc);
    if (v.kdo === 'L' || v.kdo === 'P') {
      const s = v.kdo; const jiny = s === 'L' ? 'P' : 'L'; const talk = citace(v);
      let dil = siroka ? (v.hodne ? 0.76 : 0.65) : (v.hodne ? 0.8 : 0.66);
      const w = sirka(dil);
      let m = vejde(s, w);
      let h = dej(s, w, proc(), ...(talk.children.length ? [talk] : []));
      // na výšku se bublina roztáhne podle textu; když by nestačila ani celá, zmenší se jméno a ubude důkaz
      const max = siroka ? A.h : A.h - mezera - Math.max(62, A.h * 0.125);
      const potreba = () => nahore + bub[s].pata * m + 12 + h + dole;
      if (potreba() > max) m = Math.max(0.5, m - (potreba() - max) / bub[s].pata);
      while (potreba() > max && talk.children.length) { talk.lastChild.remove(); if (!talk.children.length) talk.remove(); h = bub[s].co.offsetHeight; }
      if (!siroka) dil = Math.min(Math.max(dil, (potreba() + mezera / 2) / osa), (max + mezera / 2) / osa);
      usad(s, m, osa * dil - mezera / 2);
      const mensi = vejde(jiny, siroka ? A.w * (1 - dil) - mezera / 2 - 2 * K : A.w - 2 * K, MALE);
      return { f: s === 'L' ? dil : 1 - dil, g: mezera, kde: [s], jm: { [s]: { m, y: nahore }, [jiny]: { m: mensi, y: siroka ? nahore : null } } };
    }
    // nikdo nevyhrál: bubliny se rozestoupí a odpověď stojí mezi nimi na modré
    napis('S', { nikdo: 'Nikdo', oba: 'Oba' }[v.kdo] || 'Nesedí');
    const S = bub.S; const w = siroka ? A.w * 0.4 : A.w - 2 * K;
    const m = vejde('S', w, siroka ? VELKE * 0.72 : VELKE);
    const obsah = S.pata * m + 12 + dej('S', w, proc(), citace(v));
    const g = siroka ? A.w * 0.5 : mez(obsah + 52, A.h * 0.5, A.h - 128);
    S.el.style.transform = `translate3d(${(A.x + (siroka ? (A.w - w) / 2 : K)).toFixed(1)}px,${(A.y + (A.h - obsah) / 2).toFixed(1)}px,0)`;
    S.jm.style.transform = `scale(${(m / Z).toFixed(4)})`;
    S.co.style.left = '0px'; S.co.style.top = `${S.pata * m + 12}px`;
    const mensi = (s) => ({ m: vejde(s, siroka ? A.w * 0.25 - 2 * K : A.w - 2 * K, MALE), y: siroka ? nahore : null });
    return { f: 0.5, g, kde: ['S'], jm: { L: mensi('L'), P: mensi('P') } };
  }

  const texty = (ano) => { for (const s of STRANY) bub[s].el.classList.toggle('je', ano && plan.kde.includes(s)); };
  /** Verdikt: bublina vítěze se rozletí a pak se v ní objeví proč. */
  function rozhodni(k) {
    plan = rozloz(k);
    posun();
    clearTimeout(k.t);
    k.t = setTimeout(() => { if (kroky[ted - 1] === k && !boj) texty(true); }, k.videny ? 50 : 200);
    if (!k.videny) { k.videny = true; vyhra?.(k); }
  }
  const pozvanka = (i) => { // co přijde dál, stojí dole a dá se na to ťuknout
    const n = kroky[i]; dal.hidden = !n && i !== kroky.length;
    dal.textContent = n ? (n.typ === 'soucet' ? 'Dál: jak to dopadlo celkem' : `Dál: k${n.otazka.slice(1)}`) : 'Dál: kde přesně to vázne';
  };

  /** Zastávka i: 0 = úvodní věta, 1… = otázky. */
  function zastav(i) {
    if (i === ted) return;
    ted = i;
    texty(false);
    pozvanka(Math.max(0, i));
    const k = kroky[Math.max(0, i - 1)];
    otazka(k.otazka, true); // mění se, když je zrovna průhledná
    zmer(); // otázka má jeden nebo dva řádky, bubliny začínají hned pod ní
    if (i === 0) { boj = null; plan = rozloz(k); texty(true); return; }
    if (k.videny || k.typ === 'cisla') { boj = null; k.videny = true; plan = rozloz(k); if (i === 1) texty(true); else rozhodni(k); return; }
    plan = { f: 0.5, g: mezera, kde: [] };
    zapas({ konec: performance.now() + (i < 6 ? 1050 : 800) });
  }

  /** Kam bubliny patří při téhle poloze scrollu. */
  function posun(hned = false) {
    if (rezim !== 'duel' || !kroky.length) return;
    const y = Math.max(0, -$('zapas').getBoundingClientRect().top);
    const p = y < U ? y / U : 1 + (y - U) / krok;
    const i = mez(Math.round(p), 0, kroky.length);
    zastav(i);
    const od = p > kroky.length ? 0 : Math.abs(p - i);
    const m = i === 0 || p < 1 ? 0 : hladce(0.05, 0.45, od);
    const jasne = 1 - hladce(0.04, 0.28, od);
    daleko = m;
    $('uvod').style.opacity = String(1 - hladce(0.22, 0.6, p));
    head.style.opacity = i ? String(jasne) : '0';
    dal.style.opacity = i ? '' : '0'; dal.style.pointerEvents = i ? '' : 'none';
    for (const s of STRANY) bub[s].el.style.setProperty('--jas', i > 1 || p > 1 ? jasne.toFixed(3) : 1);
    if (boj) return;
    const shora = p < 1 ? Math.max(0, spodek - y - A.y) : 0; // u úvodní věty jsou bubliny pod textem a jedou s prstem
    const kde = postav(lerp(plan.f, 0.5, m), lerp(plan.g, mezera, m), { ...A, y: A.y + shora });
    const klidne = performance.now() < usazeno;
    sc.cil(kde, { dotek: plan.g < 30, svisla: siroka, hned: hned || (shora > 0 && !klidne), pruznost: klidne ? [120, 19] : m > 0 ? [260, 26] : [185, 17] });
  }

  /** Změří zastávky po každé změně obsahu nebo okna. */
  function prepocti({ hned = true } = {}) {
    if (rezim !== 'duel' || !kroky.length) return;
    if (!hned) usazeno = performance.now() + 700;
    zmer();
    U = $('uvod').offsetHeight || 1; krok = kroky[0].el.offsetHeight || 1;
    const t = $('vzorec').hidden ? $('veta') : $('vzorec');
    spodek = t.offsetTop + t.offsetHeight + (siroka ? 48 : 30);
    if (ted >= 0 && !boj && kroky[Math.max(0, ted - 1)]) { plan = rozloz(kroky[Math.max(0, ted - 1)]); texty(true); }
    posun(hned);
  }

  const cti = (k) => { // pro čtečky obrazovky je odpověď u zastávky jako obyčejný text
    const kdo = { P: 'Ty.', L: `${jmeno}.`, oba: 'Oba.', nikdo: 'Nikdo.', nesedi: '' };
    const seznam = (s) => tituly(s).join(', ') || 'nic';
    k.sr.textContent = k.typ === 'cisla' ? `${jmeno} ${k.L}, ty ${k.P}.` : k.typ === 'soucet' ? (dopsano ? `${jmeno}: ${seznam('L')}. Ty: ${seznam('P')}.` : '') : k.v ? `${kdo[k.v.kdo]} ${k.v.proc}` : '';
  };

  // ---------- čtení: počty zpráv vedle sebe ----------
  let n = { L: 0, P: 0 }; let vidno = { L: 0, P: 0 }; let pocitadlo = 0;
  function pocty({ hned = false } = {}) {
    const okno = $('okno').getBoundingClientRect(); const r = box.getBoundingClientRect();
    const all = n.L + n.P; const f = all ? mez(n.L / all, 0.32, 0.68) : 0.5;
    const pas = siroka ? { ...A, w: okno.left - r.left - A.x - 28 } : { ...A, y: okno.bottom - r.top + 10, h: A.y + A.h - (okno.bottom - r.top) - 10 };
    podil = f;
    sc.cil(postav(f, mezera, pas, true), { dotek: true, svisla: true, hned, pruznost: [150, 19] });
  }
  function pocitej() { // čísla k cíli doběhnou, neskáčou
    pocitadlo = 0;
    if (rezim !== 'cte') return;
    for (const s of ['L', 'P']) { vidno[s] += Math.ceil((n[s] - vidno[s]) * 0.16); napis(s, cislo(vidno[s])); }
    if (vidno.L < n.L || vidno.P < n.P) pocitadlo = requestAnimationFrame(pocitej);
  }

  // ---------- okno, scroll, viditelnost ----------
  new IntersectionObserver(([e]) => { videt = e.isIntersecting; if (videt && bezi) sc.tik(bezi); }).observe(box);
  let bylo = [innerWidth, innerHeight];
  addEventListener('resize', () => {
    if (innerWidth === bylo[0] && innerHeight === bylo[1]) return;
    bylo = [innerWidth, innerHeight];
    if (rezim === 'duel') { prepocti(); return; }
    zmer();
    if (rezim === 'cte') pocty({ hned: true }); else if (rezim) opri(podil, { hned: true });
  });
  addEventListener('scroll', () => posun(), { passive: true });
  dal.addEventListener('click', () => { const next = kroky[Math.max(0, ted)]?.el || $('vysledek'); next.scrollIntoView({ behavior: 'smooth', block: 'start' }); });

  const prepni = (r) => {
    rezim = r; box.dataset.rezim = r; boj = null; skok(); cancelAnimationFrame(pocitadlo); pocitadlo = 0;
    head.style.opacity = ''; head.classList.remove('pryc'); clearTimeout(otazkaT); dal.hidden = r !== 'duel';
    for (const s of STRANY) { bub[s].co.replaceChildren(); bub[s].el.classList.remove('je'); bub[s].el.style.removeProperty('--jas'); }
  };

  return {
    /** Hádka na úvodu. Bez otázek (u chyb) jen stojí a svalují to na sebe. */
    hadka({ otazky = true, slova = ['ty', 'ne, ty'] } = {}) {
      const poprve = !rezim;
      prepni('hadka'); zmer(); napis('L', slova[0]); napis('P', slova[1]);
      if (poprve) sc.cil(postav(0.5, mezera, { x: A.x + A.w * 0.1, y: A.y + A.h * 0.16, w: A.w * 0.8, h: A.h * 0.68 }), { hned: true, svisla: siroka });
      kolo = { n: 0, od: 0, faze: -1 };
      opri(0.5, { pruznost: [170, 15] }); tikej(otazky ? tik : null);
    },
    /** Dvě jména z exportu: na sebe se ťukne (tlačítka jsou v #kdo přesně nad bublinami). */
    kdo(a, b) { prepni('kdo'); zmer(); napis('L', a); napis('P', b); tikej(null); opri(0.5); },
    cte(jm = '') {
      prepni('cte'); n = { L: 0, P: 0 }; vidno = { L: 0, P: 0 };
      napis('L', '0'); napis('P', '0');
      bub.L.co.append(el('p', 'cizi', jm || 'Protějšek')); bub.P.co.append(el('p', 'cizi', 'Ty'));
      zmer(); for (const s of ['L', 'P']) { bub[s].co.style.left = `${K * 0.8}px`; bub[s].co.style.top = `${K * 0.6}px`; bub[s].co.style.width = 'max-content'; bub[s].el.classList.add('je'); }
      tikej(null); pocty();
    },
    pocty(oni, ja, jm) {
      if (rezim !== 'cte') return;
      n = { L: oni, P: ja };
      if (jm) bub.L.co.firstChild.textContent = jm;
      pocty(); if (!pocitadlo) pocitej();
    },
    mysli(jm) {
      prepni('mysli'); jmeno = jm; zmer(); napis('L', jm); napis('P', 'Ty');
      otazka(OTAZKY[0].text); zapas({ n: 0, otazka: performance.now() + 2300 });
    },
    /** Postaví zastávky. cisla = spočítané otázky, na které je odpověď hned. Text úvodu už musí být na stránce. */
    vysledek({ jm, cisla }) {
      prepni('duel'); jmeno = jm; ted = -1; dopsano = false;
      kroky = [...cisla.map((c) => ({ typ: 'cisla', ...c })), ...OTAZKY.map((o) => ({ typ: 'otazka', id: o.id, otazka: o.text, titul: o.titul })), { typ: 'soucet', otazka: 'Když se to sečte' }];
      for (const k of kroky) { k.el = el('section', 'krok'); k.sr = el('p', 'sr-only'); k.el.append(el('h2', 'sr-only', k.otazka), k.sr); cti(k); }
      $('kroky').replaceChildren(...kroky.map((k) => k.el));
      napis('L', jm); napis('P', 'Ty');
      tikej(tik); prepocti({ hned: false });
    },
    /** Verdikt k otázce. Otázka, která k nim nesedí, se vynechá. */
    verdikt(id, v) {
      const i = kroky.findIndex((k) => k.id === id); const k = kroky[i];
      if (!k || k.v) return;
      if (v.kdo === 'nejde') {
        if (i + 1 > ted) { k.el.remove(); kroky.splice(i, 1); pozvanka(Math.max(0, ted)); return; }
        v = { kdo: 'nesedi', proc: 'Tahle otázka k\u00a0vám dvěma nejde.', dukaz: [] }; // už na ní někdo stojí
      }
      k.v = v; cti(k);
    },
    /** AI dopsala. Na co neodpověděla, to se vynechá. */
    hotovo() { dopsano = true; for (const k of kroky.filter((x) => x.typ === 'otazka' && !x.v)) this.verdikt(k.id, { kdo: 'nejde' }); kroky.forEach(cti); prepocti(); },
    ticho() { prepni('ticho'); kroky = []; dal.hidden = true; tikej(null); zmer(); sc.cil({ L: { l: 0, t: 0, r: 0, b: 0 }, P: { l: 0, t: 0, r: 0, b: 0 } }, { hned: true }); $('uvod').style.opacity = ''; },
    prepocti,
    get ladeni() { return { rezim, ted, podil, kroky, plan, A, U, krok, spodek, siroka, boj: Boolean(boj), hrany: sc.hrany }; },
  };
}
