// blynkr jako živá modrá bublina: v otázkách na úvodu a na stránce 404. Kouká za prstem, a když se dlouho nic neděje, začne se nudit a usne.
// Tělo je měkké: okraj je řada bodů na pružinách, takže se po nárazu otázky i po ťuknutí rozvlní. Text v něm stojí, hýbe se jen tělo a oči.
import { tvar, pruzina, hyb } from './rozbor-oci.js';
import { velkeOci } from './oci-platno.js';

const mez = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const NAHORE = 16, NABOKU = 12, ROH = 8, N = 2 * (NAHORE + NABOKU) + 4 * ROH, KROK = 1 / 240, S = 128, PRES = 26;
const hlad = (a, b, x) => { const t = mez((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** platno = plátno pod textem. Je o `okraj` bodů větší než bublina, ať se má kam rozvlnit. potme = druhé plátno jen kolem očí, kde svítí ony a jinak nic. */
export function ziva(platno, potme = null) {
  const g = platno.getContext('2d'), gt = potme?.getContext('2d');
  if (!g) return null;
  const tv = tvar(), w = pruzina(10), h = pruzina(10), ox = pruzina(), oy = pruzina(), oh = pruzina(10), skok = pruzina(), stlac = pruzina(), tah = pruzina();
  const u = new Float32Array(N), v = new Float32Array(N), X = new Float32Array(N), Y = new Float32Array(N), NX = new Float32Array(N), NY = new Float32Array(N);
  let D = 1, W = 10, H = 10, O = 34, R = 40, maly = 12, raf = 0, bezi = false, last = 0, cas = 0, zije = 0, pred = null, text = null;
  let naposled = performance.now(), dalsi = 0, spi = true, nudi = false, plan = [], kamKouka = null, videt = [true, true], okno = [0, 0, 1, 1];

  // ---------- tvar ----------
  /** Body okraje a jejich směry ven: rovné strany a rohy jako na iPhonu. Vlevo dole je malý roh, tam blynkr mluví. */
  function obrys(a, b) {
    let i = 0;
    const bod = (x, y, nx, ny) => { X[i] = x; Y[i] = y; NX[i] = nx; NY[i] = ny; i += 1; };
    const m = Math.min(a, b) / 2, r = Math.min(R, m), s = Math.min(maly, m);
    const roh = (cx, cy, q, sx, sy, obrat) => {
      for (let k = 0; k < ROH; k += 1) {
        const t = ((k + 0.5) / ROH) * Math.PI / 2, f = obrat ? Math.PI / 2 - t : t, c = Math.cos(f), d = Math.sin(f);
        bod(cx + sx * q * c ** (2 / 2.4), cy + sy * q * d ** (2 / 2.4), sx * c, sy * d);
      }
    };
    for (let k = 0; k < NAHORE; k += 1) bod(r + (a - 2 * r) * (k + 0.5) / NAHORE, 0, 0, -1);
    roh(a - r, r, r, 1, -1, true);
    for (let k = 0; k < NABOKU; k += 1) bod(a, r + (b - 2 * r) * (k + 0.5) / NABOKU, 1, 0);
    roh(a - r, b - r, r, 1, 1, false);
    for (let k = 0; k < NAHORE; k += 1) bod(a - r - (a - r - s) * (k + 0.5) / NAHORE, b, 0, 1);
    roh(s, b - s, s, -1, 1, true);
    for (let k = 0; k < NABOKU; k += 1) bod(0, b - s - (b - r - s) * (k + 0.5) / NABOKU, -1, 0);
    roh(r, r, r, -1, -1, false);
  }
  function cesta() {
    g.beginPath();
    for (let i = 0; i <= N; i += 1) {
      const a = i % N, b = (i + 1) % N, ax = X[a] + NX[a] * u[a], ay = Y[a] + NY[a] * u[a], bx = X[b] + NX[b] * u[b], by = Y[b] + NY[b] * u[b];
      if (!i) g.moveTo((ax + bx) / 2, (ay + by) / 2); else g.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2);
    }
    g.closePath();
  }
  const povrch = document.createElement('canvas'), po = povrch.getContext('2d'); povrch.width = povrch.height = S;
  /** Světlo a stín na klidném tvaru, malý obrázek natažený přes celé tělo: shora zleva svítí studio, dole se odráží bílý podklad. */
  function osvetli() {
    const im = po.createImageData(S, S), m = Math.min(W, H), f = (x, y) => {
      const r = x < W / 2 && y > H / 2 ? maly : Math.min(R, m / 2), a = Math.abs(x - W / 2) - W / 2 + r, b = Math.abs(y - H / 2) - H / 2 + r;
      return Math.min(Math.max(a, b), 0) + (Math.max(a, 0) ** 2.4 + Math.max(b, 0) ** 2.4) ** (1 / 2.4) - r;
    };
    const mix = (c, k, t) => { for (let q = 0; q < 3; q += 1) c[q] += (k[q] - c[q]) * t; };
    for (let j = 0; j < S; j += 1) for (let i = 0; i < S; i += 1) {
      const x = -PRES + (i + 0.5) / S * (W + 2 * PRES), y = -PRES + (j + 0.5) / S * (H + 2 * PRES), d = f(x, y), e = m * 0.2; // sklon se bere zdaleka, takže se stěny v úhlopříčkách nelámou
      const nx = (f(x + e, y) - f(x - e, y)) / (2 * e), ny = (f(x, y + e) - f(x, y - e)) / (2 * e), okr = hlad(-0.34 * m, 0.02 * m, d) ** 1.7, li = (nx * -0.5 + ny * -0.86) * okr, c = [0, 194, 245];
      mix(c, [0, 164, 218], 0.42 * hlad(0.25, 1.08, x / W * 0.32 + y / H * 0.68));
      if (li > 0) mix(c, [150, 234, 255], 0.5 * li); else mix(c, [0, 116, 172], -0.66 * li);
      mix(c, [176, 238, 255], 0.34 * Math.max(0, ny) * hlad(-0.05 * m, 0.004 * m, d));
      const k = (j * S + i) * 4; im.data[k] = c[0]; im.data[k + 1] = c[1]; im.data[k + 2] = c[2]; im.data[k + 3] = 255;
    }
    po.putImageData(im, 0, 0);
  }
  function vlny(dt) {
    const n = Math.max(1, Math.round(dt / KROK)), d = dt / n;
    for (let s = 0; s < n; s += 1) {
      let m = 0;
      for (let i = 0; i < N; i += 1) v[i] += (-150 * u[i] - 6.4 * v[i] + 4200 * (u[(i + 1) % N] + u[(i + N - 1) % N] - 2 * u[i])) * d;
      for (let i = 0; i < N; i += 1) { u[i] += v[i] * d; m += u[i]; }
      m /= N; for (let i = 0; i < N; i += 1) u[i] -= m * 0.06; // co se jinde promáčkne, to se jinde vyboulí
    }
  }

  // ---------- co dělá ----------
  /** Oči mají místo nad textem. Čím kratší text, tím větší oči. Když poslouchá, jsou uprostřed a velké. */
  function oci() {
    const volno = text ? text.y : H, levy = text ? text.x : 0, nej = Math.min(W, 900) * 0.105;
    const hh = mez(volno * (text ? 0.27 : 0.2), 12, nej);
    oh.c = hh; oy.c = text ? volno * 0.53 : H * 0.46;
    const k = text ? mez((volno - 170) / 220) : 1; // u malých očí sedí nad začátkem textu, velké jsou uprostřed
    ox.c = (levy + hh * 2.5) * (1 - k) + W * 0.5 * k;
  }
  const misto = () => { const r = platno.getBoundingClientRect(); return [r.left + O + ox.x, r.top + O + oy.x]; };
  function koukni(x, y) {
    const [cx, cy] = misto(), a = x - cx, b = y - cy, l = Math.hypot(a, b) || 1, s = Math.min(1, l / (oh.x * 3.4));
    tv.kouka(a / l * s, b / l * s);
  }
  /** hned = lekne se a oči má otevřené okamžitě, jinak se probouzí pomalu. */
  function vzbud(hned = false) {
    naposled = performance.now(); nudi = false;
    if (!spi) return false;
    spi = false; tv.zavri(false, hned); tv.nalada('sok'); skok.v = -190; potom(360, () => { if (tv.jaka === 'sok') tv.nalada('klid'); }); return true;
  }
  const potom = (ms, co) => plan.push([cas + ms, co]);
  function zij(now) {
    for (const p of plan.filter((x) => x[0] <= cas)) { plan.splice(plan.indexOf(p), 1); p[1](); }
    if (kamKouka) { koukni(...kamKouka); kamKouka = null; dalsi = now + 1500; }
    const ticho = now - naposled;
    if (spi || plan.length || now < dalsi) return;
    if (ticho > 30000) { spi = true; tv.nalada('klid'); tv.zavri(true); tv.kouka(0, 0.5); return; }
    if (ticho > 17000 && !nudi) { nudi = true; tv.nalada('nuda'); tv.kouka(0.2, 0.3); dalsi = now + 2600; return; }
    dalsi = now + 1100 + Math.random() * 2300;
    if (Math.random() < 0.42) tv.kouka(0, 0); else if (me.napoveda && Math.random() < 0.6) koukni(...me.napoveda()); else tv.kouka((Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.1);
  }

  // ---------- kreslení ----------
  function kresli() {
    obrys(w.x, h.x);
    const dech = Math.sin(zije * (spi ? 1.5 : 2.1)) * (spi ? 0.011 : 0.0045), sy = 1 + stlac.x + tah.x + dech, sx = 1 - (stlac.x + tah.x) * 0.5 - dech * 0.4;
    const poloz = (c, x, y, a, b) => { c.setTransform(D, 0, 0, D, 0, 0); c.clearRect(0, 0, a, b); c.translate(w.x / 2 - x, h.x + skok.x - y); c.scale(sx, sy); c.translate(-w.x / 2, -h.x); };
    const barva = (c, a, b) => { const p = c.createLinearGradient(0, -oh.x, 0, oh.x * 0.7); p.addColorStop(0, a); p.addColorStop(1, b); return p; };
    if (videt[0]) {
      poloz(g, -O, -O, W + 2 * O, H + 2 * O); cesta();
      g.save(); g.clip(); g.imageSmoothingQuality = 'high'; g.drawImage(povrch, -PRES, -PRES, w.x + 2 * PRES, h.x + 2 * PRES); g.restore();
      velkeOci(g, tv, ox.x, oy.x, oh.x, barva(g, '#26292E', '#000'));
    }
    if (gt && videt[1]) { poloz(gt, ...okno); velkeOci(gt, tv, ox.x, oy.x, oh.x, barva(gt, '#2BD0FF', '#00B6EA')); }
  }
  function snimek(now) {
    raf = 0; if (!bezi) return;
    const dt = Math.min(0.04, Math.max(0.001, (now - (last && now - last < 200 ? last : now - 16)) / 1000)); last = now; cas += dt * 1000; zije += dt;
    const sc = scrollY, rych = pred === null ? 0 : (sc - pred) / dt; pred = sc;
    if (Math.abs(rych) > 90) naposled = now;
    tah.c = Math.abs(rych) > 9000 ? 0 : mez(rych * 0.00003, -0.04, 0.04); // při scrollu se setrvačností natáhne
    zij(now);
    hyb(w, 210, 21, dt); hyb(h, 210, 21, dt); hyb(ox, 190, 22, dt); hyb(oy, 190, 22, dt); hyb(oh, 190, 19, dt);
    hyb(skok, 260, 15, dt); hyb(stlac, 230, 11, dt); hyb(tah, 120, 10, dt); vlny(dt); tv.krok(dt);
    kresli(); raf = requestAnimationFrame(snimek);
  }
  const probud = () => { if (bezi && !raf && !document.hidden) raf = requestAnimationFrame(snimek); };
  document.addEventListener('visibilitychange', probud);
  tv.zavri(true, true);

  const me = {
    tv, vzbud, potom, koukni, napoveda: null,
    get spi() { return spi; },
    /** Velikost bubliny a kde v ní začíná text: { x, y } nebo null, když poslouchá. */
    rozmer({ sirka, vyska, roh, okraj, dpr, pod, hned }) {
      dpr = Math.min(dpr, Math.sqrt(3.9e6 / ((sirka + 2 * okraj) * (vyska + 2 * okraj)))); // přes celý monitor by plná ostrost stála vypadlé snímky
      const zmena = sirka !== W || vyska !== H || dpr !== D || okraj !== O;
      O = okraj; W = sirka; H = vyska; D = dpr; R = roh; maly = Math.max(9, roh * 0.24); text = pod;
      const velke = (p, a, b) => { p.width = Math.round(a * D); p.height = Math.round(b * D); p.style.width = `${a}px`; p.style.height = `${b}px`; };
      if (zmena) { osvetli(); velke(platno, W + 2 * O, H + 2 * O); }
      w.c = W; h.c = H; oci();
      if (gt) { const a = Math.round(oh.c * 9.6), b = Math.round(oh.c * 6); okno = [Math.round(ox.c - a / 2), Math.round(oy.c - b / 2), a, b]; velke(potme, a, b); potme.style.left = `${okno[0]}px`; potme.style.top = `${okno[1]}px`; }
      if (hned) for (const s of [w, h, ox, oy, oh]) { s.x = s.c; s.v = 0; }
      if (zmena || gt) kresli();
    },
    /** Náraz do okraje v místě x, y bubliny: síla v bodech za vteřinu a jak široký je. */
    uder(x, y, sila, sire) { for (let i = 0; i < N; i += 1) { const a = X[i] - x, b = Y[i] - y; v[i] -= sila * Math.exp(-(a * a + b * b) / (sire * sire)); } },
    zmackni(sila = 1) { stlac.v -= 1.5 * sila; },
    poskoc(sila = 1) { skok.v -= 260 * sila; stlac.v += 0.7 * sila; },
    kurzor(x, y) { const byl = vzbud(true); if (!plan.length || byl) kamKouka = [x, y]; },
    zapomen() { plan = []; },
    /** Co má cenu kreslit: tělo, oči potmě. Zakrytá vrstva se nekreslí. */
    ukaz(telo, tma) { videt = [telo, tma]; kresli(); },
    bez(ano) { if (bezi === ano) return; bezi = ano; if (ano) { last = 0; pred = null; probud(); } else { cancelAnimationFrame(raf); raf = 0; } },
  };
  return me;
}
