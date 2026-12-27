// Jména: dvě obří živé bubliny. Bílá je ten, kdo se ptá, černá jsi ty. Každý se do tvého dne tlačí jinak a odpověď ho vrátí, kam patří. Ex stačí „Ne.“
// Bubliny kreslí tech6-scena.js, výrazy dělá rozbor-oci.js a texty jsou obyčejné HTML nad plátnem. Kdo je na řadě a jak daleko je to k dalšímu, říká scroll:
// na půl cesty je bílá zmáčknutá na minimum, tam se člověk vymění, a prst tak vlastně pumpuje jednoho za druhým.
import { scena } from './tech6-scena.js';
import { tvar, pruzina, hyb } from './rozbor-oci.js';

const mez = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const hladce = (a, b, x) => { const t = mez((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Jak se kdo tlačí: kolik místa zabere, než odepíšeš, a kolik mu zbyde potom; jak se tváří on a jak tvoje bublina, dokud přemýšlí a když je odepsáno; jak pruží. */
const POVAHY = [
  { pred: 0.62, po: 0.52, on: 'strach', rad: 'radost', ja: 'nuda', jaPo: 'radost', ceka: 460, pruh: [170, 17] },
  { pred: 0.58, po: 0.48, on: 'zlost', rad: 'klid', ja: 'strach', jaPo: 'klid', ceka: 560, pruh: [130, 21] },
  { pred: 0.56, po: 0.47, on: 'nuda', rad: 'laska', ja: 'sok', jaPo: 'lest', ceka: 520, pruh: [150, 15] },
  { pred: 0.6, po: 0.46, on: 'radost', rad: 'radost', ja: 'klid', jaPo: 'radost', ceka: 340, pruh: [250, 14] },
  { pred: 0.5, po: 0.2, on: 'psi', rad: 'tlak', ja: 'nuda', jaPo: 'nuda', ceka: 640, pruh: [190, 18] },
];
const MIN = 0.17;        // tolik bílé zbyde na půl cesty mezi dvěma lidmi
const PAD = 240;         // za jak dlouho „Ne.“ dopadne
const OD = 9, KROK = 0.4; // kde na scrollu scéna začíná a po kolika jdou lidé

export function dvojice({ platno, jmeno, zprava, odpoved, scena: box, lide, zvuk = () => {} }) {
  const X = { E: new Float32Array(16), F: new Float32Array(16), G: new Float32Array(16), V: [0, 0, 1, 1], T: new Float32Array(16), J: new Float32Array(20), N: [0, 0, 0, 1], B: [0, 0, 0, 0], lampa: 0, tuk: 0, dech: [0, 0], cas: 0 };
  const strana = (s) => ({ s, tv: tvar(), fx: pruzina(), fy: pruzina(), fh: pruzina(), skok: pruzina(1), prvne: true, x: 0, y: 0 });
  const bila = strana('L'), cerna = strana('P');
  let sc = null, W = 0, H = 0, A = { x: 0, y: 0, w: 1, h: 1 }, siroka = false, tablet = false, mezera = 8, K = 22;
  let fn = 60, fz = 20, jmW = lide.map(() => 1), zpW = 1, R = lide.map(() => ({ fs: 20, w: 1, h: 1 }));
  let n = 0, hotovo = false, e = 0, d = 0, zije = false, tok = 0, spi = true;
  const o = pruzina(0), misto = pruzina(0), velke = pruzina(1), jmS = pruzina(1), otres = pruzina(0); // odpověď: jestli je vidět, jestli na ni tvář udělala místo a jak je velká; jméno při výměně; náraz
  let pad = 0, text = 0, mys = 0, mx = 0, my = 0;

  // ---------- rozměry ----------
  function zmer({ vw, vh, sh, edge, top }) {
    W = vw; H = vh; siroka = vw > sh * 1.15; tablet = !siroka && vw >= 600;
    const bok = siroka ? edge : tablet ? 24 : 10, dole = siroka ? mez(sh * 0.06, 16, 70) : tablet ? 28 : 14;
    A = { x: bok, y: top, w: vw - 2 * bok, h: Math.max(160, sh - top - dole) };
    mezera = siroka ? 12 : 8; K = siroka ? mez(A.w * 0.028, 20, 54) : tablet ? 40 : 22;
    // jména: všechna stejně velká, nejdelší se vejde
    jmeno.style.fontSize = '100px';
    const ted = jmeno.textContent, em = lide.map((x) => { jmeno.textContent = x.jmeno; return jmeno.offsetWidth / 100; }); jmeno.textContent = ted;
    fn = siroka ? Math.min((A.w * 0.5 - 2 * K) / Math.max(...em), A.h * 0.25) : Math.min((A.w - 2 * K) / Math.max(...em), A.h * 0.17);
    jmeno.style.fontSize = `${fn.toFixed(2)}px`; jmW = em.map((x) => x * fn);
    fz = siroka ? mez(A.h * 0.06, 16, 46) : tablet ? 34 : mez(A.w * 0.061, 17, 27);
    zprava.style.fontSize = `${fz.toFixed(2)}px`; zpW = zprava.offsetWidth;
    // odpovědi: každá tak velká, jak se do své bubliny vejde
    const bylo = odpoved.textContent;
    R = lide.map((x, i) => {
      const { po } = POVAHY[i], ex = i === lide.length - 1;
      const w = (siroka ? A.w * (1 - po) - mezera / 2 : A.w) - 2 * K, bh = siroka ? A.h : A.h * (1 - po) - mezera / 2;
      const strop = ex ? 900 : siroka ? A.h * 0.15 : tablet ? 90 : A.h * 0.112, vys = bh * (ex ? (siroka ? 0.66 : 0.5) : siroka ? 0.56 : 0.55);
      odpoved.textContent = x.odpoved; odpoved.style.width = `${Math.floor(w)}px`;
      let a = 12, b = strop;
      for (let k = 0; k < 9; k += 1) { const f = (a + b) / 2; odpoved.style.fontSize = `${f}px`; if (odpoved.scrollWidth <= w + 1 && odpoved.offsetHeight <= vys) a = f; else b = f; }
      a = Math.floor(a * 20 - 1) / 20; odpoved.style.fontSize = `${a}px`; // o chlup míň, ať zaokrouhlení nepřelije slovo na další řádek
      const r = document.createRange(); r.selectNodeContents(odpoved);
      return { fs: a, w: Math.floor(w), h: odpoved.offsetHeight, sirka: r.getBoundingClientRect().width };
    });
    odpoved.textContent = bylo; pis();
    if (sc) { sc.rohy.velky = siroka ? mez(A.h * 0.115, 30, 74) : tablet ? 60 : 44; sc.rohy.maly = siroka ? 18 : 12; sc.rohy.mezera = mezera; if (!spi) sc.velikost(W, H, Math.min(devicePixelRatio || 1, W < 600 ? 3 : 2)); zamir(true); }
  }
  const pis = () => { odpoved.style.fontSize = `${R[n].fs.toFixed(2)}px`; odpoved.style.width = `${R[n].w}px`; };

  // ---------- kam se mají bubliny dostat ----------
  function zamir(hned = false) {
    if (!sc) return;
    const p = POVAHY[n], f = lerp(hotovo ? p.po : p.pred, MIN, hladce(0, 0.5, d)), k = { l: A.x, t: A.y, r: A.x + A.w, b: A.y + A.h };
    const s = siroka ? A.x + A.w * f : A.y + A.h * f, L = siroka ? { ...k, r: s - mezera / 2 } : { ...k, b: s - mezera / 2 }, P = siroka ? { ...k, l: s + mezera / 2 } : { ...k, t: s + mezera / 2 };
    if (e < 1) { // přijíždějí zvenku proti sobě
      const u = 1 - e;
      if (siroka) { const a = (L.r + 80) * u, b = (W - P.l + 80) * u; L.l -= a; L.r -= a; P.l += b; P.r += b; } else { const a = (L.b + 80) * u, b = (H - P.t + 80) * u; L.t -= a; L.b -= a; P.t += b; P.b += b; }
    }
    sc.cil({ L, P }, { dotek: e > 0.97, svisla: siroka, pruznost: pad ? [420, 24] : p.pruh, hned });
  }

  // ---------- kde má bublina texty a tvář ----------
  function kamL(w, h) {
    if (siroka) {
      const m = Math.min(1, Math.max(0.05, (w - 2 * K) / jmW[n])), mz = Math.min(1, Math.max(0.05, (w - 2 * K) / zpW));
      const zy = h - K * 0.86 - fz * 1.12 * mz, ny = zy - fn * m * 1.06;
      return { nx: K, ny, m, zy, mz, vid: hladce(0.42, 0.7, mz), fx: w / 2, fy: Math.max(K, ny) * 0.53, hh: mez(Math.min(w * 0.14, ny * 0.25), 9, 100) };
    }
    const t = hladce(0.26, 0.4, h / A.h), nahore = K * 0.5 + fn * 0.12, zy = nahore + fn * 1.03, volno = zy + fz * 1.2; // t: 0 = zmáčknutá, 1 = celá; nad jménem je místo na háček
    const hp = mez(h * 0.2, 7, tablet ? 44 : 27), hc = mez((h - volno) * 0.27, 10, tablet ? 100 : 60), mm = Math.min(0.92, (h * 0.66) / fn, (w - 2 * K - hp * 5) / jmW[n]);
    return { nx: K, ny: lerp(h / 2 - fn * mm * 0.52, nahore, t), m: lerp(mm, 1, t), zy, mz: 1, vid: hladce(0.55, 1, t), fx: lerp(w - K - 1.9 * hp, w / 2, t), fy: lerp(h / 2, (volno + h) / 2 - hc * 0.06, t), hh: lerp(hp, hc, t) };
  }
  function kamP(w, h) {
    const r = R[n], ty = h - K * (siroka ? 0.86 : 0.78) - r.h, volno = lerp(h, ty, mez(misto.x));
    if (siroka && n === lide.length - 1) { // vedle „Ne.“ zbývá vpravo místo na pořádnou tvář
      const bok = w - K - r.sirka, t = mez(misto.x) * hladce(0.5, 0.75, w / A.w), hh = lerp(mez(Math.min(w * 0.15, h * 0.2), 8, 104), mez(Math.min(bok * 0.2, h * 0.17), 8, 104), t);
      return { ty, fx: lerp(w / 2, w - bok * 0.52, t), fy: h * lerp(0.5, 0.44, t), hh };
    }
    return { ty, fx: w / 2, fy: volno * (siroka ? 0.53 : 0.52), hh: mez(Math.min(w * 0.15, volno * 0.25), 8, siroka ? 104 : tablet ? 100 : 60) };
  }

  // ---------- každý snímek ----------
  function snimek({ L, P, ohyb, osa }, dt) {
    const now = performance.now(); X.cas = (now / 1000) % 3600;
    const ql = osa ? { ...L, r: L.r + ohyb } : { ...L, b: L.b + ohyb }, qp = osa ? { ...P, l: P.l + ohyb } : { ...P, t: P.t + ohyb };
    if (pad) { // „Ne.“ padá zblízka na bublinu
      const t = (now - pad) / PAD;
      if (t < 1) { velke.x = 1 + 2.8 * (1 - t * t); velke.v = 0; o.x = Math.min(1, t * 5); } else { pad = 0; velke.x = 0.9; velke.v = 2.4; o.x = o.c = 1; naraz(); }
    } else { if (text && now > text) { text = 0; o.c = 1; velke.x = 0.7; velke.v = 3; } hyb(velke, 420, 23, dt); hyb(o, 620, 46, dt); }
    hyb(misto, 420, 36, dt);
    hyb(jmS, 420, 22, dt); hyb(otres, 900, 26, dt);
    for (const x of [bila, cerna]) {
      const q = x === bila ? ql : qp, w = q.r - q.l, h = q.b - q.t, c = x === bila ? kamL(w, h) : kamP(w, h);
      if (x === bila) {
        const m = c.m * jmS.x, videt = w > 30 && h > 24;
        jmeno.style.transform = `translate3d(${(q.l + c.nx).toFixed(2)}px, ${(q.t + c.ny + fn * (c.m - m) * 0.5 + otres.x).toFixed(2)}px, 0) scale(${Math.max(0.001, videt ? m : 0).toFixed(4)})`;
        zprava.style.transform = `translate3d(${(q.l + K).toFixed(2)}px, ${(q.t + c.zy + otres.x).toFixed(2)}px, 0) scale(${c.mz.toFixed(4)})`; zprava.style.opacity = (c.vid * mez(jmS.x * 2 - 1)).toFixed(3);
      } else {
        const r = R[n], s = velke.x * lerp(0.86, 1, mez(o.x));
        odpoved.style.transform = `translate3d(${(q.l + K).toFixed(2)}px, ${(q.b - (qp.b - qp.t) + c.ty + otres.x).toFixed(2)}px, 0) scale(${s.toFixed(4)})`; odpoved.style.opacity = mez(o.x).toFixed(3);
      }
      x.fx.c = c.fx; x.fy.c = c.fy; x.fh.c = c.hh * (x === bila ? 1 - hladce(0.3, 0.5, d) : 1); // na půl cesty se vymění člověk, tak zmizí i jeho oči
      if (x.prvne && w > 20) { x.prvne = false; for (const s of [x.fx, x.fy, x.fh]) { s.x = s.c; s.v = 0; } }
      for (const s of [x.fx, x.fy, x.fh]) hyb(s, 300, 27, dt); hyb(x.skok, 520, 17, dt);
      const hh = w < 24 || h < 20 ? 0 : Math.max(0, x.fh.x * x.skok.x);
      x.tv.krok(dt);
      const [px, py] = x.tv.pohled, sx = Math.min(w / 2, 10 + hh * 2.02), sy = Math.min(h / 2, 8 + hh * 1.08); // ať koukají kamkoliv, z bubliny nevylezou
      x.x = mez(q.l + x.fx.x + px * hh, q.l + sx, q.r - sx) - px * hh; x.y = mez(q.t + x.fy.x + py * hh, q.t + sy, q.b - sy) - py * hh + otres.x;
      x.tv.oci(x.x, x.y, hh, X.E, X.F, X.G, x === bila ? 0 : 2);
    }
    return X;
  }

  // ---------- kdo co hraje ----------
  const na = (x, sila = 0.85) => { const k = x === bila ? 1 : -1; if (siroka) x.tv.kouka(k * sila, 0.1); else x.tv.kouka(0, k * sila); };
  const cekej = (ms) => new Promise((r) => { setTimeout(r, ms); });
  let dalsiPohled = 0;
  /** Oči: na kurzor nebo prst, jinak po sobě a občas po tobě. */
  function tik(now) {
    if (spi) return false;
    if (now - mys < 1600) { for (const x of [bila, cerna]) { const vx = mx - x.x, vy = my - x.y, l = Math.hypot(vx, vy) || 1, k = Math.min(1, l / 90); x.tv.kouka(vx / l * k, vy / l * k); } dalsiPohled = now + 300; } else if (now > dalsiPohled) {
      const r = Math.random(); dalsiPohled = now + 900 + Math.random() * 1700;
      if (r < 0.62) { na(bila); na(cerna); } else if (r < 0.82) { bila.tv.kouka(0, 0); na(cerna); } else { na(bila); cerna.tv.kouka(0, 0); }
    }
    return true;
  }
  function naraz() {
    const p = POVAHY[n];
    zvuk('naraz'); otres.v = 620;
    if (siroka) sc.rana({ L: { r: -2100 }, P: { l: -2100, t: -240, b: 420 } }); else sc.rana({ L: { b: -1500 }, P: { t: -1500, b: 420, l: -220, r: 220 } });
    hotovo = true; bila.tv.nalada(p.rad); bila.skok.v = -6; cerna.tv.nalada(p.jaPo); cerna.tv.mrkni(); zamir();
  }
  async function odepis() {
    const my = ++tok, ok = () => my === tok && zije, p = POVAHY[n];
    if (hotovo) return;
    priprav(); na(bila); dalsiPohled = performance.now() + p.ceka + 500;
    await cekej(p.ceka * 0.45); if (!ok()) return;
    if (siroka) cerna.tv.kouka(0.2, -0.8); else cerna.tv.kouka(0.7, -0.35); // chvilku přemýšlí
    await cekej(p.ceka * 0.55); if (!ok()) return;
    na(cerna); odpoved.textContent = lide[n].odpoved; pis();
    if (n === lide.length - 1) { pad = performance.now(); misto.c = 1; zamir(); sc.prekresli(); return; } // ex to dostane bouchnutím
    hotovo = true; misto.c = 1; text = performance.now() + 90; zvuk('ping'); // tvář nejdřív uhne, pak naskočí text
    cerna.tv.nalada(p.jaPo); cerna.skok.v = 3.4; zamir();
    if (n === 3) { otres.v = 260; cerna.skok.v = 8; }
    await cekej(260); if (!ok()) return;
    bila.tv.nalada(p.rad); bila.skok.v = n === 3 ? 8 : 3;
    if (n === 2) { await cekej(240); if (!ok()) return; cerna.tv.spiklenec(900); await cekej(1900); if (ok()) cerna.tv.nalada('klid'); }
  }
  function vyber(k) {
    if (k === n) return;
    n = k; tok++; hotovo = false; pad = text = 0; o.c = misto.c = 0; o.x = Math.min(o.x, 0.25); o.v = 0; velke.x = velke.c = 1; velke.v = 0;
    jmeno.textContent = lide[k].jmeno; jmS.x = 0.74; jmS.v = 2;
    bila.tv.nalada(POVAHY[k].on); cerna.tv.nalada(POVAHY[k].ja); bila.tv.mrkni();
    zamir(); if (zije) odepis();
  }

  // ---------- zvenku ----------
  function priprav() { // sestavení plátna chvilku trvá, tak se dělá, když se zrovna nic nehýbe
    if (sc) return;
    sc = scena(platno, snimek);
    sc.rohy.velky = siroka ? mez(A.h * 0.115, 30, 74) : tablet ? 60 : 44; sc.rohy.maly = siroka ? 18 : 12; sc.rohy.mezera = mezera;
    bila.tv.nalada(POVAHY[n].on); cerna.tv.nalada(POVAHY[n].ja);
    if (W) zamir(true);
  }
  jmeno.textContent = lide[0].jmeno; odpoved.textContent = lide[0].odpoved;
  const dotyk = (x) => { // ťuknutí do bubliny: lekne se a strčí do té druhé
    if (!sc || e < 1) return;
    const kdo = siroka ? (x.clientX < sc.hrany.L.r + mezera / 2 ? bila : cerna) : (x.clientY < sc.hrany.L.b + mezera / 2 ? bila : cerna), v = (kdo === bila ? 1 : -1) * (siroka ? 1100 : 720);
    if (siroka) sc.rana({ L: { r: v }, P: { l: v } }); else sc.rana({ L: { b: v }, P: { t: v } });
    kdo.skok.v = -7; kdo.tv.mrkni(true); zvuk('tuk');
  };
  return {
    zmer, priprav,
    get jmeno() { return n; },
    /** Čas záběru. Podle něj bubliny přijedou, zmáčknou se a vymění. */
    cas(s) {
      const k = mez((s - OD) / KROK, 0, lide.length - 1), blizko = Math.round(k), byloE = e, byloD = d;
      e = hladce(8.64, 8.98, s); d = Math.abs(k - blizko);
      if (s > OD - 0.3) vyber(blizko);
      if (e < 0.5 && hotovo) { hotovo = false; tok++; text = pad = 0; o.c = o.x = misto.c = misto.x = 0; bila.tv.nalada(POVAHY[n].on); cerna.tv.nalada(POVAHY[n].ja); }
      if (e !== byloE || d !== byloD) zamir();
    },
    /** Scéna stojí na zastávce: odpovídá se. */
    hraj(ano) { zije = ano; if (ano) odepis(); else tok++; },
    /** Mimo obrazovku plátno nic nekreslí a nezabírá paměť. */
    bez(ano) {
      if (spi !== ano) return;
      spi = !ano;
      if (ano) { priprav(); sc.velikost(W, H, Math.min(devicePixelRatio || 1, W < 600 ? 3 : 2)); zamir(true); sc.tik(tik); } else if (sc) { sc.tik(null); sc.velikost(1, 1, 1); }
    },
    kurzor(x, y) { mx = x; my = y; mys = performance.now(); },
    dotyk,
  };
}
