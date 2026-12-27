// Co která bublina u otázky hraje. V je ten, kdo ji vyhrál, D ten druhý. Volá se před každým snímkem, t = vteřiny od verdiktu.
// Texty při tom stojí: hýbou se jen oči, spára a hrany.
//   o.nalada(jméno), o.na(kam)       výraz a pohled: 'druhy', 'ty', 'text', 'dal', 'pryc' nebo [x, y]
//   o.posun(x, y), o.mer(k)          celá tvář: posun v násobcích oka, zvětšení
//   o.vri(k), o.dech(b), o.vid(k)    bublina: vře, nafoukne se o body, zmizí
//   h.takt(perioda, délka)           pravda na začátku každé periody; h.jednou(perioda, co) to v ní udělá jednou
const tep = (t) => { const f = (t * 1.05) % 1; return Math.exp(-(((f - 0.08) / 0.05) ** 2)) + 0.62 * Math.exp(-(((f - 0.27) / 0.06) ** 2)); }; // srdce: buch, buch
const kyv = (t, T) => Math.sin((t / T) * Math.PI * 2);

export const SCENKY = {
  /** Vře a co chvíli do toho druhého drcne. */
  toxic(h, t, V, D) {
    V.nalada('zlost'); V.na('druhy'); V.vri(h.hodne ? 1 : 0.6);
    h.jednou(2.8, () => h.drc(h.hodne ? 1 : 0.7));
    D.nalada(h.takt(2.8, 0.75) ? 'sok' : 'strach'); D.na(h.takt(8.4, 1.5, 5.2) ? 'ty' : 'druhy');
  },
  /** Psí oči, které se od toho druhého neodtrhnou. */
  loyal(h, t, V, D) {
    V.nalada('psi'); V.na('druhy'); V.dech(1.5 + 1.5 * kyv(t, 3));
    const kouka = h.takt(5.5, 2.4, 1.2); D.nalada(kouka ? 'radost' : 'klid'); D.na(kouka ? 'druhy' : 'pryc');
  },
  /** Vševěd přikyvuje, druhý protáčí oči. */
  pravda(h, t, V, D) {
    const k = h.takt(3.6, 0.9, 0.5) ? Math.abs(Math.sin(((t - 0.5) % 3.6) * 7)) : 0;
    V.nalada('pycha'); V.na('ty'); V.posun(0, k * 0.42);
    const f = (t % 4.4) - 1.5; D.nalada('nuda');
    if (f > 0 && f < 0.95) { const u = Math.PI * (1 - f / 0.95); D.na([Math.cos(u) * 1.05, -Math.sin(u) * 1.15]); } else D.na(f > 0 ? 'ty' : 'druhy');
  },
  /** Spokojenost a jedno spiklenecké mrknutí. */
  partner(h, t, V, D) {
    V.nalada(h.takt(5, 2.6) ? 'radost' : 'klid'); V.na(h.takt(5, 2.6) ? 'druhy' : 'ty'); h.jednou(5, () => V.spiklenec(), 3);
    D.nalada('litost'); D.na(h.takt(3.4, 1.1, 1.4) ? 'druhy' : 'pryc');
  },
  /** Srdce v očích a tep v celé bublině. */
  miluje(h, t, V, D) {
    const k = tep(t); V.nalada('laska'); V.na('druhy'); V.mer(1 + k * 0.13); V.dech(k * 4);
    const kouka = h.takt(3.8, 1, 1.6); D.nalada(kouka ? 'radost' : 'klid'); D.na(kouka ? 'druhy' : 'pryc');
  },
  /** Jeden vodí očima, druhý jde za ním jako loutka. */
  manipuluje(h, t, V, D) {
    const x = Math.max(-1, Math.min(1, kyv(t, 4.6) * 1.7)); const pak = Math.max(-1, Math.min(1, kyv(t - 0.32, 4.6) * 1.7));
    V.nalada('lest'); V.na(h.takt(9.2, 1.5, 6.9) ? 'ty' : [x, h.svisle ? -0.1 : -0.35]);
    D.nalada('sok'); D.na([pak, 0]); D.posun(pak * 0.9, 0);
  },
  /** Pláč jako z fontány, druhý kouká na tebe a nevěří. */
  drama(h, t, V, D) {
    V.nalada(h.takt(4.2, 2.8) ? 'tlak' : 'litost'); V.na(h.takt(4.2, 2.8) ? [0, -0.3] : 'ty'); V.trese(h.takt(4.2, 2.8) ? 1 : 0.2); h.slzy(V, h.takt(4.2, 3.1));
    D.nalada('nuda'); D.na(h.takt(4.2, 1.1) ? 'druhy' : 'ty');
  },
  /** Jeden klidně dýchá, druhý neposedí. */
  vyspelost(h, t, V, D) {
    V.nalada('zavrene'); V.na([0, 0.1]); V.dech(2.5 + 2.5 * kyv(t, 5)); V.posun(0, 0.09 * kyv(t, 5));
    D.nalada('klid'); D.posun(0.3 * kyv(t, 0.62), -0.42 * Math.abs(kyv(t, 0.9)));
    h.jednou(0.7, () => D.na([Math.random() * 2 - 1, Math.random() * 1.4 - 0.7]));
  },
  /** Zmizí, a když se zase objeví, dělá, že nic. */
  ghosting(h, t, V, D) {
    const pryc = t < 1.9 ? t > 0.35 : h.takt(7, 1.5, 5.5); V.duch(true); V.vid(pryc ? 0 : 0.34); V.nalada('klid'); V.na('pryc');
    D.nalada(pryc ? 'sok' : 'nuda'); D.na(pryc ? [kyv(t, 1.1), 0.2] : h.takt(7, 1.6, 2) ? 'ty' : 'druhy');
  },
  /** Vlajky v hlavě a nevinný pohled do stropu. */
  redflagy(h, t, V, D) {
    h.vlajky(V, h.hodne ? 5 : 3); V.nalada('klid'); V.na(h.takt(6, 1, 4.2) ? 'ty' : [0.9, -0.8]);
    D.nalada(h.takt(6, 3.6) ? 'sok' : 'nuda'); D.na(h.takt(6, 3.6) ? 'vlajky' : 'ty');
  },

  // než se člověk zeptá: u dobrých věcí se oba hlásí, u špatných oba dělají, že se jich to netýká
  cekaDobre(h, t, V, D) {
    for (const [o, od] of [[V, 0], [D, 1.9]]) { const k = h.takt(5.6, 1.5, od + 0.8); o.nalada(k ? 'radost' : 'pycha'); o.na(h.takt(5.6, 1.1, od + 3.1) ? 'druhy' : 'ty'); if (k) o.posun(0, -0.3 * Math.abs(kyv(t - od, 0.62))); }
    h.jednou(5.6, () => V.spiklenec(), 2.6);
  },
  cekaSpatne(h, t, V, D) {
    for (const [o, od] of [[V, 0], [D, 2.6]]) { const k = h.takt(5.2, 0.8, od + 1); const ty = h.takt(5.2, 0.9, od + 2.3); o.nalada(k ? 'lest' : ty ? 'strach' : 'klid'); o.na(k ? 'druhy' : ty ? 'ty' : 'pryc'); }
  },
  /** Pole na vlastní otázku: oba čekají, co napíšeš. */
  pise_si(h, t, V, D) { for (const [o, od] of [[V, 0], [D, 1.7]]) { o.nalada(h.takt(4.4, 0.9, od + 1.6) ? 'sok' : 'klid'); o.na(h.takt(4.4, 1, od + 2.8) ? 'druhy' : [0.1, -0.8]); } },
  /** Vlastní otázka „kdo z nás“: neví se, jestli je výhra dobře, nebo špatně, tak ji jeden prostě dostal a druhý má klid. */
  vlastni(h, t, V, D) {
    const k = h.takt(5, 1.5, 0.9); V.nalada(t < 0.9 ? 'sok' : k ? 'litost' : 'klid'); V.na(k ? 'druhy' : 'ty');
    const s = h.takt(4.6, 2.2, 0.8); D.nalada(s ? 'radost' : 'pycha'); D.na(s ? 'druhy' : 'ty');
  },
  odpoved(h, t, V, D) { for (const [o, od] of [[V, 0], [D, 0.35]]) { o.nalada(t < 1 + od ? 'sok' : 'klid'); o.na(h.takt(5.2, 1.9, od + 0.1) ? 'stred' : h.takt(5.2, 1.1, od + 3) ? 'druhy' : 'ty'); } },

  // na počty zpráv není potřeba AI, ale hrají taky
  pise(h, t, V, D) {
    V.nalada('klid'); V.na(h.takt(3, 1) ? 'ty' : 'druhy'); V.posun(0, -0.28 * Math.abs(kyv(t, 0.44)) * (h.takt(3, 2.2) ? 1 : 0)); V.mer(h.takt(3, 2.2) ? 1.05 : 1);
    D.nalada('nuda'); D.na(h.takt(6, 1.4, 3) ? 'ty' : 'pryc');
  },
  prvni(h, t, V, D) { V.nalada('psi'); V.na('druhy'); h.jednou(2.6, () => h.drc(0.45), 1.2); const spi = !h.takt(5.2, 1.5, 3); D.nalada(spi ? 'zavrene' : 'nuda'); D.na(spi ? [0, 0.2] : 'druhy'); D.dech(1.5 * kyv(t, 3.4)); },
  rychleji(h, t, V, D) { V.nalada('sok'); V.na(h.takt(2, 0.5) ? 'ty' : 'druhy'); h.jednou(0.95, () => V.mrkni()); D.nalada('nuda'); D.na(h.takt(6, 2, 2) ? 'ty' : 'text'); },

  // nikdo a oba: jednou je to dobře, jindy ne
  nikdoDobre(h, t, V, D) { const k = h.takt(4.6, 2.6); for (const o of [V, D]) { o.nalada(k ? 'radost' : 'klid'); o.na(k ? 'druhy' : 'ty'); } h.jednou(4.6, () => V.spiklenec(), 3.4); },
  nikdoSpatne(h, t, V, D) { V.nalada('nuda'); D.nalada('nuda'); V.na(h.takt(4, 1.6) ? 'druhy' : 'ty'); D.na(h.takt(4, 1.6, 0.5) ? 'druhy' : 'ty'); },
  obaDobre(h, t, V, D) { const k = tep(t); for (const o of [V, D]) { o.nalada('radost'); o.na('druhy'); o.dech(k * 2.5); } },
  obaSpatne(h, t, V, D) { const k = h.takt(3.6, 0.55, 1.6); V.nalada('litost'); D.nalada('litost'); V.na(k ? 'druhy' : [-0.95, 0.1]); D.na(k ? 'druhy' : [0.95, 0.1]); },
  soucet(h, t, V, D) { for (const o of [V, D]) { o.nalada(t < 2.6 ? 'klid' : 'pycha'); o.na(t < 2.6 ? 'text' : h.takt(5, 2, 1) ? 'druhy' : 'ty'); } },
};
export const DOBRE = new Set(['loyal', 'pravda', 'partner', 'miluje', 'vyspelost']); // u nich je lepší vyhrát
