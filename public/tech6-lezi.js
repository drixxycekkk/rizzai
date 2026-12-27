// Kdekoliv: jedna scéna. Telefon leží potmě displejem dolů, píše máma a na stůl z něj uteče jen proužek světla. Otočí se, zmáčkne se akční tlačítko
// a ze světla z tlačítka je den: teprve teď je vidět, kde ležíš. Není to video. Počítá se poloha telefonu, jeho dotek s deskou, světlo z displeje, slunce i stíny, a slunce jde posunout prstem.
import { ACTION, BODY, SCREEN, rotation, project, screenMatrix } from './tech6-studio.js';

const rad = Math.PI / 180, D = 22.5, W2 = BODY.w / 2, H2 = BODY.h / 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, seg = (x, a, b) => clamp((x - a) / (b - a));
const ease = (t) => t * t * (3 - 2 * t), inOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const krat = (A, B) => [0, 3, 6].flatMap((r) => [0, 1, 2].map((c) => A[r] * B[c] + A[r + 1] * B[c + 3] + A[r + 2] * B[c + 6]));
const uhly = (R) => ({ rx: Math.asin(clamp(R[7], -1, 1)), ry: Math.atan2(-R[6], R[8]), rz: Math.atan2(-R[1], R[4]) });
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

const SKVIRA = 10;                // jak vysoko nad deskou svítí displej, když telefon leží (body telefonu)
const SVETLO = [0.06, 0.62, 1.0]; // displej svítí do modra, naplno se přepálí do bílé
const VYSKA = 50;                 // jak vysoko je slunce ve stupních; svítí ti přes rameno, stíny padají od tebe
const KROK = 1 / 120;

/**
 * studio: kreslí telefon a stůl; displej: prvek 402 × 874, který leží pod plátnem; karta: zamčená obrazovka se zprávou; zar: světlo z tlačítka (makeBeam); texty: co světlo cestou přebarví; zvuk(co); den(ano): rozednívá se / zhaslo; nahore(ano): světlo dojelo k hornímu okraji
 * zmer({ vw, vh, m, f, top }) · tik(dt) · kresli(s, now, ptr) → poloha telefonu · dorazil() / odjel() · tuk() · slunce(x)
 */
export function lezici({ studio, displej, karta, zar, texty, zvuk = () => {}, den: ohlas = () => {}, nahore = () => {} }) {
  const M = { vw: 1, vh: 1, m: false, f: 1500, k5: 1, tile: 1600, size: 1024 };
  const kde = { u: 0, v: 0, fi: 0 };                 // kam se při bzučení odsunul (body telefonu, radiány)
  const bz = { t: 0, sila: 0, f: 0, du: 0, dv: 0, dfi: 0 };
  let hop = 0, vhop = 0, kx = 0, ky = 0, vkx = 0, vky = 0; // výskok nad desku a kolébání
  let jas = 0, sviti = 0;                            // displej svítí / jak dlouho ještě
  let druh = 'drzi', t = 0, T = 1;                   // 'lezi' | 'zveda' | 'drzi' | 'pada'
  const kam = { x: 1, v: 0, to: 1 };                 // kamera: 0 nízko u stolu, 1 nad stolem
  const st = { x: 0, v: 0, to: 0 };                  // akční tlačítko
  const sl = { x: 0, v: 0, to: 0 };                  // slunce posunuté prstem
  const vy = { x: 1, v: 0, to: 1 };                  // východ: 0 slunce nízko a dlouhé stíny, 1 na svém místě
  let tma = 0;                                       // jak dlouho už je tma: kamera se k telefonu pomalu blíží
  let tok = 0, uvnitr = false, ukazuje = false, strana = 'B', zbytek = 0, faze = 0;
  let den = 0, zhas = null, listy = [[0, 0, 0, 1], [0, 0, 0, 1]], glas = [0, 0, 0, 1]; // den: 1 = svítí slunce; zhas: světlo se vrací zpátky do telefonu

  /** Kam na stole míří bod obrazovky, když je kamera nad stolem (body telefonu od místa, kde telefon leží). */
  function naStul(x, y) {
    const P = zaber(1, 0), d = [x - M.vw / 2, y - M.vh / 2, -M.f], dn = d[0] * P.N[0] + d[1] * P.N[1] + d[2] * P.N[2], q = (P.T[0] * P.N[0] + P.T[1] * P.N[1] + (P.T[2] - M.f) * P.N[2]) / dn;
    const w = [d[0] * q - P.T[0], d[1] * q - P.T[1], d[2] * q + M.f - P.T[2]], os = (A) => (w[0] * A[0] + w[1] * A[1] + w[2] * A[2]) / P.k;
    return [os(P.U), os(P.V)];
  }
  function zmer({ vw, vh, sh, m, f, top }) {
    Object.assign(M, { vw, vh, sh, m, f, size: m ? 1024 : 2048 });
    const z = sh - top, kout = (fi, a) => [BODY.h * Math.abs(Math.sin(fi)) + BODY.w * Math.cos(fi), (BODY.h * Math.cos(fi) + BODY.w * Math.abs(Math.sin(fi))) * Math.cos(a)];
    // nízko u stolu: telefon je velký a kamera kouká šikmo po desce
    const na = (m ? 56 : 61) * rad, nf = (m ? -27 : -60) * rad, [ns, nv] = kout(nf, na);
    M.noc = { a: na, fi: nf, k: m ? Math.min(vw * 0.88 / ns, z * 0.76 / nv) : Math.min(vw * 0.51 / ns, sh * 0.55 / nv), X: m ? 0 : vw * 0.210, Y: m ? top + z * 0.47 - vh / 2 : (sh - vh) / 2 + sh * 0.08 };
    // nad stolem: telefon leží displejem k tobě a kolem něj je místo na stíny
    const df = (m ? 3.5 : 7) * rad, da = (m ? 13 : 16) * rad, [ds, dv] = kout(df, da);
    M.den = { a: da, fi: df, k: m ? Math.min(vw * 0.62 / ds, z * 0.91 / dv) : Math.min(sh * 0.80 / dv, vw * 0.36 / ds), X: 0, Y: m ? top + z * 0.5 - vh / 2 : (sh - vh) / 2 + sh * 0.035 };
    const sir = ds * M.den.k; M.den.X = m ? Math.min(vw / 2 - 18 - sir / 2, sir * 0.62) : vw * 0.232; M.stin = m ? -86 : -80;
    M.k5 = (Math.max(vw / SCREEN.w, vh / SCREEN.h) * 1.16) / (f / (f - 25));
    // palma a sklenice stojí mimo obraz, dovnitř sahají jen jejich stíny
    const [ax, ay] = naStul(m ? vw * 1.12 : vw * 1.03, m ? -vh * 0.015 : -vh * 0.16), [bx, by] = naStul(m ? vw * 0.62 : -vw * 0.05, m ? vh * 1.22 : vh * 0.98), [gx, gy] = naStul(m ? vw / 2 + M.den.X - sir * 0.825 : Math.max(vw * 0.446, vw * 0.36 + 14 + 165 * M.den.k), sh + (m ? 16 : 44)); // sklenice stojí mezi nadpisem a telefonem
    listy = m ? [[ax, ay, 146 * rad, 0.80], [bx, by, -58 * rad, 0.8]] : [[ax, ay, 152 * rad, 0.96], [bx, by, -20 * rad, 1.10]];
    glas = [gx, gy, m ? 0.84 : 1];
  }

  /** Otočení: b = 0 displejem dolů, 1 k tobě, 2 zase dolů. */
  function vzduch() {
    if (druh === 'lezi') return 0;
    if (druh === 'drzi') return 1;
    const x = clamp(t / T); return druh === 'zveda' ? inOut(seg(x, 0.02, 0.98)) : 1 + inOut(seg(x, 0, 0.98));
  }
  function start(co, ms) { druh = co; t = 0; T = ms / 1000; }
  const pruz = (o, w, tl, dt) => { o.v += ((o.to - o.x) * w * w - o.v * 2 * tl * w) * dt; o.x += o.v * dt; };

  function krok(dt) {
    // bzučení: vibrační motorek telefonem třese, na každém rázu o kousek nadskočí a popojede
    if (bz.t > 0) {
      bz.t -= dt; bz.f += dt * 27 * 6.2832; const r = Math.sin(bz.f), a = bz.sila;
      if (hop <= 0.02 && r > 0.2) vhop = 95 * a * (0.6 + 0.4 * Math.sin(bz.f * 0.37));
      vkx += Math.sin(bz.f * 1.31 + 1) * 1.9 * a * dt * 60 * 0.06; vky += Math.cos(bz.f * 0.83) * 2.6 * a * dt * 60 * 0.06;
      kde.u += bz.du * a * dt; kde.v += bz.dv * a * dt; kde.fi += bz.dfi * a * dt;
    }
    vhop -= 2600 * dt; hop += vhop * dt; if (hop < 0) { hop = 0; vhop = vhop < -60 ? -vhop * 0.32 : 0; }
    vkx += (-kx * 2600 - vkx * 46) * dt; kx += vkx * dt; vky += (-ky * 2600 - vky * 46) * dt; ky += vky * dt;
    sviti -= dt; jas += ((sviti > 0 ? 1 : 0) - jas) * (1 - Math.exp(-dt * (sviti > 0 ? 30 : 3.6)));
    pruz(kam, kam.to ? 4.6 : 4.2, 1, dt); pruz(st, 34, 0.7, dt); pruz(sl, 9, 1, dt); pruz(vy, 2.7, 1, dt);
    if (druh === 'zveda' || druh === 'pada') {
      t += dt; if (druh === 'zveda') { const q = Math.exp(-dt * 6); kde.u *= q; kde.v *= q; kde.fi *= q; } // otočí se a dosedne rovně
      if (t >= T) {
        const dolu = druh === 'pada'; druh = dolu ? 'lezi' : 'drzi'; vhop = 120; vkx = 0.5; vky = dolu ? -0.9 : 0.9; if (dolu) sviti = Math.min(sviti, 0.05);
        zvuk('dopad');
      }
    }
  }
  function tik(dt) {
    zbytek = Math.min(0.1, zbytek + dt); while (zbytek >= KROK) { zbytek -= KROK; krok(KROK); } faze += dt; tma += (1 - tma) * (1 - Math.exp(-dt * 0.42));
    if (zhas && (zhas.t += dt / 0.62) >= 1) zhas = null;
  }

  /** Přijde zpráva. */
  function zprava(sila = 1, ms = 340) {
    bz.t = ms / 1000; bz.sila = sila; sviti = 2.3;
    const s = kde.fi > 0 ? -1 : 1; bz.du = s * 44; bz.dv = -s * 26; bz.dfi = s * 0.22;
    zvuk('bzuk');
  }
  const poloz = () => { if (druh !== 'lezi') start('pada', 620); kam.to = 0; tma = 0; };
  function rozsvit(p) { // z tlačítka se rozlije den
    const [x, y] = project(p, { x: ACTION.x - 4, y: ACTION.y, z: 0 }, M.vw, M.vh); zhas = null;
    vy.x = 0; vy.v = 0; vy.to = 1; hrana = true; zar.start(x, y, texty, () => { den = 1; }); ohlas(true);
  }
  function zhasni() { // a zase se do telefonu schová
    if (!den && !zar.on) return;
    zar.stop(); den = 0; const [x, y] = project(posl, { x: ACTION.x, y: ACTION.y, z: 0 }, M.vw, M.vh);
    zhas = { t: 0, x, y, r: 1.2 * Math.hypot(Math.max(x, M.vw - x), Math.max(y, M.vh - y)) }; hrana = false; ohlas(false); nahore(false);
  }
  let posl = null, hrana = false; // poslední nakreslená poloha telefonu; hrana: světlo ještě nedojelo k hornímu okraji

  function ukaz() { // na displeji je máma
    karta.classList.remove('told'); karta.classList.add('je', 'cte'); karta.style.setProperty('--nh', `${karta.querySelector('figcaption').offsetHeight + 10}px`); ukazuje = true; // --nh: o kolik se zpráva posune, až pod ni přijde odpověď
  }
  async function pribeh(ok, hned) {
    if (!hned) {
      if (den || zar.on) { zhasni(); await sleep(160); if (!ok()) return; }
      poloz(); await sleep(780); if (!ok()) return;
      ukazuje = false; karta.classList.remove('told', 'cte');
      zprava(1, 380); await sleep(900); if (!ok()) return;
      zprava(1.5, 560); await sleep(720); if (!ok()) return;
    }
    // otočí se: kamera vyjede nad stůl a na displeji je máma
    ukaz(); sviti = 9; start('zveda', 760); kam.to = 1;
    await sleep(1650); if (!ok()) return;
    st.to = 1; vkx -= 1.1; vky += 1.6; kde.u += 1.5; zvuk('tlacitko');
    await sleep(120); if (!ok()) return;
    rozsvit(posl); await sleep(110); st.to = 0;
    await sleep(330); karta.classList.add('told'); zvuk('hotovo');
  }
  const spust = (hned) => { const my = ++tok; pribeh(() => my === tok, hned); };

  /** Záběr kamery: c = 0 nízko, 1 nad stolem; g = 1 displej přes celou obrazovku. dx, dy: kam se kouká. */
  function zaber(c, g, dx = 0, dy = 0, f0 = 0) {
    const A = M.noc, B = M.den, q = 1 - g, a = (lerp(A.a, B.a, c) + dy) * q, psi = lerp(lerp(A.fi - B.fi + (M.m ? 4 : 5) * rad * tma, 0, c), -B.fi - f0, g) + dx * q; // f0: o kolik se telefon na stole pootočil
    const k = Math.exp(lerp(lerp(Math.log(A.k * (0.94 + 0.14 * tma)), Math.log(B.k), c), Math.log(M.k5), g)), X = lerp(A.X, B.X, c) * q, Y = lerp(A.Y, B.Y, c) * q;
    const N = [0, -Math.sin(a), Math.cos(a)], V0 = [0, Math.cos(a), Math.sin(a)], cs = Math.cos(psi), sn = Math.sin(psi), U = [cs, V0[1] * sn, V0[2] * sn], V = [-sn, V0[1] * cs, V0[2] * cs];
    return { a, psi, k, N, U, V, T: [X - N[0] * D * k, Y - N[1] * D * k, -N[2] * D * k] };
  }
  /** Poloha telefonu ve chvíli `s` (6 = zastávka, k 5 a 7 vyplní celou obrazovku). */
  function poloha(s, ptr) {
    const d = Math.abs(s - 6), sc = ease(seg(d, 0.05, 0.60)), g = ease(seg(d, 0.26, 0.965)), b0 = vzduch(), b = lerp(b0, 1, sc), c = lerp(kam.x, 1, sc), zbyva = 1 - g;
    // kamera není přišroubovaná: lehce dýchá a jde za kurzorem
    const P = zaber(c, g, (Math.sin(faze * 0.41 + 1) * 0.9 + ptr.x * 2.6) * rad, (Math.sin(faze * 0.55) * 0.6 + ptr.y * 1.8) * rad, kde.fi), { N, U, V, T, k } = P;
    const R = krat(krat(rotation(P.a, 0, 0), rotation(0, 0, M.den.fi + kde.fi + P.psi)), krat(rotation(kx * rad * zbyva, ky * rad * zbyva, 0), rotation(0, Math.PI * (1 + b), 0)));
    // nejnižší hrana se dotýká desky; při otáčení telefon trochu nadskočí
    const op = Math.abs(N[0] * R[0] + N[1] * R[3] + N[2] * R[6]) * W2 + Math.abs(N[0] * R[1] + N[1] * R[4] + N[2] * R[7]) * H2 + Math.abs(N[0] * R[2] + N[1] * R[5] + N[2] * R[8]) * D;
    const vys = op + (hop + 70 * Math.sin(Math.PI * (b % 1))) * zbyva, C = [0, 1, 2].map((i) => T[i] + (U[i] * kde.u * zbyva + V[i] * kde.v * zbyva + N[i] * vys) * k);
    return { ...uhly(R), x: C[0], y: C[1], z: C[2], k, f: M.f, R, T, N, U, V, vys: vys - D, g, b, press: st.x * 5 };
  }

  /** Nakreslí stůl i telefon a posadí displej. Vrací polohu telefonu, `celem` = displej je vidět. */
  function kresli(s, now, ptr) {
    const p = posl = poloha(s, ptr), celem = p.R[8] > -0.2, dolu = seg(-(p.R[2] * p.N[0] + p.R[5] * p.N[1] + p.R[8] * p.N[2]), 0.9, 0.999) * (1 - seg(p.vys, 4, 60)), stred = Math.abs(s - 6);
    const j = Math.max(jas, druh === 'lezi' && stred < 0.05 ? 0 : 1), sila = lerp(0.62, 9.5, dolu) * j; // oko se na škvíru ve tmě přizpůsobí, rozsvícený displej ve vzduchu by desku spálil
    const os = M.m ? sl.x : ptr.x * 0.6, rano = 1 - vy.x, az = (M.stin + os * 20 + rano * 34) * rad, el = (VYSKA - os * 6 - (M.m ? 0 : ptr.y * 3) - rano * 27) * rad; // než dosvítí tlačítko, vyjde slunce
    const beam = zhas ? [zhas.x, zhas.y, Math.max(1, zhas.r * (1 - zhas.t) ** 1.7), 0.26 * Math.max(M.vw, M.vh)] : zar.frame(now); if (beam && !zhas) beam[3] *= 1.7;
    if (hrana && (den || beam?.[2] - beam?.[3] * 0.6 > beam?.[1])) { hrana = false; nahore(true); }
    const vitr = Math.sin(faze * 0.83) * 0.022 + Math.sin(faze * 1.9 + 1) * 0.010, zdvih = Math.sin(faze * 0.61 + 2) * 0.020 + Math.sin(faze * 1.37) * 0.009;
    const cot = Math.cos(el) / Math.sin(el), c0 = Math.cos(VYSKA * rad) / Math.sin(VYSKA * rad), dx = Math.cos(az) * cot - Math.cos(M.stin * rad) * c0, dy = Math.sin(az) * cot - Math.sin(M.stin * rad) * c0; // o kolik se posune stín věci vysoké 1
    p.sheen = 1 - seg(p.g, 0, 0.5);
    studio.table({ at: p.T, u: p.U, v: p.V, n: p.N, tile: M.tile, size: M.size, gap: SKVIRA, ink: den ? [0, 0, 0] : SVETLO.map((c) => c * sila), amb: [0.0060, 0.0088, 0.0140, M.m ? 900 : 1300], spill: SVETLO.map((c) => c * j * dolu * 1.5), dim: 0.34,
      beam, day: den, sun: [-Math.cos(az) * Math.cos(el), -Math.sin(az) * Math.cos(el), Math.sin(el)], vitr: [vitr, zdvih, faze, M.m ? 0.8 : 1], glas: [glas[0], glas[1], az, glas[2]],
      listy: listy.map(([x, y, a, r], i) => [x + dx * [620, 1250][i], y + dy * [620, 1250][i], a, r]) }, p);
    const vidi = ukazuje && celem && stred < 0.34;
    displej.style.visibility = vidi ? '' : 'hidden';
    if (vidi) { displej.style.transform = screenMatrix(p, M.vw, M.vh); displej.style.opacity = 1 - seg(stred, 0.13, 0.22); }
    return { p, celem, strana: strana = s < 5.97 ? 'B' : s > 6.03 ? 'P' : strana };
  }

  return {
    zmer, tik, kresli, poloha, M,
    get den() { return Boolean(den || zar.on); },
    /** Štuk a program stolu předem, ať první záběr neškubne. */
    priprav: () => studio.prep(M.tile, M.size),
    /** Zastávka: telefon se položí a začne příběh. Když už je den, zůstane den. */
    dorazil() { uvnitr = true; if (den || zar.on) karta.classList.add('told'); else spust(false); },
    odjel() { uvnitr = false; tok++; st.to = 0; },
    /** Mimo scénu: příště začne znovu od tmy. */
    zapomen() {
      tok++; zar.stop(); const byl = den; den = 0; zhas = null; druh = 'drzi'; ukazuje = false; hop = vhop = bz.t = 0; kde.u = kde.v = kde.fi = 0; jas = 1; sviti = 0; kam.x = kam.to = 1; kam.v = 0; st.x = st.to = st.v = 0; sl.x = sl.to = sl.v = 0; vy.x = vy.to = 1; vy.v = 0;
      karta.classList.remove('told', 'cte'); hrana = false; if (byl) { ohlas(false); nahore(false); }
    },
    /** Klepnutí: potmě se telefon hned otočí, ve dne zhasne a jede se znovu. */
    tuk() { if (uvnitr) spust(!den && !zar.on && druh === 'lezi'); },
    /** Prst posunul slunce: -1 až 1. */
    slunce(x) { sl.to = clamp(x, -1, 1); },
    stav: () => ({ druh, jas, hop, kde: { ...kde }, ukazuje, den, kam: kam.x, slunce: sl.x }),
    /** Jen pro zkoušky: zastaví scénu v dané chvíli. */
    ladit(o) { tok++; kde.u = kde.v = kde.fi = 0; bz.t = 0; if (o.druh) { druh = o.druh; t = 0; } if (o.jas !== undefined) { jas = o.jas; sviti = o.jas ? 99 : 0; } if (o.t !== undefined) { t = o.t * T; } if (o.kam !== undefined) { kam.x = kam.to = o.kam; kam.v = 0; } if (o.karta) { ukaz(); karta.classList.add('told'); } if (o.den !== undefined) { den = o.den; ohlas(Boolean(o.den)); nahore(Boolean(o.den)); } if (o.slunce !== undefined) sl.x = sl.to = o.slunce; if (o.vy !== undefined) { vy.x = vy.to = o.vy; vy.v = 0; } },
    zprava,
  };
}
