// Telefon leží displejem dolů na stole ve tmě. Přijde zpráva: zabzučí, kousek popojede a zpod hran uteče na dřevo světlo. Po pár zprávách to nevydrží,
// vyskočí, otočí se a ukáže, kdo psal a co blynkr odepsal. Klepnutím vyskočí hned. Nic z toho není video: počítá se poloha telefonu, dotek s deskou i světlo z displeje.
import { BODY, SCREEN, rotation, project, screenMatrix } from './tech6-studio.js';

const rad = Math.PI / 180, D = 22.5, W2 = BODY.w / 2, H2 = BODY.h / 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, seg = (x, a, b) => clamp((x - a) / (b - a));
const ease = (t) => t * t * (3 - 2 * t), outC = (t) => 1 - (1 - t) ** 3, inOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const krat = (A, B) => [0, 3, 6].flatMap((r) => [0, 1, 2].map((c) => A[r] * B[c] + A[r + 1] * B[c + 3] + A[r + 2] * B[c + 6]));
const uhly = (R) => ({ rx: Math.asin(clamp(R[7], -1, 1)), ry: Math.atan2(-R[6], R[8]), rz: Math.atan2(-R[1], R[4]) });
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

const SKVIRA = 10;                // jak vysoko nad deskou svítí displej, když telefon leží (body telefonu)
const SVETLO = [0.10, 0.66, 1.0]; // displej svítí do modra, naplno se přepálí do bílé
const KROK = 1 / 120;

/**
 * studio: kreslí telefon a stůl; displej: prvek 402 × 874 s kartami, který leží pod plátnem; karty: co telefon postupně ukáže; zvuk(co)
 * zmer({ vw, vh, m, f, top }) · tik(dt) · kresli(s, now, ptr) → poloha telefonu · dorazil() / odjel() · tuk()
 */
export function lezici({ studio, displej, karty, zvuk = () => {} }) {
  const M = { vw: 1, vh: 1, m: false, f: 1500, k: 1, a: 50 * rad, fi: 0, tile: 1000, size: 1024 };
  const kde = { u: 0, v: 0, fi: 0 };                 // kam se při bzučení odsunul (body telefonu, radiány)
  const bz = { t: 0, sila: 0, f: 0, du: 0, dv: 0, dfi: 0 };
  let hop = 0, vhop = 0, kx = 0, ky = 0, vkx = 0, vky = 0; // výskok nad desku a kolébání
  let jas = 0, sviti = 0;                            // displej svítí / jak dlouho ještě
  let druh = 'drzi', t = 0, T = 1;                   // 'lezi' | 'zveda' | 'drzi' | 'pada'
  let n = 0, tok = 0, uvnitr = false, ukazuje = false, strana = 'B', zbytek = 0, faze = 0;

  function zmer({ vw, vh, sh, m, f, top }) {
    Object.assign(M, { vw, vh, sh, m, f, a: (m ? 50 : 54) * rad, fi: (m ? -24 : -62) * rad, tile: m ? 1000 : 2000, size: m ? 1024 : 2048 });
    // na mobilu leží pod textem, na počítači vedle něj
    const z = sh - top, kout = (fi) => [BODY.h * Math.abs(Math.sin(fi)) + BODY.w * Math.cos(fi), (BODY.h * Math.cos(fi) + BODY.w * Math.abs(Math.sin(fi))) * Math.cos(M.a)], [sirka, vyska] = kout(M.fi);
    M.k = m ? Math.min(vw * 0.80 / sirka, z * 0.70 / vyska) : Math.min(vw * 0.50 / sirka, sh * 0.50 / vyska);
    const X = m ? 0 : vw * 0.215, Y = m ? top + z * 0.49 - vh / 2 : (sh - vh) / 2 + sh * 0.075;
    M.v = [0, Math.cos(M.a), Math.sin(M.a)]; M.n = [0, -Math.sin(M.a), Math.cos(M.a)];
    M.at = [X - M.n[0] * D * M.k, Y - M.n[1] * D * M.k, -M.n[2] * D * M.k];
    const kh = m ? Math.min(z * 0.90 / BODY.h, vw * 0.7 / BODY.w) : sh * 0.86 / BODY.h; // jak velký je, když ho ukazuje
    M.held = { X: m ? 0 : vw * 0.215, Y: m ? top + z * 0.485 - vh / 2 : (sh - vh) / 2 + sh * 0.035, l: Math.log(kh / M.k), rx: -3 * rad, ry: 0, rz: (m ? -3 : -4) * rad };
    // ve vzduchu potřebuje pod sebou místo: kamera vyjede s ním a stůl o tolik klesne
    const lam = M.k / kh, vyse = M.n[1] * (M.held.Y * lam - M.at[1]) + M.n[2] * (f * (1 - lam) - M.at[2]);
    M.dolu = Math.max(0, (Math.abs(M.n[1]) * H2 + M.n[2] * D + 70) * M.k - vyse);
    const k5 = (Math.max(vw / SCREEN.w, vh / SCREEN.h) * 1.16) / (f / (f - 25)); M.k5 = k5;
    M.full = { X: 0, Y: 0, l: Math.log(k5 / M.k) };
  }

  /** Jak daleko je telefon ve vzduchu: b = otočení (0 displej dolů, 1 k tobě, 2 zase dolů), p = poloha, w = náklon. */
  function vzduch() {
    if (druh === 'lezi') return { b: 0, p: 0, w: 0 };
    if (druh === 'drzi') return { b: 1, p: 1, w: 1 };
    const x = clamp(t / T);
    return druh === 'zveda' ? { b: inOut(seg(x, 0.04, 0.94)), p: outC(seg(x, 0, 0.86)), w: ease(seg(x, 0.05, 0.95)) }
      : { b: 1 + ease(seg(x, 0, 0.93)), p: 1 - seg(x, 0.06, 1) ** 2.1, w: 1 - ease(seg(x, 0, 0.9)) };
  }
  function start(co, ms) { druh = co; t = 0; T = ms / 1000; }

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
    if (druh === 'zveda' || druh === 'pada') {
      t += dt;
      if (t >= T) {
        if (druh === 'zveda') druh = 'drzi';
        else { druh = 'lezi'; vhop = 120; vkx = 0.5; vky = -0.9; sviti = Math.min(sviti, 0.05); zvuk('dopad'); }
      }
    }
  }
  function tik(dt) { zbytek = Math.min(0.1, zbytek + dt); while (zbytek >= KROK) { zbytek -= KROK; krok(KROK); } faze += dt; }

  /** Přijde zpráva. */
  function zprava(sila = 1, ms = 340) {
    bz.t = ms / 1000; bz.sila = sila; sviti = 2.3;
    // popojede náhodně, ale nikdy neuteče z obrazu
    const s = Math.random() < 0.5 ? -1 : 1;
    bz.du = kde.u > 26 ? -52 : kde.u < -26 ? 52 : s * 46; bz.dv = kde.v > 18 ? -40 : kde.v < -18 ? 40 : -s * 30; bz.dfi = (kde.fi > 0.10 ? -1 : kde.fi < -0.10 ? 1 : s) * 0.24;
    zvuk('bzuk');
  }
  function karta(k) { karty.forEach((el, i) => { el.classList.toggle('je', i === k); el.classList.remove('told', 'cte'); }); }

  async function ukaz(ok) { // vyskočí, ukáže zprávu, přijde odpověď, spadne zpátky
    const k = n++ % karty.length, el = karty[k];
    karta(k); ukazuje = true; sviti = 9; start('zveda', M.m ? 620 : 680);
    el.classList.add('cte'); el.style.setProperty('--nh', `${el.querySelector('figcaption').offsetHeight + 10}px`); // o kolik se zpráva posune, až pod ni přijde odpověď
    await sleep(700); if (!ok()) return false;
    await sleep(420); if (!ok()) return false;
    el.classList.add('told'); zvuk('hotovo');
    await sleep(2300); if (!ok()) return false;
    poloz();
    await sleep(640); return ok();
  }
  function poloz() { if (druh === 'drzi' || druh === 'zveda') start('pada', M.m ? 520 : 560); }
  async function zivot(ok, hned) {
    if (hned) { if (!(await ukaz(ok))) return; } else { poloz(); await sleep(560); if (!ok()) return; ukazuje = false; }
    for (;;) {
      ukazuje = false;
      await sleep(520); if (!ok()) return;
      for (const [sila, ms, pak] of [[0.8, 300, 900], [1, 340, 620], [1.25, 420, 460], [1.6, 620, 640]]) { zprava(sila, ms); await sleep(pak); if (!ok()) return; }
      if (!(await ukaz(ok))) return;
    }
  }
  const spust = (hned) => { const my = ++tok; zivot(() => my === tok, hned); };

  /** Poloha telefonu ve chvíli `s` (6 = zastávka, k 5 a 7 vyplní celou obrazovku). */
  function poloha(s, now, ptr) {
    const d = Math.abs(s - 6), sc = seg(d, 0.05, 0.60), z = vzduch(), g = ease(seg(d, 0.26, 0.965));
    const bs = ease(seg(sc, 0, 0.9)), b = lerp(z.b, 1, bs), p = lerp(z.p, 1, ease(sc)), w = lerp(z.w, 1, ease(sc));
    // kamera není přišroubovaná: lehce dýchá a jde za kurzorem
    const klid = 1 - g, ka = (Math.sin(faze * 0.55) * 0.7 + ptr.y * 2.4) * rad * klid, kf = (Math.sin(faze * 0.41 + 1) * 1.1 + ptr.x * 4.2) * rad * klid;
    const a = M.a + ka, N = [0, -Math.sin(a), Math.cos(a)], V = [0, Math.cos(a), Math.sin(a)], U = [1, 0, 0];
    const c = Math.cos(kf), q = Math.sin(kf), Un = U.map((x, i) => x * c + V[i] * q), Vn = V.map((x, i) => x * c - U[i] * q); // stůl se pootočí i s telefonem
    const h = M.held, sway = 1 - p, vz = 1 - w;
    const Rs = krat(krat(rotation(a * vz, 0, 0), rotation(0, 0, (M.fi + kde.fi + kf) * vz)), krat(rotation(kx * rad * 1.0, ky * rad * 1.0, 0), rotation(0, Math.PI * (1 + b), 0)));
    const drz = rotation((h.rx + Math.sin(faze * 1.3) * 0.9 * rad - ptr.y * 5 * rad) * w * klid, (Math.sin(faze * 0.9) * 2.2 * rad + ptr.x * 9 * rad) * w * klid, h.rz * w * klid);
    const R = krat(drz, Rs), op = Math.abs(N[0] * R[0] + N[1] * R[3] + N[2] * R[6]) * W2 + Math.abs(N[0] * R[1] + N[1] * R[4] + N[2] * R[7]) * H2 + Math.abs(N[0] * R[2] + N[1] * R[5] + N[2] * R[8]) * D;
    // leží: střed telefonu přesně tak vysoko, aby se nejnižší hrana dotýkala desky
    const T = [0, 1, 2].map((i) => M.at[i] - N[i] * M.dolu * p);
    const L = [0, 1, 2].map((i) => T[i] + (Un[i] * kde.u + Vn[i] * kde.v + N[i] * (op + hop)) * M.k), kl = M.f / (M.f - L[2]);
    const vz2 = { X: lerp(h.X, 0, g), Y: lerp(h.Y, 0, g), l: lerp(h.l, M.full.l, g) };
    const X = lerp(L[0] * kl, vz2.X, p), Y = lerp(L[1] * kl, vz2.Y, p) - Math.sin(Math.PI * clamp(p)) * sway * 26 * M.k, lam = Math.exp(-lerp(Math.log(kl), vz2.l, p));
    const C = [X * lam, Y * lam, M.f * (1 - lam)];
    const chybi = (op + (p < 1 ? hop : 0)) * M.k - (N[0] * (C[0] - T[0]) + N[1] * (C[1] - T[1]) + N[2] * (C[2] - T[2]));
    if (chybi > 0) for (const i of [0, 1, 2]) C[i] += N[i] * chybi;
    const vys = (N[0] * (C[0] - T[0]) + N[1] * (C[1] - T[1]) + N[2] * (C[2] - T[2])) / M.k - D; // výška středu nad ležícím telefonem
    return { ...uhly(R), x: C[0], y: C[1], z: C[2], k: M.k, f: M.f, R, T, N, U: Un, V: Vn, vys, g, b };
  }

  /** Nakreslí stůl i telefon a posadí displej. Vrací polohu telefonu, `celem` = displej je vidět. */
  function kresli(s, now, ptr) {
    const p = poloha(s, now, ptr), celem = p.R[8] > -0.2, dolu = seg(-(p.R[2] * p.N[0] + p.R[5] * p.N[1] + p.R[8] * p.N[2]), 0.9, 0.999) * (1 - seg(p.vys, 4, 60));
    const j = Math.max(jas, druh === 'lezi' && Math.abs(s - 6) < 0.05 ? 0 : 1), sila = lerp(1.7, 46, dolu) * j; // oko se na škvíru ve tmě přizpůsobí, rozsvícený displej ve vzduchu by desku spálil
    p.sheen = 1 - seg(p.g, 0, 0.5);
    studio.table({ at: p.T, u: p.U, v: p.V, n: p.N, k: M.k, tile: M.tile, size: M.size, gap: SKVIRA, ink: SVETLO.map((c) => c * sila), amb: [0.050, 0.066, 0.092, M.m ? 760 : 1150], spill: SVETLO.map((c) => c * j * dolu * 1.5), dim: 0.34 }, p);
    const vidi = ukazuje && celem && Math.abs(s - 6) < 0.34;
    displej.style.visibility = vidi ? '' : 'hidden';
    if (vidi) { displej.style.transform = screenMatrix(p, M.vw, M.vh); displej.style.opacity = 1 - seg(Math.abs(s - 6), 0.12, 0.32); }
    return { p, celem, strana: strana = s < 5.97 ? 'B' : s > 6.03 ? 'P' : strana };
  }

  return {
    zmer, tik, kresli, poloha, M,
    /** Dřevo a program stolu předem, ať první záběr neškubne. */
    priprav: () => studio.prep(M.tile, M.size),
    /** Zastávka: telefon se položí a začne žít. */
    dorazil() { uvnitr = true; spust(false); },
    odjel() { uvnitr = false; tok++; },
    /** Mimo scénu: příště se zase přijede s telefonem v ruce. */
    zapomen() { tok++; druh = 'drzi'; ukazuje = false; hop = vhop = bz.t = 0; kde.u = kde.v = kde.fi = 0; jas = 1; sviti = 0; },
    tuk() {
      if (!uvnitr) return;
      if (druh === 'lezi') spust(true);
      else if (druh === 'drzi' && ukazuje) { poloz(); const my = ++tok, ok = () => my === tok; sleep(620).then(() => { if (ok()) zivot(ok, false); }); }
    },
    stav: () => ({ druh, jas, hop, kde: { ...kde }, ukazuje }),
    ladit(o) { if (o.druh) { druh = o.druh; t = 0; } if (o.jas !== undefined) { jas = o.jas; sviti = o.jas ? 99 : 0; } if (o.t !== undefined) { t = o.t * T; } if (o.karta !== undefined) { karta(o.karta); ukazuje = true; } },
    zprava,
  };
}
