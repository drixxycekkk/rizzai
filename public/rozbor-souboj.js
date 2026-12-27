// Souboj: dvě obří bubliny s očima, bílá je druhá strana, černá jsi ty. Tahle část říká scéně (rozbor-scena.js), kam se mají bubliny
// roztáhnout, kde mají tváře a co zrovna hrají (rozbor-scenky.js), a drží nad nimi texty. Na začátku se hádají, při čtení koukají do chatu
// a po rozboru se přetahují o každou otázku, na kterou se člověk zeptá. Dokud AI nerozhodne, nerozhodnou ani ony.
import { scena } from './rozbor-scena.js';
import { tvar, pruzina, hyb } from './rozbor-oci.js';
import { SCENKY, DOBRE } from './rozbor-scenky.js';
import { OTAZKY } from './rozbor-otazky.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; };
const lerp = (a, b, t) => a + (b - a) * t;
const mez = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const hladce = (a, b, x) => { const t = mez((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const cislo = (n) => n.toLocaleString('cs-CZ');
/** „Kdo je“ se na konci řádku netrhá. */
export const vazba = (t) => t.replace(/^Kdo (je|má|víc|se|z) /, 'Kdo\u00a0$1 ').replace(/ ([aikosuvz]) (?=\S)/gi, ' $1\u00a0');

const Z = 2.2;                       // jména jsou v rozbor.css velká 220 px a na místě se jen zmenšují, ať zůstanou ostrá; tady se počítá se stovkou
const V = 92;                        // výška slova v základní velikosti
const NAPOVEDA = { L: 'P', P: 'L' }; // kdo je pro koho ten druhý

/**
 * vyhra(krok) se zavolá, když padne verdikt. ptej(krok) má dojít pro odpověď a pak zavolat verdikt() nebo nejde().
 * posli(krok) pošle verdikt dál jako obrázek.
 */
export function souboj({ vyhra, ptej, posli } = {}) {
  const box = $('scena'); const head = $('head'); const lead = $('lead'); const html = document.documentElement;
  const tl = { dal: $('dal'), poslat: $('poslat'), vlastni: $('vlastni'), rozsud: $('rozsud') };
  let W = 0; let H = 0; let A = { x: 0, y: 0, w: 1, h: 1 }; let siroka = false; let tablet = false; let mezera = 8; let K = 24;
  let rezim = ''; let podil = 0.5; let videt = true; let bezi = null;
  const X = { E: new Float32Array(16), F: new Float32Array(16), G: new Float32Array(16), V: [0, 0, 1, 1], T: new Float32Array(16), J: new Float32Array(20), N: [0, 0, 0, 1], B: [0, 0, 0, 0], lampa: 0, tuk: 0, dech: [0, 0], cas: 0 };
  const sc = scena($('platno'), snimek);
  const tikej = (f) => { bezi = f; sc.tik(f); };
  const prst = { x: 0, y: 0, do: 0 }; // kam se zrovna ťuklo nebo kde jede myš
  const lampa = pruzina(); const tuk = pruzina();
  const otvor = pruzina(); const otv = { w: 0, h: 0, nad: false, dole: false, jas: 0 }; // „Rozsuď to“ je otvor vykrojený z obou bublin

  // ---------- kdo tu hraje ----------
  const lide = {};
  for (const s of ['L', 'P', 'S']) {
    const e = $(`b${s}`); const x = { s, el: e, jm: e.querySelector('b'), co: e.querySelector('.co'), w: 1, pata: 84, stred: 46, text: null };
    lide[s] = x;
    if (s === 'S') continue;
    const ef = { px: pruzina(), py: pruzina(), mer: pruzina(1), vri: pruzina(), dech: pruzina(), vid: pruzina(1), trese: 0 };
    Object.assign(x, { tv: tvar(), ef, fx: pruzina(), fy: pruzina(), fh: pruzina(), gx: 0, gy: 0, dm: sc.hodnota(), dx: sc.hodnota(), dy: sc.hodnota(), prvne: true, uskok: 0 });
    const smer = (kx, ky, d = 140) => { const a = kx - x.gx; const b = ky - x.gy; const r = Math.hypot(a, b) || 1; const k = Math.min(1, r / d) / r; x.tv.kouka(a * k, b * k); };
    Object.assign(x, {
      nalada: (n) => x.tv.nalada(performance.now() < x.uskok ? 'sok' : n), mrkni: () => x.tv.mrkni(), spiklenec: () => x.tv.spiklenec(),
      posun: (a, b) => { ef.px.c = a; ef.py.c = b; }, mer: (k) => { ef.mer.c = k; }, vri: (k) => { ef.vri.c = k; }, dech: (b) => { ef.dech.c = b; }, vid: (k) => { ef.vid.c = k; }, trese: (k) => { ef.trese = k; },
      duch: (ano) => { if (x.jeDuch !== ano) { x.jeDuch = ano; e.classList.toggle('duch', ano); } },
      na(kam) {
        if (performance.now() < prst.do) { smer(prst.x, prst.y, 110); return; } // co se hne, na to se kouknou oba
        const j = lide[NAPOVEDA[s]]; const v = siroka ? [s === 'L' ? -0.95 : 0.95, -0.15] : [s === 'L' ? -0.85 : 0.85, s === 'L' ? -0.5 : 0.4];
        if (Array.isArray(kam)) x.tv.kouka(...kam);
        else if (kam === 'druhy') smer(j.gx, j.gy);
        else if (kam === 'vlajky') smer(j.gx, j.q.t - 20);
        else if (kam === 'text') x.tv.kouka(siroka ? -0.35 : -0.5, 0.95);
        else if (kam === 'dal') smer(siroka ? A.x + 90 : A.x + A.w * 0.5, H);
        else if (kam === 'stred') smer(A.x + A.w / 2, A.y + A.h / 2, 60);
        else if (kam === 'pryc') x.tv.kouka(...v);
        else x.tv.kouka(0, 0);
      },
    });
  }
  const { L: BILA, P: CERNA } = lide;

  // ---------- rozměry ----------
  function zmer() {
    const r = box.getBoundingClientRect(); const a = $('arena').getBoundingClientRect();
    W = r.width; H = r.height; siroka = W > H * 1.1 && W >= (H < 500 ? 560 : 700); tablet = !siroka && W >= 600; // stejně jako v rozbor.css
    mezera = siroka ? 12 : 8; K = siroka ? mez(W * 0.03, 26, 48) : tablet ? 40 : 24;
    box.classList.toggle('siroka', siroka);
    const shora = $('dotaz').hidden ? 0 : $('dotaz').offsetHeight + (siroka ? 18 : 12); // pole pro vlastní otázku stojí nad bublinami
    A = { x: a.left - r.left, y: a.top - r.top + shora, w: a.width, h: a.height - shora };
    sc.rohy.velky = siroka ? mez(A.h * 0.12, 40, 72) : tablet ? 60 : 46; sc.rohy.maly = siroka ? 18 : 13;
    if (!tl.rozsud.hidden) { otv.w = tl.rozsud.offsetWidth; otv.h = tl.rozsud.offsetHeight; }
    sc.velikost(W, H, Math.min(devicePixelRatio || 1, W < 600 ? 3 : 2));
  }
  const skok = () => { BILA.skok = true; CERNA.skok = true; }; // jména teď patří jinam: ať tam dojedou, ne přeskočí
  function napis(s, text) {
    const x = lide[s];
    if (x.text === text) return;
    x.text = text; x.jm.textContent = text;
    x.w = (x.jm.offsetWidth || 1) / Z;
    x.pata = /[gjpqyý,]/.test(text) ? 104 : 84; // kde slovo končí: „Ty“ sahá níž než „Honza“
    x.stred = text === text.toLowerCase() && !/^[\d\s]*$/.test(text) ? 57 : x.pata > 90 ? 51 : 46; // kde má na pohled prostředek
    x.skok = true;
    sc.prekresli();
  }
  /** Dva obdélníky z arény: f = díl bílé, g = mezera mezi nimi, shora = o kolik má níž začínat vítěz (stojí na něm vlajky). */
  function postav(f, g = mezera, a = A, svisla = siroka) {
    const s = svisla ? a.x + a.w * f : a.y + a.h * f; const k = { l: a.x, t: a.y, r: a.x + a.w, b: a.y + a.h };
    return svisla ? { L: { ...k, r: s - g / 2 }, P: { ...k, l: s + g / 2 } } : { L: { ...k, b: s - g / 2 }, P: { ...k, t: s + g / 2 } };
  }
  const opri = (f, o = {}) => { podil = f; sc.cil(postav(f), { dotek: true, svisla: siroka, ...o }); };

  // ---------- kde má bublina jméno a tvář ----------
  let plan = { f: 0.5, g: 8, kde: [] };
  const vejde = (x, w, strop) => Math.min(strop, w / x.w);

  /** Slovo vedle tváře (telefon) nebo pod ní (počítač): hádka, přemýšlení a „Kdo z toho jsi ty?“ */
  function vedle(x, w, h) {
    if (siroka) {
      const hh = mez(Math.min(w * 0.13, h * 0.145), 14, 92); const m = Math.min((w - 2 * K) / x.w, h * 0.0042, 3);
      return { nx: (w - x.w * m) / 2, ny: h * 0.7 - x.stred * m, m, fx: w / 2, fy: h * 0.32, hh };
    }
    const hh = mez(h * 0.19, 9, tablet ? 84 : 46); const bok = K + hh * 1.86;
    const vlevo = x.s === 'L'; const oko = x.hh ? x.gx + x.tv.pohled[0] * x.hh : 0; const tvar = x.hh ? (vlevo ? x.q.r - oko : oko - x.q.l) + x.hh * 2.2 + 4 : 0; // kam tvář zrovna sahá: když se přesouvá, slovo jí uhne
    const m = Math.max(0.05, Math.min((w - 2 * K - hh * 5 - 8) / x.w, (w - K - tvar - 8) / x.w, (h / 2 - 8) / Math.max(x.pata - x.stred, x.stred - 11), 2.2));
    return { nx: vlevo ? K : w - K - x.w * m, ny: h / 2 - x.stred * m, m, fx: vlevo ? w - bok : bok, fy: h * 0.49, hh };
  }
  /** Tvář uprostřed a jméno u vnějšího kraje. Zmáčknutá bublina má jméno a tvář vedle sebe. */
  function pulka(x, w, h) {
    if (siroka) {
      const m = vejde(x, w - 2 * K, mez(A.h * 0.0017, 0.5, 1.1)); const hh = mez(Math.min(w * 0.14, h * 0.15), 12, 96);
      return { nx: K, ny: h - V * m - K * 0.62, m, fx: w / 2, fy: (h - V * m - K * 0.4) * 0.5, hh };
    }
    const t = hladce(0.27, 0.45, h / A.h); const m = vejde(x, w - 2 * K, tablet ? 0.8 : 0.5); const mp = vejde(x, w * 0.62 - K, tablet ? 0.66 : 0.4); const mm = lerp(mp, m, t);
    const hp = mez(h * 0.2, 7, tablet ? 40 : 22); const hh = lerp(hp, mez(h * 0.17, 12, tablet ? 100 : 58), t);
    const vnejsi = x.s === 'L' ? K * 0.62 : h - V * mm - K * 0.45;
    const tesno = x.s === 'L' && h * 0.61 - hh * 1.8 < vnejsi + x.pata * mm; // na malém telefonu se tvář pod jméno nevejde, stojí vedle něj
    const stred = tesno ? mez(K + x.w * mm + 8 + 2.1 * hh, w / 2, w - K - 1.86 * hh) : w / 2;
    return { nx: K, ny: lerp(h / 2 - x.stred * mm, vnejsi, t), m: mm, fx: lerp(w - K - 1.86 * hp, stred, t), fy: lerp(h / 2, h * (x.s === 'L' ? 0.61 : 0.42), t), hh };
  }
  /** Kde má být jméno a tvář podle toho, jak je bublina zrovna velká. Mezi rozloženími se plynule přechází, takže to sedí i při tažení prstem. */
  function kam(x, w, h) {
    if (rezim === 'cte') {
      const m = Math.min(siroka ? 1.5 : tablet ? 1 : 0.6, (w - 1.5 * K) / x.w); const hh = mez(Math.min(w * 0.09, h * 0.13), 6, 34);
      return { nx: K * 0.75, ny: h - V * m - K * 0.42, m, fx: siroka ? w / 2 : w - K * 0.75 - 1.86 * hh, fy: siroka ? h * 0.4 : K * 0.6 + 12, hh: siroka ? hh * 1.7 : hh };
    }
    if (rezim !== 'duel') return vedle(x, w, h);
    const a = pulka(x, w, h); const p = plan.jm?.[x.s];
    if (!p || boj) return a;
    const ted = siroka ? w / A.w : h / A.h; // jak daleko je bublina od velikosti, pro kterou je text rozvržený
    const t = plan.vitez ? hladce(0.5, Math.max(0.52, p.cast * 0.97), ted) : 1 - hladce(0.02, 0.18, Math.abs(ted - p.cast));
    return t <= 0 ? a : { nx: K, ny: lerp(a.ny, p.y, t), m: lerp(a.m, p.m, t), fx: lerp(a.fx, p.fx, t), fy: lerp(a.fy, p.fy, t), hh: lerp(a.hh, p.hh, t) };
  }

  // ---------- každý snímek: co kdo hraje, texty a oči na svoje místo ----------
  const slzy = [0, 1, 2, 3].map((i) => ({ i, od: -1 })); let placeS = null;
  const vlajky = { kdo: null, n: 0, vys: [0, 1, 2, 3, 4].map(() => pruzina()) };
  function snimek({ L, P, ohyb, osa }, dt) {
    const now = performance.now(); X.cas = now / 1000 % 3600;
    BILA.q = osa ? { ...L, r: L.r + ohyb } : { ...L, b: L.b + ohyb }; CERNA.q = osa ? { ...P, l: P.l + ohyb } : { ...P, t: P.t + ohyb }; // slovo uhne i vyboulené spáře
    for (const x of [BILA, CERNA]) { const { ef } = x; ef.px.c = 0; ef.py.c = 0; ef.mer.c = 1; ef.vri.c = 0; ef.dech.c = 0; ef.vid.c = 1; ef.trese = 0; }
    placeS = null; vlajky.n = 0;
    hraj(now);
    for (const x of [BILA, CERNA]) {
      const { q, ef } = x; const w = q.r - q.l; const h = q.b - q.t; const c = kam(x, w, h);
      // jméno se drží bubliny přesně; jen když se změní text nebo rozložení, dojede na nové místo pružinou
      const m = Math.max(0.01, c.m) * 100;
      if (x.skok) { x.skok = false; if (x.bylM) { x.dm.x = x.bylM - m; x.dx.x = x.bylX - c.nx; x.dy.x = x.bylY - c.ny; } }
      x.bylM = m + x.dm.x; x.bylX = c.nx + x.dx.x; x.bylY = c.ny + x.dy.x;
      x.el.style.transform = `translate3d(${q.l.toFixed(2)}px,${q.t.toFixed(2)}px,0)`;
      x.jm.style.transform = `translate3d(${x.bylX.toFixed(2)}px,${x.bylY.toFixed(2)}px,0) scale(${(x.bylM / 100 / Z).toFixed(4)})`;
      // tvář
      const [, , bw, bh] = X.B; const od = x.s === 'L' ? -1 : 1; // otvor s tlačítkem tváře odtlačí od spáry
      x.fx.c = c.fx + (siroka ? od * bw * 0.42 : 0); x.fy.c = c.fy; x.fh.c = c.hh;
      if (x.prvne && w > 20) { x.prvne = false; for (const s of [x.fx, x.fy, x.fh]) { s.x = s.c; s.v = 0; } }
      for (const s of [x.fx, x.fy, x.fh]) hyb(s, 300, 27, dt);
      hyb(ef.px, 340, 30, dt); hyb(ef.py, 340, 30, dt); hyb(ef.mer, 700, 44, dt); hyb(ef.vri, 120, 20, dt); hyb(ef.dech, 700, 44, dt); hyb(ef.vid, 90, 18, dt);
      const hh = w < 20 || h < 20 ? 0 : Math.max(0, x.fh.x * ef.mer.x); const t = ef.trese * hh * 0.045;
      x.hh = hh; x.gx = q.l + x.fx.x + ef.px.x * hh + Math.sin(now * 0.071) * t; x.gy = q.t + x.fy.x + ef.py.x * hh + Math.sin(now * 0.093) * t * 0.6;
      x.tv.krok(dt);
      if (hh) { // ať koukají kamkoliv, z bubliny nevylezou
        const [px, py] = x.tv.pohled; const sx = Math.min(w / 2, 12 + hh * 2.02); const sy = Math.min(h / 2, 9 + hh * 1.08);
        const [vx, vy] = siroka ? [Math.max(0, bw - 4), 0] : [0, Math.max(0, bh - 4)]; // a pod otvor taky nezajedou
        x.gx = mez(x.gx + px * hh, q.l + sx + (od > 0 ? vx : 0), q.r - sx - (od < 0 ? vx : 0)) - px * hh;
        x.gy = mez(x.gy + py * hh, q.t + sy + (od > 0 ? vy : 0), q.b - sy - (od < 0 ? vy : 0)) - py * hh;
      }
      x.tv.oci(x.gx, x.gy, hh, X.E, X.F, X.G, x.s === 'L' ? 0 : 2);
    }
    X.V = [BILA.ef.vri.x, CERNA.ef.vri.x, mez(BILA.ef.vid.x), mez(CERNA.ef.vid.x)]; X.dech = [BILA.ef.dech.x, CERNA.ef.dech.x];
    hyb(lampa, 34, 7, dt); hyb(tuk, 420, 17, dt); X.lampa = lampa.x; X.tuk = tuk.x;
    kresliSlzy(now); kresliVlajky(dt);
    otvor.c = tl.rozsud.hidden || otv.jas < 0.5 ? 0 : otv.dole ? 0.92 : otv.nad ? 1.06 : 1; hyb(otvor, otvor.c ? 330 : 900, otvor.c ? 19 : 50, dt);
    const o = Math.max(0, otvor.x); X.B = [A.x + A.w / 2, A.y + A.h / 2, (otv.w / 2) * o, (otv.h / 2) * o];
    tl.rozsud.style.opacity = String(hladce(0.7, 0.96, o)); tl.rozsud.style.transform = `translate(-50%, -50%) scale(${mez(o, 0.6, 1.2).toFixed(4)})`;
    return X;
  }
  function kresliSlzy(now) { // stříkají do stran jako z fontány
    for (const s of slzy) {
      const o = s.i * 4; const zije = s.od > 0 && now - s.od < 900;
      if (!zije && placeS && now > (slzy.dalsi || 0)) { s.od = now; s.x = placeS; slzy.dalsi = now + 190; }
      const t = s.od > 0 ? (now - s.od) / 1000 : 9;
      if (t > 0.9 || !s.x) { X.T[o + 3] = 0; continue; }
      const { x } = s; const k = s.i % 2 ? 1 : -1; const e = (x.s === 'L' ? 0 : 8) + (k > 0 ? 4 : 0);
      X.T[o] = X.E[e] + k * x.hh * (0.5 + 2.5 * t); X.T[o + 1] = X.E[e + 1] + x.hh * (0.1 - 1.9 * t + 5.4 * t * t); X.T[o + 2] = x.hh * 0.2 * Math.min(1, t * 7); X.T[o + 3] = 1 - hladce(0.62, 0.9, t);
    }
  }
  function kresliVlajky(dt) {
    const { kdo, vys } = vlajky; const n = vlajky.n || vlajky.bylo || 0; if (vlajky.n) vlajky.bylo = vlajky.n;
    const v = siroka ? mez(A.h * 0.13, 40, 84) : tablet ? 74 : 44;
    vys.forEach((s, i) => {
      s.c = i < vlajky.n && (!i || vys[i - 1].x > v * 0.35) ? v * [1, 0.82, 1.06, 0.88, 0.96][i] : 0; hyb(s, 260, 15, dt);
      const o = i * 4; if (!kdo || s.x < 1.5) { X.J[o + 2] = 0; return; }
      const w = kdo.q.r - kdo.q.l; X.J[o] = kdo.q.l + w * (0.12 + (0.76 * [2, 0, 4, 1, 3][i % 5] + 0.2) / 5) - (n < 4 ? 0 : v * 0.1); X.J[o + 1] = kdo.q.t + 3; X.J[o + 2] = s.x; X.J[o + 3] = i * 1.9;
    });
  }

  // ---------- co se zrovna hraje ----------
  let hra = { co: '', od: 0, V: BILA, D: CERNA, hodne: false }; let poradi = 0;
  const pust = (co, vitez = 'L', hodne = false) => { const id = `${co}${vitez}`; if (hra.id === id) return; hra = { id, co, od: performance.now(), V: lide[vitez], D: lide[NAPOVEDA[vitez]], hodne, j: [] }; };
  const pomoc = { // co můžou scénky dělat navíc
    get hodne() { return hra.hodne; }, get svisle() { return !siroka; },
    takt: (T, delka, od = 0) => { const t = (hra.t - od) % T; return hra.t >= od && t < delka; },
    jednou(T, fn, od = 0) { const i = poradi; poradi += 1; const n = Math.floor((hra.t - od) / T); if (hra.t >= od && n !== hra.j[i]) { hra.j[i] = n; fn(); } },
    drc(k) { const s = hra.V.s === 'L' ? 1 : -1; tuk.v += s * k * (siroka ? 900 : 620); hra.D.ef.py.v -= k * 16; },
    slzy: (o, ano) => { if (ano) placeS = o; },
    vlajky: (o, n) => { vlajky.kdo = o; vlajky.n = n; },
  };
  function hraj(now) {
    const oba = [BILA, CERNA];
    if (rezim === 'potme' || rezim === 'ticho') return;
    if (rezim === 'hadka') { tvareHadky(now); return; }
    if (rezim === 'kdo') { for (const x of oba) { x.nalada(kdoNa === x.s ? 'radost' : 'klid'); x.na(kdoNa && kdoNa !== x.s ? 'druhy' : 'ty'); } return; }
    if (rezim === 'cte') { tvareCteni(now); return; }
    if (boj) { tvareBoje(now); return; }
    if (rezim !== 'duel' || daleko > 0.6 || !SCENKY[hra.co]) { for (const x of oba) { x.nalada('klid'); x.na('druhy'); x.duch(false); } return; }
    hra.t = (now - hra.od) / 1000; poradi = 0; hra.D.duch(false); if (hra.co !== 'ghosting') hra.V.duch(false);
    SCENKY[hra.co](pomoc, hra.t, hra.V, hra.D);
  }

  // ---------- otázka nahoře ----------
  let otazkaT = 0;
  function otazka(text, hned = false) {
    clearTimeout(otazkaT);
    const t = vazba(text); const n = t.length;
    const dej = () => { head.textContent = t; head.classList.toggle('delsi', n > 34 && n <= 76); head.classList.toggle('dlouha', n > 76); head.classList.remove('pryc'); };
    if (hned || head.textContent === t) { dej(); return; }
    head.classList.add('pryc');
    otazkaT = setTimeout(dej, 130);
  }

  // ---------- přetlačování ----------
  let boj = null;
  /** Střídavě zatlačí jeden a druhý, pokaždé jinak silně. Co chvíli oba přestanou a kouknou na tebe. */
  function tlac(now) {
    if (now > boj.pauza && now < boj.pauza + 760) { if (!boj.stoji) { boj.stoji = true; opri(0.5, { pruznost: [150, 20] }); } return; }
    if (boj.stoji) { boj.stoji = false; boj.pauza = now + 2300 + Math.random() * 900; boj.dalsi = 0; }
    if (now < boj.dalsi) return;
    boj.smer = -boj.smer;
    boj.sila = 0.055 + Math.random() * 0.105;
    const s = boj.smer * boj.sila;
    boj.dalsi = now + 240 + Math.random() * 230;
    opri(mez(0.5 + s, 0.3, 0.7), { pruznost: [230, 15] });
    sc.strc(s * (siroka ? A.w : A.h) * 5);
  }
  const zapas = (o) => { boj = { smer: Math.random() < 0.5 ? 1 : -1, sila: 0.1, dalsi: 0, pauza: performance.now() + 1900 + Math.random() * 700, ...o }; skok(); tikej(tik); };
  function tvareBoje(now) {
    const { smer, sila, stoji } = boj; const V1 = smer > 0 ? BILA : CERNA; const D1 = smer > 0 ? CERNA : BILA;
    if (stoji) { for (const x of [BILA, CERNA]) { x.nalada('klid'); x.na(now - boj.pauza < 430 ? 'ty' : 'druhy'); } return; }
    V1.nalada(sila > 0.12 ? 'rev' : 'zlost'); D1.nalada(sila > 0.1 ? 'tlak' : 'namaha'); V1.na('druhy'); D1.na('druhy'); D1.trese(sila * 7);
  }

  // ---------- hádka na úvodu ----------
  // čas, díl bílé, nálada a slovo bílé, nálada a slovo černé, kam koukají
  const HADKA = [
    [0, 0.5, 'zlost', 'ty', 'zlost', 'ne, ty', 'druhy'], [650, 0.67, 'zlost', 'ty', 'namaha', 'ne, ty', 'druhy'], [1400, 0.34, 'namaha', 'ty', 'zlost', 'ne, ty', 'druhy'],
    [2150, 0.7, 'rev', 'TY', 'tlak', 'ne, ty', 'druhy'], [2950, 0.29, 'tlak', 'TY', 'rev', 'NE, TY', 'druhy'], [3750, 0.5, 'nuda', 'TY', 'nuda', 'NE, TY', 'ty'], [4700, 0.5, 'klid', 'TY', 'klid', 'NE, TY', 'dal'],
  ];
  const UVOD = ['Kdo z\u00a0vás to\u00a0kazí?', ...['toxic', 'miluje', 'ghosting', 'drama', 'pravda', 'manipuluje', 'loyal', 'redflagy', 'vyspelost', 'partner'].map((id) => OTAZKY.find((o) => o.id === id).text)];
  let kolo = { n: 0, od: 0, faze: -1, otazky: true };
  function hadej(now) {
    if (!kolo.od) kolo.od = now;
    const t = now - kolo.od;
    if (t > 5700) { kolo = { ...kolo, n: (kolo.n + 1) % UVOD.length, od: now, faze: -1 }; if (kolo.otazky) otazka(UVOD[kolo.n]); return; }
    let i = HADKA.length - 1; while (i > 0 && t < HADKA[i][0]) i -= 1;
    if (i === kolo.faze) return;
    kolo.faze = i;
    const [, f, , l, , p] = HADKA[i];
    if (kolo.otazky) { napis('L', l); napis('P', p); }
    opri(f, { pruznost: [210, 17] });
    if (i) sc.strc((f - podil) * (siroka ? A.w : A.h) * 3.4);
    if (i === 5) { BILA.mrkni(); setTimeout(() => CERNA.mrkni(), 160); }
  }
  function tvareHadky() {
    const [, , n1, , n2, , kam1] = HADKA[Math.max(0, kolo.faze)];
    BILA.nalada(n1); CERNA.nalada(n2); BILA.na(kam1); CERNA.na(kam1);
    for (const [x, n] of [[BILA, n1], [CERNA, n2]]) if (n === 'tlak') x.trese(0.8);
  }

  // ---------- otevření potmě: dva páry očí se najdou a pak se rozsvítí ----------
  let tma = null;
  function rozsvecuj(now) {
    if (!tma.od) tma.od = now;
    const t = now - tma.od; const uz = (ms, fn) => { if (t >= ms && !tma[ms]) { tma[ms] = true; fn(); } };
    uz(240, () => { BILA.tv.zavri(false); BILA.nalada('nuda'); BILA.tv.kouka(-0.8, 0.1); });
    uz(620, () => BILA.tv.kouka(0.8, -0.1));
    uz(760, () => { CERNA.tv.zavri(false); CERNA.nalada('nuda'); CERNA.tv.kouka(0.7, 0.2); });
    uz(1020, () => { BILA.tv.kouka(0, 0); BILA.na('druhy'); });
    uz(1180, () => CERNA.na('druhy'));
    uz(1330, () => { for (const x of [BILA, CERNA]) { x.tv.nalada('sok'); x.ef.py.v = -9; } });
    if (t < 1560) return;
    const k = mez((t - 1560) / 680); const r = (k * k * (3 - 2 * k)) * tma.r;
    X.N = [tma.x, tma.y, r, 0];
    $('plocha').style.clipPath = `circle(${Math.max(0, r - 34).toFixed(1)}px at ${tma.x.toFixed(1)}px ${tma.y.toFixed(1)}px)`;
    uz(1700, () => { BILA.jm.style.opacity = ''; CERNA.jm.style.opacity = ''; for (const x of [BILA, CERNA]) x.tv.nalada('zlost'); });
    if (k >= 1) konecTmy();
  }
  function konecTmy() {
    X.N = [0, 0, 0, 1]; $('plocha').style.clipPath = ''; html.classList.remove('potme'); BILA.jm.style.opacity = ''; CERNA.jm.style.opacity = '';
    for (const x of [BILA, CERNA]) x.tv.zavri(false);
    const barva = document.querySelector('meta[name=theme-color]'); if (barva) barva.content = '#00C2F5';
    if (tma) { tma = null; rezim = 'hadka'; box.dataset.rezim = 'hadka'; kolo.od = 0; kolo.faze = -1; }
  }

  // ---------- čtení: počty zpráv vedle sebe ----------
  let n = { L: 0, P: 0 }; let vidno = { L: 0, P: 0 }; let pocitadlo = 0; let kdoNa = ''; let lekly = 0;
  function tvareCteni(now) { // oči jedou po řádcích, občas se na sebe kouknou, a když přibude hodně zpráv, leknou se
    const t = now / 1000; const r = (t * 1.25) % 1; const spolu = t % 6.4 < 0.9;
    for (const x of [BILA, CERNA]) {
      x.nalada(now < lekly ? 'sok' : 'klid');
      if (spolu) x.na('druhy'); else { const cte = lerp(-0.75, 0.75, hladce(0, 0.86, r)); x.na(siroka ? [0.95, cte * 0.5] : [cte, -0.85]); }
    }
  }
  function pocty({ hned = false } = {}) {
    const okno = $('okno').getBoundingClientRect(); const r = box.getBoundingClientRect();
    const all = n.L + n.P; const f = all ? mez(n.L / all, 0.34, 0.66) : 0.5;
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

  function tik(now) {
    if (!videt) return false;
    if (rezim === 'potme') { rozsvecuj(now); return true; }
    if (rezim === 'hadka') { hadej(now); return true; }
    if (rezim === 'mysli') { tlac(now); return true; }
    if (rezim === 'duel' && boj) {
      const k = boj.k;
      if (now > boj.konec && hotovy(k)) {
        if (k.v && !boj.lest && (k.v.kdo === 'L' || k.v.kdo === 'P')) { // ještě na chvilku to vypadá obráceně
          boj.lest = true; boj.konec = now + 430; boj.smer = k.v.kdo === 'L' ? -1 : 1; boj.sila = 0.2; boj.dalsi = Infinity; boj.pauza = Infinity; boj.stoji = false;
          opri(k.v.kdo === 'L' ? 0.3 : 0.7, { pruznost: [260, 19] }); return true;
        }
        boj = null; rozhodni(k);
      } else tlac(now);
    }
    return true;
  }

  // ---------- zastávky ve scrollu: nejdřív počty, pak list s rozborem a za ním otázky ----------
  let kroky = []; let ted = -1; let jmeno = ''; let U = 1; let krok = 1; let nA = 0; let yB = 0; let spodek = 0; let usazeno = 0; let daleko = 0; let smiSe = false;
  const hotovy = (k) => k.typ === 'cisla' || Boolean(k.v);
  const jeOtazka = (k) => k?.typ === 'otazka' || k?.typ === 'vlastni';
  const tituly = (kdo) => kroky.filter((k) => k.typ === 'otazka' && (k.v?.kdo === kdo || k.v?.kdo === 'oba')).map((k) => k.titul);
  const tady = () => kroky[Math.max(0, ted - 1)];

  /** Vloží text do bubliny a vrátí, jak je vysoký. */
  function dej(s, w, ...nodes) {
    const { co } = lide[s];
    co.style.width = `${Math.max(80, w)}px`; co.style.height = 'auto';
    co.replaceChildren(...nodes);
    return co.offsetHeight;
  }
  const citace = (v) => { const t = el('div', 'talk'); for (const q of v.dukaz || []) t.append(el('p', `say ${q.k === 'P' ? 'me' : 'them'}`, q.t)); return t; };

  /** Co je u zastávky v bublinách a jak jsou velké: f = díl bílé, g = mezera, kde = v kterých je text, jm = místo pro jméno a tvář. */
  function rozloz(k) {
    const dole = K * (siroka ? 0.8 : 0.85); const osa = siroka ? A.w : A.h;
    const sirka = (f) => (siroka ? A.w * f - mezera / 2 : A.w) - 2 * K;
    skok();
    for (const x of Object.values(lide)) x.co.replaceChildren();

    if (k.typ === 'cisla' || k.typ === 'soucet') { // text je v obou bublinách, tvář vedle něj
      const soucet = k.typ === 'soucet'; const jmena = soucet ? { L: tituly('L'), P: tituly('P') } : null; const jm = {}; const vyska = {}; const m = {}; const telo = {};
      let f = soucet ? jmena.L.length / Math.max(1, jmena.L.length + jmena.P.length) || 0.5 : k.podil;
      if (siroka) f = mez(f, 0.34, 0.66);
      const hh = siroka ? mez(Math.min(A.w * 0.045, A.h * 0.1), 12, 60) : tablet ? 44 : soucet ? 17 : mez(A.h * 0.055, 14, 30);
      const sloz = (husta) => {
        for (const s of ['L', 'P']) {
          const w = sirka(s === 'L' ? f : 1 - f) - (soucet || siroka ? 0 : hh * 3.9);
          m[s] = Math.min(vejde(lide[s], w - (soucet && !siroka ? hh * 4 : 0), siroka ? mez(A.h * 0.0022, 0.5, 1.4) : tablet ? 0.9 : soucet ? 0.46 : 0.56));
          const node = soucet ? el('ul', husta ? 'tituly husta' : 'tituly') : el('p', 'kolik', k[s]);
          if (k.pozn) node.append(' ', el('small', '', k.pozn));
          if (soucet) node.append(...(jmena[s].length ? jmena[s] : ['zatím nic']).map((t) => el('li', '', t)));
          telo[s] = dej(s, w, node); vyska[s] = K * 0.7 + lide[s].pata * m[s] + 10 + telo[s] + dole;
        }
      };
      sloz(false);
      if (soucet && (siroka ? Math.max(vyska.L, vyska.P) : vyska.L + vyska.P + mezera) > A.h) sloz(true);
      if (!siroka) f = vyska.L + vyska.P + mezera > A.h ? vyska.L / (vyska.L + vyska.P) : mez(f, (vyska.L + mezera / 2) / A.h, 1 - (vyska.P + mezera / 2) / A.h);
      for (const s of ['L', 'P']) {
        const cast = s === 'L' ? f : 1 - f; const x = lide[s]; const w = siroka ? A.w * cast - mezera / 2 : A.w; const h = siroka ? A.h : A.h * cast - mezera / 2;
        const blok = lide[s].pata * m[s] + 10 + telo[s] + dole; const y = siroka ? h - blok : Math.max(K * 0.7, (h - blok + dole) / 2 - (soucet ? 0 : 4)); // na výšku je text uprostřed bubliny
        x.co.style.left = `${K}px`; x.co.style.top = `${y + x.pata * m[s] + 10}px`;
        jm[s] = { m: m[s], y, cast, hh, fx: siroka ? w / 2 : w - K - 1.86 * hh, fy: siroka ? Math.max(hh * 1.4, (h - blok) * 0.54) : soucet ? y + x.stred * m[s] : h / 2 };
      }
      return { f, g: mezera, kde: ['L', 'P'], jm };
    }

    const { v } = k;
    if (!v) return { f: 0.5, g: mezera, kde: [] };
    const proc = () => el('p', 'proc', v.proc);
    if (v.kdo === 'L' || v.kdo === 'P') {
      const s = v.kdo; const x = lide[s]; const talk = citace(v); const shora = k.id === 'redflagy' ? (siroka ? mez(A.h * 0.12, 38, 80) : tablet ? 74 : 44) : 0;
      let dil = siroka ? (v.hodne ? 0.75 : 0.66) : (v.hodne ? 0.8 : 0.68);
      const w = sirka(dil); const max = siroka ? A.h - shora : A.h - mezera - (tablet ? 130 : mez(A.h * 0.14, 56, 84)) - shora;
      let m = vejde(x, w * (siroka ? 0.5 : 1), siroka ? mez(A.h * 0.0026, 0.6, 1.9) : tablet ? 1.3 : mez(A.h * 0.00145, 0.5, 0.78));
      let telo = dej(s, w, proc(), ...(talk.children.length ? [talk] : []));
      const blok = () => x.pata * m + (siroka ? 18 : x.pata > 90 ? 8 : 13) + telo + dole;
      const tvari = siroka ? mez(A.h * 0.3, 70, 330) : tablet ? 220 : mez(A.h * 0.23, 74, 150); // kolik místa má zůstat pro oči
      while (blok() + tvari > max && talk.children.length > (siroka ? 0 : 1)) { talk.lastChild.remove(); if (!talk.children.length) talk.remove(); telo = x.co.offsetHeight; }
      if (blok() + tvari * 0.72 > max && talk.children.length) { talk.remove(); telo = x.co.offsetHeight; }
      if (blok() + tvari * 0.6 > max) m = Math.max(0.36, m - (blok() + tvari * 0.6 - max) / x.pata);
      if (!siroka) dil = mez((blok() + tvari + mezera / 2 + shora) / osa, dil, (max + shora + mezera / 2) / osa);
      const h = siroka ? A.h - shora : A.h * dil - mezera / 2 - shora; const sir = siroka ? A.w * dil - mezera / 2 : A.w; const misto = h - blok();
      x.co.style.left = `${K}px`; x.co.style.top = `${h - telo - dole}px`;
      return { f: s === 'L' ? dil : 1 - dil, g: mezera, shora, vitez: s, kde: [s], jm: { [s]: { m, y: misto, cast: (siroka ? sir : h) / osa, fx: sir / 2, fy: misto * 0.54, hh: mez(misto * 0.27, 9, siroka ? 112 : tablet ? 110 : 62) } } };
    }
    // nikdo nevyhrál nebo to není otázka na jednoho z nich: bubliny se rozestoupí a odpověď stojí mezi nimi na modré
    const S = lide.S; napis('S', v.slovo || { nikdo: 'Nikdo', oba: 'Oba' }[v.kdo] || 'To nevím');
    const w = siroka ? A.w * 0.42 : A.w - 2 * K; const talk = citace(v); const dva = S.w > (w / (siroka ? 1.0 : 0.62)); // delší odpověď má menší písmo
    const m = vejde(S, w, siroka ? mez(A.h * 0.0026, 0.6, 1.8) : tablet ? 1.6 : 1.05); S.dlouhe = dva;
    let telo = dej('S', w, proc(), talk); const max = siroka ? A.h : A.h - mezera - 2 * (tablet ? 120 : 62);
    while (S.pata * m + 12 + telo + 40 > max && talk.children.length) { talk.lastChild.remove(); telo = S.co.offsetHeight; }
    const obsah = S.pata * m + 12 + telo; const g = siroka ? A.w * 0.5 : mez(obsah + 48, A.h * 0.5, max);
    S.el.style.transform = `translate3d(${(A.x + (siroka ? (A.w - w) / 2 : K)).toFixed(1)}px,${(A.y + (A.h - obsah) / 2).toFixed(1)}px,0)`;
    S.jm.style.transform = `scale(${(m / Z).toFixed(4)})`;
    S.co.style.left = '0px'; S.co.style.top = `${S.pata * m + 12}px`;
    return { f: 0.5, g, kde: ['S'] };
  }

  const texty = (ano) => { for (const [s, x] of Object.entries(lide)) x.el.classList.toggle('je', ano && plan.kde.includes(s)); };
  /** Kdo u zastávky hraje co. */
  function obsad(k) {
    if (k.typ === 'cisla') { pust(k.hra, k.podil >= 0.5 ? 'L' : 'P'); return; }
    if (k.typ === 'soucet') { pust('soucet', tituly('L').length > tituly('P').length ? 'L' : 'P'); return; }
    const { v } = k; const dobre = DOBRE.has(k.id);
    if (!v) pust(k.typ === 'vlastni' ? 'pise_si' : dobre ? 'cekaDobre' : 'cekaSpatne', 'L');
    else if (v.kdo === 'L' || v.kdo === 'P') pust(k.id || 'vlastni', v.kdo, v.hodne);
    else pust({ nikdo: dobre ? 'nikdoSpatne' : 'nikdoDobre', oba: dobre ? 'obaDobre' : k.id ? 'obaSpatne' : 'odpoved' }[v.kdo] || 'odpoved', 'L');
  }
  /** Verdikt: bublina vítěze se rozletí a pak se v ní objeví proč. */
  function rozhodni(k) {
    plan = rozloz(k); hra.id = ''; obsad(k); ovladani(k);
    posun();
    clearTimeout(k.t);
    k.t = setTimeout(() => { if (tady() === k && !boj) texty(true); }, k.videny ? 50 : 230);
    if (!k.videny) { k.videny = true; lampa.v += (plan.f > 0.5 ? 1 : -1) * 0.22; if (plan.vitez) { const D = lide[NAPOVEDA[plan.vitez]]; D.uskok = performance.now() + 420; D.ef.py.v = -10; } vyhra?.(k); }
  }

  /** Co se dá zmáčknout: dokud otázka čeká, drží tlačítko obě bubliny od sebe. */
  function ovladani(k) {
    const i = kroky.indexOf(k); const dalsi = kroky[i + 1]; const ceka = k.typ === 'otazka' && !k.v && !boj; const pise = k.typ === 'vlastni' && !k.v && !boj && !k.bezi;
    tl.rozsud.hidden = !ceka; $('dotaz').hidden = !pise;
    tl.poslat.hidden = !((jeOtazka(k) && k.v && !boj && k.v.kdo !== 'nejde') || (k.typ === 'soucet')); tl.poslat.textContent = 'Poslat dál';
    tl.vlastni.hidden = !ceka;
    tl.dal.hidden = Boolean(boj && jeOtazka(k)) || (!dalsi && jeOtazka(k)) || k.typ === 'soucet';
    tl.dal.textContent = k.typ === 'cisla' ? (i + 1 < nA ? `Dál: k${dalsi.otazka.slice(1)}` : 'Dál: kde přesně to vázne') : ceka ? 'Přeskočit' : dalsi?.typ === 'soucet' ? 'Jak to vychází' : 'Další otázka';
    const uvod = k.chyba || (k.bezi ? 'Hledám v\u00a0chatu důkazy.' : jeOtazka(k) && i === nA && !k.v && !boj ? 'Teď se ptáš ty. Ťukni a\u00a0padne verdikt.' : '');
    lead.textContent = uvod; lead.hidden = !uvod;
    box.dataset.krok = pise ? 'pise' : ceka ? 'ceka' : '';
  }

  /** Zastávka i: 0 = úvodní věta, 1… = počty a otázky. */
  function zastav(i) {
    if (i === ted) return;
    ted = i; boj = null;
    texty(false);
    const k = tady();
    otazka(k.typ === 'vlastni' && !k.otazka ? 'Na co se chceš zeptat?' : k.otazka, true); // mění se, když je zrovna průhledná
    if (k.bezi) { zapas({ k, konec: 0 }); ovladani(k); zmer(); plan = { f: 0.5, g: mezera, kde: [] }; return; } // AI na ní ještě pracuje
    ovladani(k);
    zmer(); // otázka má jeden nebo dva řádky, bubliny začínají hned pod ní
    lampa.c = (i % 2 ? 1 : -1) * 0.016;
    if (i === 0 || (jeOtazka(k) && !k.v) || k.typ === 'soucet' || k.videny || (k.typ === 'cisla' && i === 1)) { if (k.typ === 'cisla') k.videny = true; plan = rozloz(k); hra.id = ''; obsad(k); texty(true); return; }
    plan = { f: 0.5, g: mezera, kde: [] };
    zapas({ k, konec: performance.now() + (k.v ? 500 : 900) });
  }

  /** Kam bubliny patří při téhle poloze scrollu. */
  function posun(hned = false) {
    if (rezim !== 'duel' || !kroky.length) return;
    const y = Math.max(0, -$('zapas').getBoundingClientRect().top); const yS = U + nA * krok;
    if (kroky[nA]) yB = kroky[nA].el.getBoundingClientRect().top + y;
    // počty, pak list s rozborem, který scénu celou přikryje, a za ním otázky
    const p = y < U ? y / U : y <= yS || nA === kroky.length ? Math.min(nA, 1 + (y - U) / krok) : nA + 1 + Math.max(0, (y - yB) / krok);
    const zakryto = y >= yS && (nA === kroky.length || y < yB - H * 0.98); if (zakryto === videt) { videt = !zakryto; if (videt && bezi) sc.tik(bezi); }
    const i = mez(Math.round(p), 0, kroky.length);
    zastav(i);
    const od = p > kroky.length ? 0 : Math.abs(p - i);
    const m = i === 0 || p < 1 ? 0 : hladce(0.05, 0.45, od);
    const jasne = 1 - hladce(0.04, 0.28, od);
    daleko = m;
    $('uvod').style.opacity = String(1 - hladce(0.22, 0.6, p));
    const vid = i ? String(jasne) : '0';
    head.style.opacity = vid; lead.style.opacity = vid; $('spodek').style.opacity = vid; $('dotaz').style.opacity = vid; otv.jas = i ? jasne : 0;
    box.classList.toggle('jede', od > 0.12 || !i);
    for (const x of Object.values(lide)) x.el.style.setProperty('--jas', i > 1 || p > 1 ? jasne.toFixed(3) : 1);
    if (boj) return;
    const shora = p < 1 ? Math.max(0, spodek - y - A.y) : 0; // u úvodní věty jsou bubliny pod textem a jedou s prstem
    const kde = postav(lerp(plan.f, 0.5, m), lerp(plan.g, mezera, m), { ...A, y: A.y + shora });
    if (plan.shora) kde[plan.vitez].t += plan.shora * (1 - m);
    const klidne = performance.now() < usazeno;
    sc.cil(kde, { dotek: plan.g < 30 && !plan.shora, svisla: siroka, hned: hned || (shora > 0 && !klidne), pruznost: klidne ? [120, 19] : m > 0 ? [260, 26] : [185, 17] });
  }

  /** Změří zastávky po každé změně obsahu nebo okna. */
  function prepocti({ hned = true } = {}) {
    if (rezim !== 'duel' || !kroky.length) return;
    if (!hned) usazeno = performance.now() + 700;
    U = $('uvod').offsetHeight || 1; krok = kroky[0].el.offsetHeight || 1; nA = kroky.filter((k) => k.typ === 'cisla').length;
    if (ted >= 0 && tady()) ovladani(tady());
    zmer();
    const t = $('vzorec').hidden ? $('veta') : $('vzorec');
    spodek = t.offsetTop + t.offsetHeight + (siroka ? 48 : 30);
    if (ted >= 0 && !boj && tady()) { plan = rozloz(tady()); texty(true); }
    posun(hned);
  }

  const cti = (k) => { // pro čtečky obrazovky je odpověď u zastávky jako obyčejný text
    const kdo = { P: 'Ty.', L: `${jmeno}.`, oba: 'Oba.', nikdo: 'Nikdo.', odpoved: `${k.v?.slovo}.` };
    const seznam = (s) => tituly(s).join(', ') || 'zatím nic';
    k.nadpis.textContent = k.otazka || 'Vlastní otázka';
    k.sr.textContent = k.typ === 'cisla' ? `${jmeno} ${k.L}, ty ${k.P}.` : k.typ === 'soucet' ? `${jmeno}: ${seznam('L')}. Ty: ${seznam('P')}.` : k.v ? `${kdo[k.v.kdo] || ''} ${k.v.proc}` : '';
  };
  function vyrob(k, kam) {
    k.el = el('section', 'krok'); k.nadpis = el('h2', 'sr-only'); k.sr = el('p', 'sr-only'); k.sr.setAttribute('role', 'status');
    k.el.append(k.nadpis, k.sr); cti(k); kam.append(k.el); return k;
  }
  const naKrok = (k) => k?.el.scrollIntoView({ behavior: 'smooth', block: 'start' });

  /** Součet se ukáže, až je co sčítat. Po každé vlastní otázce přibude místo na další. */
  function dopln() {
    const kam = $('otazky'); const padlo = kroky.filter((k) => k.typ === 'otazka' && ['L', 'P', 'oba'].includes(k.v?.kdo)).length;
    if (!kroky.some((k) => k.typ === 'vlastni' && !k.v && !k.bezi)) { const i = kroky.findLastIndex((k) => jeOtazka(k)); const k = vyrob({ typ: 'vlastni', otazka: '' }, kam); kroky.splice(i + 1, 0, k); kroky[i].el.after(k.el); }
    const s = kroky.find((k) => k.typ === 'soucet');
    if (padlo >= 2 && !s) kroky.push(vyrob({ typ: 'soucet', otazka: '' }, kam));
    const x = s || kroky.find((k) => k.typ === 'soucet'); if (x) { x.otazka = kroky.some((k) => k.typ === 'otazka' && !k.v) ? 'Zatím to vychází takhle' : 'Když se to sečte'; cti(x); }
  }
  function zeptej(k) { // tlačítko povolí a bubliny do sebe vletí
    k.bezi = true; k.chyba = '';
    zapas({ k, konec: performance.now() + 2100 });
    ovladani(k); otazka(k.otazka, true); zmer();
    opri(0.5, { pruznost: [240, 13] }); sc.strc((Math.random() < 0.5 ? 1 : -1) * (siroka ? A.w : A.h) * 1.1);
    ptej?.(k);
  }

  // ---------- ovládání ----------
  const rozsud = () => { const k = tady(); if (rezim === 'duel' && ted > 0 && k?.typ === 'otazka' && !k.v && !k.bezi) zeptej(k); };
  tl.rozsud.addEventListener('click', rozsud);
  for (const [co, nad, dole] of [['pointerenter', true, false], ['pointerleave', false, false], ['pointerdown', true, true], ['pointerup', true, false], ['pointercancel', false, false]]) tl.rozsud.addEventListener(co, (e) => { otv.nad = nad && e.pointerType === 'mouse'; otv.dole = dole; });
  box.addEventListener('click', (e) => { if (!e.target.closest('button, a, label, input, form')) rozsud(); }); // ťuknout jde i do bublin
  tl.dal.addEventListener('click', () => { const i = Math.max(1, ted); if (i === nA) $('vysledek').scrollIntoView({ behavior: 'smooth', block: 'start' }); else naKrok(kroky[ted ? i : 0]); });
  tl.vlastni.addEventListener('click', () => naKrok(kroky.find((k) => k.typ === 'vlastni' && !k.v)));
  tl.poslat.addEventListener('click', () => { const k = tady(); posli?.(k, tl.poslat); });
  $('dotaz').addEventListener('submit', (e) => {
    e.preventDefault();
    const k = tady(); const pole = $('dotaz-text'); const t = pole.value.replace(/\s+/g, ' ').trim();
    if (k?.typ !== 'vlastni' || k.v || k.bezi || !/\p{L}{2}/u.test(t)) { pole.focus(); return; }
    pole.blur(); pole.value = ''; k.otazka = t[0].toUpperCase() + t.slice(1); cti(k); zeptej(k);
  });
  const vsimni = (e, ms) => { const r = box.getBoundingClientRect(); prst.x = e.clientX - r.left; prst.y = e.clientY - r.top; prst.do = performance.now() + ms; };
  box.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !(rezim === 'duel' && hra.V && !boj && plan.vitez)) vsimni(e, 900); });
  box.addEventListener('pointerdown', (e) => { // kdo do bubliny ťukne, toho si všimne
    vsimni(e, 1300);
    const x = [BILA, CERNA].find((b) => b.q && prst.x > b.q.l && prst.x < b.q.r && prst.y > b.q.t && prst.y < b.q.b);
    if (x && !e.target.closest('button, a, label, input')) { x.uskok = performance.now() + 520; x.ef.py.v = -8; x.tv.mrkni(); sc.prekresli(); }
  });
  $('dotaz-text').addEventListener('input', () => { const r = box.getBoundingClientRect(); const p = $('dotaz-text').getBoundingClientRect(); prst.x = p.left - r.left + Math.min(p.width - 20, 24 + $('dotaz-text').value.length * 8.6); prst.y = p.top - r.top + p.height / 2; prst.do = performance.now() + 1600; });

  // ---------- okno, scroll, viditelnost ----------
  new IntersectionObserver(([e]) => { videt = e.isIntersecting; if (videt && bezi) sc.tik(bezi); }).observe(box);
  let bylo = [innerWidth, innerHeight];
  addEventListener('resize', () => {
    if (innerWidth === bylo[0] && (innerHeight === bylo[1] || document.activeElement === $('dotaz-text'))) return; // klávesnice není nové okno
    bylo = [innerWidth, innerHeight];
    if (tma) konecTmy();
    if (rezim === 'duel') { prepocti(); return; }
    zmer();
    if (rezim === 'cte') pocty({ hned: true }); else if (rezim && rezim !== 'ticho') opri(podil, { hned: true });
  });
  addEventListener('scroll', () => posun(), { passive: true });

  const prepni = (r, potme = false) => {
    if (!potme && html.classList.contains('potme')) konecTmy();
    rezim = r; box.dataset.rezim = r; box.dataset.krok = ''; boj = null; daleko = 0; plan = { f: 0.5, g: mezera, kde: [] }; hra = { co: '', id: '', od: 0, V: BILA, D: CERNA, j: [] };
    skok(); cancelAnimationFrame(pocitadlo); pocitadlo = 0; box.classList.remove('jede');
    head.style.opacity = ''; lead.style.opacity = ''; $('spodek').style.opacity = ''; head.classList.remove('pryc', 'delsi', 'dlouha'); clearTimeout(otazkaT);
    for (const b of Object.values(tl)) b.hidden = true; $('dotaz').hidden = true;
    for (const x of Object.values(lide)) { x.co.replaceChildren(); x.el.classList.remove('je', 'duch'); x.jeDuch = false; x.el.style.removeProperty('--jas'); }
  };

  return {
    /** První otevření: tma, dva páry očí, světlo a hádka. Podruhé už rovnou hádka. */
    otevri() {
      if (!html.classList.contains('potme') || performance.now() > 3000) { this.hadka(); return; } // na pomalé síti se stránka mezitím rozsvítila sama
      prepni('hadka', true); zmer(); napis('L', 'ty'); napis('P', 'ne, ty'); BILA.jm.style.opacity = '0'; CERNA.jm.style.opacity = '0';
      for (const x of [BILA, CERNA]) x.tv.zavri(true, true);
      const x = A.x + A.w / 2; const y = A.y + A.h / 2;
      tma = { od: 0, x, y, r: Math.hypot(Math.max(x, W - x), Math.max(y, H - y)) + 110 }; X.N = [x, y, 0, 0];
      kolo = { n: 0, od: 0, faze: -1, otazky: true }; rezim = 'potme'; box.dataset.rezim = 'potme';
      sc.cil(postav(0.5), { hned: true, dotek: true, svisla: siroka }); tikej(tik);
    },
    /** Hádka na úvodu. Bez otázek (u chyb) jen stojí a svalují to na sebe. */
    hadka({ otazky = true, slova = ['ty', 'ne, ty'] } = {}) {
      const poprve = !rezim;
      prepni('hadka'); zmer(); napis('L', slova[0]); napis('P', slova[1]);
      if (poprve) sc.cil(postav(0.5), { hned: true, svisla: siroka });
      kolo = { n: 0, od: 0, faze: -1, otazky };
      opri(0.5, { pruznost: [170, 15] }); tikej(tik);
    },
    /** Dvě jména z exportu: na sebe se ťukne (tlačítka jsou v #kdo přesně nad bublinami). */
    kdo(a, b) {
      prepni('kdo'); zmer(); napis('L', a); napis('P', b); kdoNa = ''; tikej(() => videt); opri(0.5);
      [...$('kdo').children].forEach((t, i) => { const s = i ? 'P' : 'L'; t.onpointerenter = () => { kdoNa = s; }; t.onpointerleave = () => { kdoNa = ''; }; t.onfocus = () => { kdoNa = s; }; });
    },
    cte(jm = '') {
      prepni('cte'); n = { L: 0, P: 0 }; vidno = { L: 0, P: 0 };
      napis('L', '0'); napis('P', '0');
      BILA.co.append(el('p', 'cizi', jm || 'Protějšek')); CERNA.co.append(el('p', 'cizi', 'Ty'));
      zmer(); for (const x of [BILA, CERNA]) { x.co.style.left = `${K * 0.75}px`; x.co.style.top = `${K * 0.6}px`; x.co.style.width = 'max-content'; x.el.classList.add('je'); }
      tikej(() => videt); pocty();
    },
    pocty(oni, ja, jm) {
      if (rezim !== 'cte') return;
      if (oni + ja - n.L - n.P > 12) lekly = performance.now() + 380;
      n = { L: oni, P: ja };
      if (jm) BILA.co.firstChild.textContent = jm;
      pocty(); if (!pocitadlo) pocitej();
    },
    mysli(jm) { prepni('mysli'); jmeno = jm; zmer(); napis('L', jm); napis('P', 'Ty'); zapas({}); },
    /** Postaví zastávky s počty. Text úvodu už musí být na stránce. */
    vysledek({ jm, cisla }) {
      prepni('duel'); jmeno = jm; ted = -1; smiSe = false; $('pocty').replaceChildren(); $('otazky').replaceChildren();
      kroky = cisla.map((c) => vyrob({ typ: 'cisla', ...c }, $('pocty')));
      napis('L', jm); napis('P', 'Ty');
      tikej(tik); prepocti({ hned: false });
    },
    /** Rozbor je celý: za ním teď čekají otázky. padlo = [{ id nebo otazka, v }], co už zaznělo dřív v tomhle okně. */
    otazky(padlo = []) {
      if (smiSe || rezim !== 'duel') return;
      smiSe = true; const kam = $('otazky');
      for (const o of OTAZKY) { const v = padlo.find((x) => x.id === o.id)?.v; kroky.push(vyrob({ typ: 'otazka', id: o.id, otazka: o.text, titul: o.titul, v, videny: Boolean(v) }, kam)); }
      for (const x of padlo.filter((y) => !y.id)) kroky.push(vyrob({ typ: 'vlastni', otazka: x.otazka, v: x.v, videny: true }, kam));
      dopln(); prepocti();
    },
    verdikt(k, v) { k.v = v; k.bezi = false; k.chyba = ''; cti(k); dopln(); prepocti({ hned: true }); if (boj && boj.k === k) boj.konec = Math.max(boj.konec, performance.now() + 200); },
    /** Otázka se nepovedla: bubliny se zase rozestoupí a pod otázkou je proč. */
    nejde(k, proc) { k.bezi = false; k.chyba = proc; if (tady() !== k) return; boj = null; if (k.typ === 'vlastni') { $('dotaz-text').value = k.otazka; k.otazka = ''; } ted = -1; posun(); },
    /** Co už padlo, pro další otázky a pro uložení v tomhle okně. */
    get padlo() { return kroky.filter((k) => jeOtazka(k) && k.v).map((k) => ({ id: k.id, otazka: k.otazka, v: k.v })); },
    ticho() { prepni('ticho'); kroky = []; $('pocty').replaceChildren(); $('otazky').replaceChildren(); tikej(null); zmer(); sc.cil({ L: { l: 0, t: 0, r: 0, b: 0 }, P: { l: 0, t: 0, r: 0, b: 0 } }, { hned: true }); $('uvod').style.opacity = ''; },
    prepocti,
    /** Pro obrázek: zapíše oči bubliny s tak, jak se zrovna tváří, jen na jiné místo a nikdy uprostřed mrknutí. */
    oci(s, x, y, hh, E, F, G, i) { lide[s].tv.oci(x, y, hh, E, F, G, i, true); },
    get jmena() { return [jmeno, 'Ty']; },
    tituly,
    get ladeni() { return { rezim, ted, podil, kroky, plan, A, U, krok, nA, yB, spodek, siroka, K, boj: Boolean(boj), hra: hra.co, videt, hrany: sc.hrany, lide }; },
  };
}
