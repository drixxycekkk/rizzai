// Verdikt jako obrázek do storky nebo do zprávy. Kreslí ho telefon sám: stejná scéna jako na stránce, jen na plátno 1080 × 1920, a texty přes ni.
// Nikam se neposílá, dokud ho nepošle člověk.
import { scena } from './rozbor-scena.js';

const W = 402; const H = 715; const Q = 1080 / W; const K = 24; const KRAJ = 10;
const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const mez = (x, a, b) => Math.min(b, Math.max(a, x));

let platno = null; let sc = null; let X = null; // jedno plátno pro všechny obrázky

const pismo = (g, vaha, px, prostrk = -0.02) => { g.font = `${vaha} ${px}px ${FONT}`; if ('letterSpacing' in g) g.letterSpacing = `${(px * prostrk).toFixed(2)}px`; };

// Nadpisy a jména jsou široké písmo. Safari ho na plátno napsat neumí, do obrázku SVG ano, takže se měří na stránce a kreslí se přes SVG.
let metr = null;
const siroke = { // tváří se jako plátno, aby zalamování fungovalo stejně pro obě písma
  px: 100,
  measureText(t) {
    if (!metr) { metr = document.createElement('span'); metr.className = 'metr'; metr.setAttribute('aria-hidden', 'true'); document.body.append(metr); }
    metr.style.fontSize = `${this.px}px`; metr.textContent = t; return { width: metr.getBoundingClientRect().width };
  },
};
const sirka = (t, px) => { siroke.px = px; return siroke.measureText(t).width; };
const cisty = (t) => String(t).replace(/[&<>"']/g, (z) => `&#${z.codePointAt(0)};`);
async function nakresliSiroke(g, texty) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 ${1080 / Q} ${1920 / Q}"><g font-family="${cisty(FONT)}" font-weight="800" font-stretch="expanded">${texty.map((t) => `<text x="${t.x.toFixed(2)}" y="${t.y.toFixed(2)}" fill="${t.barva}" font-size="${t.px.toFixed(2)}" letter-spacing="${(-0.04 * t.px).toFixed(2)}">${cisty(t.t)}</text>`).join('')}</g></svg>`;
  const im = new Image(); im.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; await im.decode();
  g.drawImage(im, 0, 0, 1080 / Q, 1920 / Q);
}
function radky(g, text, max) {
  const out = [''];
  for (const w of String(text).split(' ')) { const t = out.at(-1) ? `${out.at(-1)} ${w}` : w; if (g.measureText(t).width <= max) out[out.length - 1] = t; else out.push(w); }
  return out;
}
/** Zalomí text tak, aby řádky byly zhruba stejně dlouhé a na konci nezůstalo jedno slovo. */
function vyrovnane(g, text, max) {
  const n = radky(g, text, max).length; let m = max;
  while (m > 60 && radky(g, text, m - 8).length === n) m -= 8;
  return radky(g, text, m);
}

/** otazka = nadpis, v = verdikt (u součtu chybí), jmena = [druhá strana, „Ty“], tituly(kdo) = co kdo vyhrál, oci() zapíše oči tak, jak se zrovna tváří. */
export async function obrazek({ otazka, id, v, jmena, tituly, oci, logo }) {
  if (!sc) {
    platno = document.createElement('canvas');
    X = { E: new Float32Array(16), F: new Float32Array(16), G: new Float32Array(16), V: [0, 0, 1, 1], T: new Float32Array(16), J: new Float32Array(20), N: [0, 0, 0, 1], B: [0, 0, 0, 0], lampa: 0, tuk: 0, dech: [0, 0], cas: 1.3 };
    sc = scena(platno, () => X); sc.rohy.velky = 46; sc.rohy.maly = 13; sc.velikost(W, H, Q);
  }
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
  const g = c.getContext('2d'); g.scale(Q, Q); g.textBaseline = 'alphabetic';
  const jm = { L: jmena[0], P: jmena[1] };

  // otázka: co nejvíc velká, nejvýš na tři řádky
  let px = 44; let nadpis;
  do { px -= 2; siroke.px = px; nadpis = vyrovnane(siroke, otazka, W - 40); } while (px > 22 && (nadpis.length > (px > 34 ? 2 : 3) || nadpis.some((r) => sirka(r, px) > W - 40)));
  const velke = nadpis.map((t, i) => ({ t, px, x: 20, y: 54 + px * 0.78 + i * px, barva: '#0B0C0E' }));
  const top = 54 + nadpis.length * px + 22; const A = { l: KRAJ, r: W - KRAJ, t: top, b: H - 70 }; const vys = A.b - A.t;

  // co je napsané v bublině: jméno, proč a zprávy
  const blok = (kdo, jmeno, max, strop, proc, dukaz = [], seznam = null) => {
    const jpx = Math.min(strop, (max / sirka(jmeno, 100)) * 100); const pata = /[gjpqyý,]/.test(jmeno) ? 1.02 : 0.86;
    const casti = [{ typ: 'jmeno', t: jmeno, px: jpx, h: jpx * pata + 6 }];
    if (proc) { pismo(g, 600, 20.5); casti.push({ typ: 'proc', r: radky(g, proc, max), px: 20.5, lh: 25.5 }); casti.at(-1).h = casti.at(-1).r.length * 25.5; }
    if (seznam) { const p = seznam.length > 6 ? 17 : 20; casti.push({ typ: 'proc', r: seznam, px: p, lh: p * 1.24, h: seznam.length * p * 1.24 }); }
    dukaz.forEach((q, i) => {
      pismo(g, 500, 17, -0.01); const r = radky(g, q.t, max * 0.9 - 30); const w = Math.max(...r.map((x) => g.measureText(x).width)) + 30;
      casti.push({ typ: 'zprava', k: q.k, r, w, h: r.length * 21.5 + 19, nad: i ? 5 : 14 });
    });
    return { kdo, max, casti, get h() { return casti.reduce((n, x) => n + x.h + (x.nad || 0), 0); } };
  };
  const kresliBlok = (b, x, y, barva) => {
    for (const p of b.casti) {
      y += p.nad || 0; g.fillStyle = barva;
      if (p.typ === 'jmeno') velke.push({ t: p.t, px: p.px, x: x - p.px * 0.03, y: y + p.px * 0.77, barva });
      if (p.typ === 'proc') { pismo(g, 600, p.px); p.r.forEach((r, i) => g.fillText(r, x, y + p.px * 0.95 + i * p.lh)); }
      if (p.typ === 'zprava') {
        const me = p.k === 'P'; const zx = me ? x + b.max - p.w : x;
        g.fillStyle = me ? (b.kdo === 'P' ? '#2C2F35' : '#0B0C0E') : b.kdo === 'L' ? '#E4EBF0' : '#fff';
        g.beginPath(); g.roundRect(zx, y, p.w, p.h, me ? [20, 20, 6, 20] : [20, 20, 20, 6]); g.fill();
        pismo(g, 500, 17, -0.01); g.fillStyle = me ? '#fff' : '#000'; p.r.forEach((r, i) => g.fillText(r, zx + 15, y + 26 + i * 21.5));
      }
      y += p.h;
    }
  };

  X.E.fill(0); X.T.fill(0); X.J.fill(0); X.V = [0, 0, 1, 1];
  const tvar = (s, x, y, hh) => oci(s, x, y, hh, X.E, X.F, X.G, s === 'L' ? 0 : 2);
  const max = W - 2 * KRAJ - 2 * K; const texty = []; let L; let P;
  const deleni = (y, mezera = 8) => { L = { l: A.l, r: A.r, t: A.t, b: y - mezera / 2 }; P = { l: A.l, r: A.r, t: y + mezera / 2, b: A.b }; };
  const maly = (s, q) => { // ten, kdo prohrál: jméno a tvář vedle sebe
    const h = q.b - q.t; const b = blok(s, jm[s], max * 0.6, Math.min(40, h * 0.5)); const j = b.casti[0].px; const hh = mez(h * 0.21, 9, 24);
    texty.push([b, A.l + K, (q.t + q.b) / 2 - j * 0.46, s === 'L' ? '#000' : '#fff']); tvar(s, A.r - K - 1.86 * hh, (q.t + q.b) / 2, hh);
  };

  if (!v) { // součet
    const b = { L: blok('L', jm.L, max * 0.62, 54, '', [], tituly('L').length ? tituly('L') : ['zatím nic']), P: blok('P', jm.P, max * 0.62, 54, '', [], tituly('P').length ? tituly('P') : ['zatím nic']) };
    const volno = Math.max(0, vys - 8 - b.L.h - b.P.h); deleni(A.t + b.L.h + volno / 2 + 4);
    for (const [s, q] of [['L', L], ['P', P]]) { const y = (q.t + q.b) / 2 - b[s].h / 2; texty.push([b[s], A.l + K, y, s === 'L' ? '#000' : '#fff']); tvar(s, A.r - K - 40, y + b[s].casti[0].px * 0.46, 21); }
  } else if (v.kdo === 'L' || v.kdo === 'P') {
    const s = v.kdo; const j = s === 'L' ? 'P' : 'L'; const vlajky = id === 'redflagy' ? 46 : 0; const dukaz = [...(v.dukaz || [])]; let b;
    const strop = vys - 8 - 84 - vlajky; // na toho druhého zbude aspoň 84 bodů
    do { b = blok(s, jm[s], max, 84, v.proc, dukaz); } while (b.h + 2 * K + 96 > strop && dukaz.pop());
    const h = mez(Math.max(b.h + K * 1.6 + 128, vys * (v.hodne ? 0.8 : 0.68)), 0, strop); const misto = h - b.h - K;
    if (s === 'L') { deleni(A.t + vlajky + h + 4); L.t += vlajky; } else { deleni(A.b - h - vlajky - 4); P.t += vlajky; }
    const q = s === 'L' ? L : P;
    tvar(s, W / 2, q.t + misto * 0.53, mez(misto * 0.27, 12, 60)); texty.push([b, A.l + K, q.t + misto, id === 'ghosting' || s === 'L' ? '#000' : '#fff']); maly(j, s === 'L' ? P : L);
    if (id === 'toxic') X.V[s === 'L' ? 0 : 1] = v.hodne ? 1 : 0.6;
    if (id === 'ghosting') X.V[s === 'L' ? 2 : 3] = 0.34;
    if (vlajky) for (let i = 0; i < (v.hodne ? 5 : 3); i += 1) X.J.set([q.l + (q.r - q.l) * (0.12 + (0.76 * [2, 0, 4, 1, 3][i] + 0.2) / 5) - (v.hodne ? 4 : 0), q.t + 3, 44 * [1, 0.82, 1.06, 0.88, 0.96][i], i * 1.9], i * 4);
    if (id === 'drama') [0.16, 0.3, 0.46, 0.62].forEach((t, i) => { const o = (s === 'L' ? 0 : 8) + (i % 2 ? 4 : 0); const hh = X.E[o + 3] || 30; X.T.set([X.E[o] + (i % 2 ? 1 : -1) * hh * (0.5 + 2.5 * t), X.E[o + 1] + hh * (0.1 - 1.9 * t + 5.4 * t * t), hh * 0.2, 1], i * 4); });
  } else { // odpověď stojí mezi nimi na modré
    const dukaz = [...(v.dukaz || [])]; let b;
    do { b = blok('S', v.slovo || { nikdo: 'Nikdo', oba: 'Oba' }[v.kdo] || 'To nevím', max, 104, v.proc, dukaz); } while (b.h + 48 > vys - 2 * 84 && dukaz.pop());
    const m = mez(b.h + 52, vys * 0.46, vys - 2 * 84); deleni(A.t + vys / 2, m); texty.push([b, A.l + K, A.t + vys / 2 - b.h / 2, '#000']); maly('L', L); maly('P', P);
  }

  sc.cil({ L, P }, { hned: true });
  sc.nakresli(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(platno, 0, 0, 1080, 1920); g.setTransform(Q, 0, 0, Q, 0, 0); // plátno se musí přečíst hned, jak se nakreslí
  for (const t of texty) kresliBlok(...t);
  await nakresliSiroke(g, velke);
  g.fillStyle = '#0B0C0E'; pismo(g, 600, 25, -0.035); if (logo) g.drawImage(logo, 18, H - 56, 38, 38); g.fillText('blynkr', 65, H - 29);
  return new Promise((ok, no) => { c.toBlob((x) => (x ? ok(x) : no(new Error('obrázek'))), 'image/jpeg', 0.92); });
}
