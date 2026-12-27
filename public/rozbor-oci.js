// Oči bublin. Jsou to oči blynkra ze znaku: dvě pilulky, které umí mrknout. Nemají zorničky, takže pohled dělá posun celé dvojice
// a zúžení toho oka, které je na odvrácené straně. Výraz dělají jen víčka a tvar. Všechno jede na pružinách, proto nálady do sebe plynule přejdou.
export const pruzina = (x = 0) => ({ x, v: 0, c: x });
/** Krok pružiny. Dlouhý snímek se rozdělí, ať se tuhá pružina na pomalém telefonu nerozkmitá. */
export const hyb = (s, k, b, dt) => { const n = Math.ceil(dt / 0.009); const h = dt / (n || 1); for (let i = 0; i < n; i += 1) { s.v += (-k * (s.x - s.c) - b * s.v) * h; s.x += s.v * h; } };
const lerp = (a, b, t) => a + (b - a) * t;

/** Víčko shora, jeho sklon (+ zlost, − lítost), víčko zdola, oblouk (+ radost, − klidně zavřené), „> <“, srdce, šířka, výška. */
export const NALADY = {
  klid: [0, 0, 0, 0, 0, 0, 1, 1],
  zlost: [0.2, 0.55, 0, 0, 0, 0, 1.08, 0.96],
  rev: [0.17, 0.78, 0, 0, 0, 0, 1.3, 1.16],
  namaha: [0.3, 0.4, 0.2, 0, 0, 0, 1.12, 0.84],
  tlak: [0, 0, 0, 0, 1, 0, 1, 0.94],
  sok: [0, 0, 0, 0, 0, 0, 1.42, 1.14],
  strach: [0.05, -0.34, 0, 0, 0, 0, 1.12, 1.02],
  radost: [0, 0, 0, 1, 0, 0, 1, 1],
  zavrene: [0, 0, 0, -1, 0, 0, 1, 0.86],
  laska: [0, 0, 0, 0, 0, 1, 1, 0.98],
  nuda: [0.46, 0, 0, 0, 0, 0, 1.06, 0.94],
  lest: [0.4, 0.2, 0.16, 0, 0, 0, 1.12, 1],
  litost: [0.13, -0.5, 0, 0, 0, 0, 1.08, 0.94],
  psi: [0.02, -0.2, 0, 0, 0, 0, 1.46, 1.18],
  pycha: [0.36, -0.12, 0.2, 0, 0, 0, 1.1, 1],
};

/** Jedna tvář. x, y a velikost dostane zvenku, sama řeší jen výraz, pohled a mrkání. */
export function tvar() {
  const n = NALADY.klid.map((x) => pruzina(x));
  const gx = pruzina(); const gy = pruzina(); const wink = pruzina(); const spanek = pruzina();
  let jaka = 'klid'; let mrk = -1; let podruhe = false; let dalsi = 900 + Math.random() * 2200; let winkDo = 0; let cas = 0; let cuk = [0, 0]; let cukDo = 0;
  const V = { x: 0, y: 0 };
  const me = {
    /** Kolik je oko zavřené mrknutím: rychle dolů, pomaleji nahoru. */
    get vicko() { const t = cas - mrk; return mrk < 0 || t > 250 ? 0 : t < 75 ? t / 75 : t < 110 ? 1 : 1 - (t - 110) / 140; },
    get jaka() { return jaka; },
    /** Kam se zrovna kouká, v násobcích velikosti oka: o tolik je dvojice posunutá. */
    get pohled() { return [gx.x, gy.x * 0.62]; },
    nalada(jmeno) { if (jmeno === jaka) return; jaka = jmeno; NALADY[jmeno].forEach((x, i) => { n[i].c = x; }); },
    /** Směr pohledu, obojí −1 až 1. Větší změnu oči často spojí s mrknutím, jako u lidí. */
    kouka(x, y) { if (Math.hypot(x - V.x, y - V.y) > 0.9 && Math.random() < 0.4) me.mrkni(); V.x = x; V.y = y; },
    mrkni(dvakrat = false) { if (cas - mrk > 260 || mrk < 0) { mrk = cas; podruhe = dvakrat; } },
    /** Mrknutí jedním okem, jako to má blynkr ve znaku. */
    spiklenec(ms = 620) { winkDo = cas + ms; },
    /** Zavře oči a nechá je zavřené. hned = bez pohybu. */
    zavri(ano, hned = false) { spanek.c = ano ? 1 : 0; if (hned) { spanek.x = spanek.c; spanek.v = 0; } },
    krok(dt) {
      cas += dt * 1000;
      if (podruhe && cas - mrk > 270) { podruhe = false; mrk = cas; }
      if (cas > dalsi) { me.mrkni(Math.random() < 0.18); dalsi = cas + 1700 + Math.random() * 3600; }
      if (cas > cukDo) { cuk = Math.random() < 0.55 ? [0, 0] : [(Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.14]; cukDo = cas + 500 + Math.random() * 1500; } // oči nikdy nestojí úplně
      gx.c = V.x + cuk[0]; gy.c = V.y + cuk[1]; wink.c = cas < winkDo ? 1 : 0;
      hyb(gx, 620, 40, dt); hyb(gy, 620, 40, dt); hyb(wink, 700, 40, dt); hyb(spanek, 260, 28, dt);
      for (const s of n) hyb(s, 430, 31, dt);
    },
    /** Zapíše obě oči pro kreslení: E = střed a půlka rozměrů, F = víčka, G = jiný tvar. vzdy = i uprostřed mrknutí otevřené. */
    oci(x, y, hh, E, F, G, i, vzdy = false) {
      const [top, sklon, low, arc, tlak, srdce, sx, sy] = n.map((s) => s.x);
      const vx = gx.x; const vy = gy.x; const px = x + vx * hh * 1.0; const py = y + vy * hh * 0.62; const zav = Math.min(1, Math.max(0, spanek.x, vzdy ? 0 : me.vicko));
      for (const s of [-1, 1]) {
        const dal = Math.max(0, vx * s); const k = i + (s > 0 ? 1 : 0); const o = k * 4;
        const a = s > 0 ? lerp(arc, 1, wink.x) : arc; const tl = s > 0 ? tlak * (1 - wink.x) : tlak;
        const z = zav * Math.max(0, 1 - Math.abs(a) - tl - srdce);
        const h = hh * Math.max(0.1, sy) * (1 - 0.1 * dal) * (1 - 0.1 * Math.abs(vy)); const w = hh * 0.52 * sx * (1 - 0.36 * dal);
        E[o] = px + s * hh * 1.3 * (1 + (sx - 1) * 0.4) * (1 - 0.13 * dal); E[o + 1] = py + z * h * 0.16; E[o + 2] = w * (1 + 0.22 * z); E[o + 3] = lerp(h, Math.max(1.5, hh * 0.085), z);
        F[o] = (top + Math.max(0, vy) * 0.1) * (1 - z); F[o + 1] = sklon * (1 - z); F[o + 2] = low * (1 - z); F[o + 3] = 0;
        G[o] = a; G[o + 1] = tl; G[o + 2] = srdce; G[o + 3] = 0;
      }
    },
  };
  return me;
}

/** Tytéž oči na obyčejném plátně, pro rozbor pod soubojem. g je v bodech, x, y = střed tváře. */
export function kresliOci(g, tv, x, y, hh, barva) {
  const E = []; const F = []; const G = [];
  tv.oci(x, y, hh, E, F, G, 0);
  g.fillStyle = barva; g.strokeStyle = barva; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const o of [0, 4]) {
    const [cx, cy, w, h] = E.slice(o, o + 4); const [top, sklon, low] = F.slice(o, o + 3); const [a, tl] = G.slice(o, o + 2); const s = o ? 1 : -1;
    g.save(); g.translate(cx, cy);
    if (Math.abs(a) > 0.5) { g.lineWidth = w * 0.72; g.beginPath(); g.arc(0, a > 0 ? h * 0.42 : -h * 0.42, h * 0.8, a > 0 ? Math.PI * 1.12 : Math.PI * 0.12, a > 0 ? Math.PI * 1.88 : Math.PI * 0.88); g.stroke(); } else if (tl > 0.5) { g.lineWidth = w * 0.7; g.beginPath(); g.moveTo(s * h * 0.36, -h * 0.5); g.lineTo(-s * h * 0.36, 0); g.lineTo(s * h * 0.36, h * 0.5); g.stroke(); } else {
      const y0 = h * (2 * top - 1) - 1.5; const kl = -s * sklon * w * 1.4; const y1 = h * (1 - 2 * low) + 1.5;
      g.beginPath(); g.moveTo(-w * 1.4, y0 - kl); g.lineTo(w * 1.4, y0 + kl); g.lineTo(w * 1.4, y1 + low * h * 0.8); g.quadraticCurveTo(0, y1 - low * h * 0.6, -w * 1.4, y1 + low * h * 0.8); g.closePath(); g.clip();
      g.beginPath(); g.roundRect(-w, -h, w * 2, h * 2, Math.min(w, h)); g.fill();
    }
    g.restore();
  }
}
