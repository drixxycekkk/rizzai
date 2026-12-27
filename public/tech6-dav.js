// Cena: lidé z tvého telefonu stojí ve studiu na leštěné podlaze. Kdo se urazil, stojí k tobě zády a jen občas mrkne přes rameno. Po odpovědi se otočí a usměje.
// Pět vpředu je zadarmo, dav za nimi je všechno ostatní. Stojí ve stejné perspektivě jako studio (podlaha, vzdálenost, zrcadlení), takže se při přejezdu kamery bližší hýbou rychleji a všichni se setrvačností nakloní.
// Kreslí je jedno průhledné plátno: každý člověk je jeden obdélník, tvar, světlo, stín, odraz i oči spočítá shader. Když je scéna pryč, nic se nekreslí.
import { tvar, pruzina, hyb } from './rozbor-oci.js';

const VERT = `#version 300 es
in vec2 a; in vec4 B, C, E0, E1, F, G, H;
uniform vec3 R;
out vec2 p; flat out vec4 b, c, e0, e1, f, g, h;
void main() {
  float s = min(B.z, B.w), n = abs(G.w) * (2. * B.w + 4.);
  p = mix(vec2(B.x - B.z - s * .7 - n, B.y - B.w - s * .5 - 2.), vec2(B.x + B.z + s * 1.1 + n, F.w + B.w * 1.15 + 2.), a);
  b = B; c = C; e0 = E0; e1 = E1; f = F; g = G; h = H;
  gl_Position = vec4(p.x / R.x * 2. - 1., 1. - (p.y - R.z) / R.y * 2., 0., 1.);
}`;
// b: střed a půlka rozměrů; c: velký a malý roh, na které straně je malý, vzdálenost v davu; f: víčka a výška podlahy; g: tvary levého oka a náklon; h: tvary pravého oka a viditelnost
const FRAG = `#version 300 es
precision highp float;
in vec2 p; flat in vec4 b, c, e0, e1, f, g, h;
uniform float D; out vec4 o;
float tvar(vec2 q) {
  q -= b.xy; float a = q.y > 0. && q.x * c.z > 0. ? c.y : c.x;
  vec2 k = abs(q) - b.zw + a, m = max(k, 0.) + 1e-3;
  return min(max(k.x, k.y), 0.) + pow(pow(m.x, 2.4) + pow(m.y, 2.4), 1. / 2.4) - a;
}
float kv(vec2 v) { return dot(v, v); }
float usek(vec2 q, vec2 a, vec2 z) { q -= a; z -= a; return length(q - z * clamp(dot(q, z) / dot(z, z), 0., 1.)); }
float oko(vec2 q, vec4 e, vec3 t, float s) {
  q -= e.xy; vec2 n = e.zw, k; float r = min(n.x, n.y), y = n.y, d; k = abs(q) - n + r;
  d = length(max(k, 0.)) + min(max(k.x, k.y), 0.) - r;
  if (abs(t.x) > .01) { float z = sign(t.x), ra = y * .8; vec2 a = vec2(abs(q.x) * (y * .52 / max(n.x, .3)), -(q.y * z - y * .42)), w = vec2(.93, .37); d = mix(d, (w.y * a.x > w.x * a.y ? length(a - w * ra) : abs(length(a) - ra)) - y * .19, min(1., abs(t.x))); }
  if (t.y > .01) { vec2 a = vec2(-s * q.x, abs(q.y)); d = mix(d, usek(a, vec2(y * .36, 0.), vec2(-y * .36, y * .5)) - n.x * .35, min(1., t.y)); }
  if (t.z > .01) { float v = y * 1.75; vec2 a = vec2(abs(q.x), .56 * v - q.y) / v; float z = a.x + a.y > 1. ? sqrt(kv(a - vec2(.25, .75))) - .3536 : sqrt(min(kv(a - vec2(0., 1.)), kv(a - .5 * max(a.x + a.y, 0.)))) * sign(a.x - a.y); d = mix(d, z * v, min(1., t.z)); }
  if (f.x + abs(f.y) > .01) { float z = y * (2. * f.x - 1.) - .5 - s * f.y * q.x; d = max(d, (z - q.y) / sqrt(1. + f.y * f.y)); }
  if (f.z > .01) d = max(d, q.y - y * (1. - 2. * f.z) - .5 - f.z * y * .7 * (q.x * q.x) / (n.x * n.x) + f.z * y * .35);
  return d;
}
void main() {
  float s = min(b.z, b.w), aa = .55 / D, pod = p.y - f.w; vec2 q = vec2(p.x + g.w * pod, p.y); // náklon: čím výš nad podlahou, tím víc uhne
  float d = tvar(q); vec4 v = vec4(0.);
  if (pod > -1.) { // odraz v podlaze: u paty ostrý, s hloubkou se rozplyne
    float r = aa + max(pod, 0.) * .17, k = (1. - smoothstep(-r, r, tvar(vec2(p.x - g.w * pod, f.w - pod)))) * .52 * pow(max(0., 1. - pod / (b.w * 1.1)), 1.7);
    v = vec4(vec3(.84, .96, 1.) * k, k);
  }
  // stín: u paty těsný a tažený od světla doprava, ve skoku slábne; kdo stojí vpředu, zastíní kousek těch za sebou
  float vz = max(0., f.w - b.y - b.w) / b.w; vec2 w = (p - vec2(b.x + b.z * .24, f.w - b.w * .03)) / vec2(b.z * (1.3 + vz), b.w * .27);
  float st = .66 * exp(-1.9 * dot(w, w)) / (1. + 3. * vz);
  if (pod < 0.) st = max(st, .34 * (1. - smoothstep(-.2 * s, .46 * s, tvar(q - vec2(.2, .1) * s))));
  st *= 1. - .35 * c.w; v = v * (1. - st) + vec4(vec3(0., .27, .41) * st, st);
  float vid = 1. - smoothstep(-aa, aa, d);
  if (vid > 0.) {
    vec2 n = vec2(dFdx(d), -dFdy(d)); n /= max(length(n), 1e-4);
    float li = dot(n, vec2(-.4, -.92)), t = clamp((q.y - b.y + b.w) / (2. * b.w) * .7 + (q.x - b.x + b.z) / (2. * b.z) * .3, 0., 1.);
    vec3 k = mix(vec3(1.), vec3(.86, .93, .965), smoothstep(.2, 1.05, t));
    k = mix(k, vec3(.50, .82, .95), min(.62, .56 * exp((q.y - b.y - b.w) / (s * .24)) + .2 * exp((q.x - b.x - b.z) / (s * .22)))); // u podlahy se do bílé odráží modrá
    k = mix(k, vec3(.58, .79, .88), .8 * smoothstep(-1.6, -.3, d) * max(-li, 0.));
    k = mix(k, vec3(.30, .80, .97), .46 * c.w); // kdo stojí dál, bere na sebe barvu studia
    for (int i = 0; i < 2; i++) {
      vec4 e = i == 0 ? e0 : e1; if (e.z < .25 || e.w < .3) continue;
      float z = oko(q, e, i == 0 ? g.xyz : h.xyz, i == 0 ? -1. : 1.), y = clamp((q.y - e.y) / e.w * .5 + .5, 0., 1.);
      k = mix(k, mix(vec3(.175, .185, .205), vec3(0.), smoothstep(0., .75, y)) + vec3(0., .20, .30) * c.w, 1. - smoothstep(-aa, aa, z));
    }
    v = mix(v, vec4(k, 1.), vid);
  }
  o = v * h.w;
}`;

const mez = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const PI = Math.PI;
const nahoda = (i, k = 1) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); }; // pořád stejný dav, i po změně okna
const N = 28; // čísel na jednoho člověka
const NALADY_DAVU = ['radost', 'klid', 'radost', 'radost', 'laska', 'klid', 'radost', 'klid', 'radost', 'nuda'];

/** kdo = pět lidí vpředu: { zle: výraz přes rameno, rad: výraz po odpovědi, tvar: [šířka, výška] } */
export function dav(platno, kdo) {
  const gl = platno.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  let prog, u, buf, ztraceno = false;
  const zaved = () => {
    prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
    ['a', 'B', 'C', 'E0', 'E1', 'F', 'G', 'H'].forEach((n, i) => gl.bindAttribLocation(prog, i, n));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog); u = { R: gl.getUniformLocation(prog, 'R'), D: gl.getUniformLocation(prog, 'D') };
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    for (let i = 0; i < 7; i += 1) { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, N * 4, i * 16); gl.vertexAttribDivisor(i + 1, 1); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
    return true;
  };
  if (!zaved()) return null;
  platno.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ztraceno = true; });
  platno.addEventListener('webglcontextrestored', () => { ztraceno = false; zaved(); probud(); });

  let W = 1, H = 1, D = 1, VH = 1, shora = 0, data = new Float32Array(N), raf = 0, last = 0, bezi = false, mx = 0, my = 0, mys = -1e9;
  const cam = { posun: 0, podlaha: 100, pred: 0, v: 0, vpravo: 1, vlevo: 1 };
  const clovek = (o) => ({ tv: tvar(), ot: pruzina(PI), vy: pruzina(0), na: pruzina(0), smir: 0, otocen: 0, vola: 0, kouka: 0, pohled: 0, strana: 1, x: 0, zem: 0, sw: 1, sh: 1, ...o });
  const pet = kdo.map((k, i) => clovek({ i, k, klic: 900 + i }));
  let vsichni = [], lidi = []; // lidi = dav za desetikorunou
  const E = new Float32Array(8), F = new Float32Array(8), G = new Float32Array(8);

  // ---------- kde kdo stojí ----------
  /** p = jak blízko ke kameře (násobek velikosti), x = místo na obrazovce, S = velikost při p = 1. dalsi = { od, kam, rady: [p, …] } nebo nic. */
  function rozestav({ vw, vh, od, kam, d, S, prvni, dalsi }) {
    W = vw; VH = vh; shora = od; H = kam - od; D = d; platno.width = Math.round(W * D); platno.height = Math.round(H * D);
    pet.forEach((c, i) => { const m = prvni[i]; c.je = !!m; if (!m) return; c.p = m.p; c.X = (m.x - vw / 2) / m.p; c.w = S * m.p * c.k.tvar[0]; c.h = S * m.p * c.k.tvar[1]; c.dal = 0; });
    const byl = new Map(lidi.map((c) => [c.klic, c])); lidi = [];
    if (dalsi) dalsi.rady.forEach((p, k) => {
      const r = S * p, krok = r * 1.1, m = Math.ceil((dalsi.kam - dalsi.od) / krok) + 1;
      for (let j = 0; j < m && lidi.length < 96; j += 1) {
        const q = k * 100 + j, x = dalsi.od + (j + (k % 2 ? 0.5 : 0) + 0.5) * krok + (nahoda(q) - 0.5) * r * 0.2; if (x - r * 0.4 > dalsi.kam) continue;
        const pp = p * (1 + (nahoda(q, 9) - 0.5) * 0.05), c = byl.get(q) || clovek({ klic: q, dav: true });
        c.je = true; c.p = pp; c.X = (x - vw / 2) / pp; c.w = r * lerp(0.86, 1.04, nahoda(q, 2)); c.h = r * lerp(0.84, 1.14, nahoda(q, 3)); c.dal = dalsi.rady.length > 1 ? (1 - k / (dalsi.rady.length - 1)) ** 1.3 : 0; lidi.push(c);
      }
    });
    vsichni = [...lidi, ...pet.filter((c) => c.je)].sort((a, b) => a.p - b.p);
    cam.vpravo = cam.vlevo = 1;
    for (const c of vsichni) { const x = vw / 2 + c.X * c.p; cam.vpravo = Math.max(cam.vpravo, (vw + c.w - x) / c.p); cam.vlevo = Math.max(cam.vlevo, (x + c.w) / c.p); }
    data = new Float32Array(N * Math.max(1, vsichni.length)); probud();
  }

  // ---------- co kdo dělá ----------
  function ohlednout(c, now, jak, kolik, doba) {
    c.kouka = 1; if (Math.cos(c.ot.x) < -0.9) { c.strana = nahoda(now % 997, c.klic) < 0.5 ? -1 : 1; c.ot.x = c.strana * PI; }
    c.ot.c = c.strana * kolik; c.tv.nalada(jak); c.tv.kouka(-c.strana * 0.55, 0); c.pohled = now + doba;
  }
  function chovej(c, now) {
    if (!c.smir || now < c.smir) { // zády; občas mrkne přes rameno, jestli už píšeš
      if (now < c.vola) { if (c.kouka !== 2) { ohlednout(c, now, c.k.zle, 0.86, c.vola - now + 200); c.kouka = 2; c.vy.v = -4; } return; }
      if (now > c.pohled) {
        if (c.kouka) { c.kouka = 0; c.ot.c = c.strana * PI; c.pohled = now + (c.dav ? 1800 + Math.random() * 9000 : 900 + Math.random() * 2600); } else if (!c.pohled) c.pohled = now + 300 + Math.random() * (c.dav ? 9000 : 2400); else ohlednout(c, now, c.dav ? 'nuda' : c.k.zle, 1.0, 560 + Math.random() * 520);
      }
      return;
    }
    if (!c.otocen) { // odpověď přišla: otočka, poskok a úsměv
      c.otocen = now; c.kouka = 0; if (Math.cos(c.ot.x) < -0.9) c.ot.x = (nahoda(c.klic, 11) < 0.5 ? -1 : 1) * PI; c.ot.c = 0; c.tv.kouka(0, 0); c.vy.v = -(c.dav ? 5.5 : 8); c.pohled = now + 1000; c.tv.nalada('sok');
    }
    if (c.tv.jaka === 'sok' && now > c.otocen + 280) c.tv.nalada(c.dav ? NALADY_DAVU[Math.floor(nahoda(c.klic, 5) * NALADY_DAVU.length)] : c.k.rad);
    if (now < mys + 1800) { // koukají za prstem nebo kurzorem
      const vx = mx - c.x, vy = my - (c.zem - c.h / 2), l = Math.hypot(vx, vy) || 1, s = Math.min(1, l / 70);
      c.tv.kouka(vx / l * s, vy / l * s); c.ot.c = mez(vx / (W * 0.4), -0.62, 0.62); c.pohled = now + 200 + nahoda(c.klic, 7) * 700;
    } else if (now > c.pohled) {
      const r = Math.random(); c.pohled = now + 900 + Math.random() * 2600;
      if (r < 0.5) { c.tv.kouka(0, 0); c.ot.c = 0; } else { const x = (Math.random() - 0.5) * 1.7; c.tv.kouka(x, (Math.random() - 0.5) * 0.9); c.ot.c = x * 0.34; }
      if (Math.random() < (c.dav ? 0.14 : 0.2)) c.vy.v = -3.6;
    }
  }
  function kresli(now) {
    if (now === last) return;
    const dt = Math.min(0.04, Math.max(0.001, (now - (last && now - last < 200 ? last : now - 16)) / 1000)); last = now;
    const v = (cam.posun - cam.pred) / dt; cam.pred = cam.posun; cam.v = Math.abs(v) > 20000 ? 0 : lerp(cam.v, v, 0.4); // skok odkazem z menu nikoho nenakloní
    let i = 0;
    for (const c of vsichni) {
      c.x = W / 2 + (c.X + cam.posun) * c.p; c.zem = VH / 2 + cam.podlaha * c.p;
      chovej(c, now);
      c.na.c = mez(-cam.v * c.p * 0.00021, -0.36, 0.36);
      hyb(c.ot, 130, 15.5, dt); hyb(c.vy, 190, 13, dt); hyb(c.na, 150 + 90 * nahoda(c.klic, 12), 7.5 + 2 * nahoda(c.klic, 13), dt); c.tv.krok(dt);
      if (c.x < -c.w * 1.6 || c.x > W + c.w * 1.6) continue;
      const co = Math.cos(c.ot.x), dech = Math.sin(now * 0.0021 + nahoda(c.klic, 14) * 6.28) * 0.011, zved = Math.min(0, c.vy.x) * c.h * 0.4, zmac = Math.max(0, c.vy.x) * 0.46; // vy: nahoru skok, dolů přikrčení
      const w = c.w * (1 + zmac * 0.6) * (1 - mez(-zved / c.h, 0, 0.3) * 0.3) * (0.88 + 0.12 * co * co), h = Math.max(1, c.h * (1 - zmac + dech)), cx = c.x, cy = c.zem + zved - h / 2;
      E.fill(0); c.tv.oci(cx, cy - h * 0.06, Math.min(c.w, c.h) * 0.182, E, F, G, 0);
      const R = w * 0.5; // oči jezdí po povrchu jako po válci, takže při otočce zmizí za hranou
      for (const k of [0, 4]) {
        const fi = Math.asin(mez((E[k] - cx) / R, -0.95, 0.95)), uh = fi + c.ot.x, cu = Math.cos(uh), s = cu <= 0.02 ? 0 : cu / Math.max(0.3, Math.cos(fi));
        E[k] = cx + Math.sin(uh) * R * 0.97; E[k + 2] *= Math.min(1.1, s); if (!s) E[k + 3] = 0;
      }
      const m = Math.min(w, h) / 2, roh = Math.min(m, Math.min(c.w, c.h) * 0.36), z = i * N, str = nahoda(c.klic, 4) < 0.5 ? -1 : 1;
      data[z] = cx; data[z + 1] = cy; data[z + 2] = w / 2; data[z + 3] = h / 2;
      data[z + 4] = roh; data[z + 5] = roh * lerp(1, 0.3, Math.abs(co)); data[z + 6] = co < 0 ? -str : str; data[z + 7] = c.dal; // zezadu je malý roh na druhé straně
      data.set(E, z + 8); data[z + 16] = F[0]; data[z + 17] = F[1]; data[z + 18] = F[2]; data[z + 19] = c.zem;
      data[z + 20] = G[0]; data[z + 21] = G[1]; data[z + 22] = G[2]; data[z + 23] = c.na.x; data[z + 24] = G[4]; data[z + 25] = G[5]; data[z + 26] = G[6]; data[z + 27] = 1;
      i += 1;
    }
    if (ztraceno) return;
    gl.viewport(0, 0, platno.width, platno.height); gl.clear(gl.COLOR_BUFFER_BIT);
    if (!i) return;
    gl.uniform3f(u.R, W, H, shora); gl.uniform1f(u.D, D);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, i * N), gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, i);
  }
  function snimek(now) { raf = 0; if (!bezi) return; kresli(now); raf = requestAnimationFrame(snimek); }
  function probud() { if (bezi && !raf && !document.hidden) raf = requestAnimationFrame(snimek); }
  document.addEventListener('visibilitychange', probud);

  return {
    rozestav, pet, kresli, cam,
    /** Zpátky na začátek: všichni jsou zase uražení. */
    zpet() { for (const c of [...lidi, ...pet]) { c.smir = c.otocen = c.kouka = c.pohled = c.vola = 0; c.ot.x = c.ot.c = PI; c.ot.v = c.vy.x = c.vy.v = 0; c.tv.nalada('klid'); } },
    /** Všichni jsou rovnou v klidu (bez animací). */
    hned() { const now = performance.now(); for (const c of [...lidi, ...pet]) { c.smir = 1; c.otocen = now - 999; c.ot.x = c.ot.c = 0; c.tv.nalada(c.dav ? 'klid' : c.k.rad); } },
    /** Člověk z pětice se ohlédne a něco ti píše. */
    zavolej(i, doba) { const c = pet[i]; if (c?.je && !c.smir) c.vola = performance.now() + doba; },
    /** Člověk z pětice dostal odpověď. */
    smir(i) { const c = pet[i]; if (!c?.je || c.smir) return false; c.smir = performance.now(); return true; },
    /** Dav se otočí ve vlně od místa x na obrazovce. */
    vlna(x = 0) { const now = performance.now(); for (const c of lidi) if (!c.smir) c.smir = now + Math.abs(c.x - x) / W * 760 + c.dal * 220 + nahoda(c.klic, 8) * 120; },
    get smireno() { return pet.every((c) => !c.je || c.smir); },
    get davSmiren() { return lidi.every((c) => c.smir); },
    /** Kdo je pod prstem (souřadnice obrazovky). */
    kde(x, y) { for (let k = vsichni.length - 1; k >= 0; k -= 1) { const c = vsichni[k]; if (Math.abs(x - c.x) < c.w / 2 + 4 && y < c.zem + 10 && y > c.zem - c.h - 8) return c; } return null; },
    poskoc(c) { c.vy.v = -6.5; c.tv.mrkni(true); },
    kurzor(x, y) { mx = x; my = y; mys = performance.now(); },
    bez(ano) { if (bezi === ano) return; bezi = ano; if (ano) { last = 0; probud(); } else { cancelAnimationFrame(raf); raf = 0; } },
  };
}
