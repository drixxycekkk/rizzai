// Dvě obří bubliny v modrém studiu: bílá je druhá strana, černá jsi ty. Kopie rozbor-scena.js pro náčrt úvodní stránky, umí navíc ránu do hran.
// Kreslí je jedno plátno ve WebGL (tvar, stín, světlo, prohnutá spára, oči a rekvizity k otázkám). Texty jsou obyčejné HTML nad ním,
// polohu jim dává onFrame a ta samá funkce vrátí, kde jsou zrovna oči a co se s bublinami děje.
// Hýbe se jen pružinami: každá hrana bubliny má svou, takže zatlačení, přestřelení i dojezd vyjdou samy. Když všechno stojí, nic se nekreslí.

const VERT = `#version 300 es
in vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 R;            // plátno v bodech
uniform float D;           // kolik pixelů má jeden bod
uniform vec4 L, P;         // střed a půlka rozměrů: bílá, černá
uniform vec4 rL, rP;       // rohy: vpravo dole, vpravo nahoře, vlevo dole, vlevo nahoře
uniform vec4 O;            // spára: prohnutí, kde leží, 0 = vodorovná / 1 = svislá, kam až prohnutí sahá
uniform vec2 S;            // spára: střed a půlka napříč
uniform vec4 E[4], F[4], G[4]; // oči: střed a půlka rozměrů, víčka, jiný tvar (viz rozbor-oci.js); první dvě patří bílé
uniform vec4 V;            // vření bílé a černé, kolik z bílé a černé zbývá vidět
uniform vec4 T[4];         // slzy: střed, velikost, jak je vidět
uniform vec4 J[5];         // vlajky: pata, výška, posun vlnění
uniform vec4 N;            // odkud se rozlévá světlo, kam už došlo, 1 = svítí se všude
uniform vec4 B;            // otvor pro tlačítko: střed a půlka rozměrů, vykrojený z obou bublin
uniform vec3 Q;            // lampa: posun doleva a doprava, jak moc bubliny dýchají, čas
out vec4 o;

// zaoblený obdélník s plynulým rohem jako u iPhonu
float tvar(vec2 p, vec4 b, vec4 r) {
  if (min(b.z, b.w) < 2.) return 1e3;
  p -= b.xy;
  r.xy = p.x > 0. ? r.xy : r.zw;
  float a = p.y > 0. ? r.x : r.y;
  vec2 q = abs(p) - b.zw + a, m = max(q, 0.) + 1e-3;
  return min(max(q.x, q.y), 0.) + pow(pow(m.x, 2.4) + pow(m.y, 2.4), 1. / 2.4) - a;
}
vec2 ohni(vec2 p) {
  float s = O.z < .5 ? p.y : p.x, k = ((O.z < .5 ? p.x : p.y) - S.x) / S.y, d = (s - O.y) / O.w;
  float b = O.x * max(0., 1. - k * k) * exp(-d * d);
  return O.z < .5 ? p - vec2(0., b) : p - vec2(b, 0.);
}
// vření: hrana bubliny bublá, čím dál od středu strany, tím míň
float vri(vec2 p, float k) { return k < .01 ? 0. : k * (sin(p.x * .062 + Q.z * 2.7) * sin(p.y * .055 - Q.z * 2.1) + .6 * sin((p.x + p.y) * .1 - Q.z * 4.3)) * 5.; }
float otvor(float d, vec2 p) { // rohy, kde se otvor potká se spárou, jsou zakulacené
  if (B.w < 1.) return d;
  vec2 q = vec2(max(abs(p.x - B.x) - B.z + B.w, 0.), p.y - B.y); float a = B.w - length(q), k = max(14. - abs(d - a), 0.) / 14.;
  return max(d, a) + k * k * 3.5;
}
float bL(vec2 p) { return otvor(tvar(p, L, rL) + vri(p, V.x), p); }
float bP(vec2 p) { return otvor(tvar(p, P, rP) + vri(p + 90., V.y), p); }
float stin(vec2 p, float a, float b) { return max(V.z * V.z * (1. - smoothstep(a, b, bL(p))), V.w * V.w * (1. - smoothstep(a, b, bP(p)))); } // zmizelá bublina ani nestíní
float usek(vec2 p, vec2 a, vec2 b) { p -= a; b -= a; return length(p - b * clamp(dot(p, b) / dot(b, b), 0., 1.)); }
float kv(vec2 v) { return dot(v, v); }

// jedno oko, s = −1 levé, 1 pravé
float oko(vec2 p, vec4 e, vec4 f, vec4 g, float s) {
  p -= e.xy;
  vec2 b = e.zw, q; float r = min(b.x, b.y), d; q = abs(p) - b + r;
  d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
  float h = b.y;
  if (abs(g.x) > .01) { // oblouk
    float k = sign(g.x), ra = h * .8; vec2 a = vec2(abs(p.x), -(p.y * k - h * .42)), c = vec2(.93, .37);
    d = mix(d, (c.y * a.x > c.x * a.y ? length(a - c * ra) : abs(length(a) - ra)) - b.x * .36, min(1., abs(g.x)));
  }
  if (g.y > .01) { vec2 a = vec2(-s * p.x, abs(p.y)); d = mix(d, usek(a, vec2(h * .36, 0.), vec2(-h * .36, h * .5)) - b.x * .35, min(1., g.y)); }
  if (g.z > .01) {
    float k = h * 1.75; vec2 a = vec2(abs(p.x), .56 * k - p.y) / k;
    float z = a.x + a.y > 1. ? sqrt(kv(a - vec2(.25, .75))) - .3536 : sqrt(min(kv(a - vec2(0., 1.)), kv(a - .5 * max(a.x + a.y, 0.)))) * sign(a.x - a.y);
    d = mix(d, z * k, min(1., g.z));
  }
  if (f.x + abs(f.y) > .01) { float y = h * (2. * f.x - 1.) - 1.5 - s * f.y * p.x; d = max(d, (y - p.y) / sqrt(1. + f.y * f.y)); }
  if (f.z > .01) d = max(d, p.y - h * (1. - 2. * f.z) - 1.5 - f.z * h * .7 * (p.x * p.x) / (b.x * b.x) + f.z * h * .35);
  return d;
}
float kapka(vec2 p, float r) { p = vec2(abs(p.x), -p.y); float h = 2.1 * r, q = .12 * r, b = (r - q) / h, a = sqrt(1. - b * b), k = dot(p, vec2(-b, a)); return k < 0. ? length(p) - r : k > a * h ? length(p - vec2(0., h)) - q : dot(p, vec2(a, b)) - r; }
float sum(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) - .5; }

void main() {
  vec2 p = vec2(gl_FragCoord.x, R.y * D - gl_FragCoord.y) / D, u = p / R, w = ohni(p);

  // místnost: světlo jde zleva shora, dole barva přesně navazuje na stránku
  vec3 modra = vec3(0., .761, .961), c = modra;
  vec2 l = (u - vec2(.24 + Q.x * .5, .06)) * vec2(1., 1.15), sm = vec2(12. - Q.x * 42., 30.);
  c = mix(c, vec3(.27, .86, 1.), .62 * exp(-4.2 * dot(l, l)));
  c = mix(c, vec3(0., .60, .82), .62 * smoothstep(.42, 1.25, length(l)));
  c = mix(c, modra, smoothstep(.84, 1., u.y));

  // stín bublin na stěně: daleký měkký a těsný u hrany
  float st = smoothstep(.0, .06, 1. - u.y);
  c = mix(c, vec3(0., .335, .50), st * .52 * stin(w - sm, -46., 58.));
  c = mix(c, vec3(0., .23, .37), .46 * stin(w - sm * .17, -5., 13.));

  float dl = bL(w), dp = bP(w), aa = .55 / D;
  float bila = V.z * (1. - smoothstep(-aa, aa, dl)), cerna = V.w * (1. - smoothstep(-aa, aa, dp));
  vec2 sv = normalize(vec2(-.40 + Q.x * 1.2, -.92));

  if (bila > 0.) { // bílá: k rohu od světla se zbarví odrazem modré stěny
    vec2 n = vec2(dFdx(dl), -dFdy(dl)); n /= max(length(n), 1e-4);
    float li = dot(n, sv), t = clamp((p.y - L.y + L.w) / (2. * L.w) * .72 + (p.x - L.x + L.z) / (2. * L.z) * .28, 0., 1.);
    vec3 f = mix(vec3(1.), vec3(.918, .957, .976), smoothstep(.25, 1.05, t));
    f = mix(f, vec3(.66, .87, .955), min(.42, .34 * exp((p.y - L.y - L.w) / 17.) + .16 * exp((p.x - L.x - L.z) / 17.)));
    f = mix(f, vec3(.60, .80, .89), .85 * smoothstep(-2.1, -.4, dl) * max(-li, 0.));
    c = mix(c, f, bila);
  }
  if (cerna > 0.) { // černá: nahoře se v ní drží světlo, hrana má slabý odlesk
    vec2 n = vec2(dFdx(dp), -dFdy(dp)); n /= max(length(n), 1e-4);
    float li = dot(n, sv), t = clamp((p.y - P.y + P.w) / (2. * P.w) * .72 + (p.x - P.x + P.z) / (2. * P.z) * .28, 0., 1.);
    vec3 f = mix(vec3(.098, .106, .122), vec3(.035, .038, .046), smoothstep(0., .72, t));
    f += vec3(.30, .335, .375) * smoothstep(-1.9, -.5, dp) * max(li, 0.);
    f += vec3(0., .055, .078) * min(1.2, exp((p.y - P.y - P.w) / 15.) + .45 * exp((p.x - P.x - P.z) / 15.));
    c = mix(c, f, cerna);
  }
  for (int i = 0; i < 5; i++) { // červené vlajky zapíchnuté do bubliny
    if (J[i].z < 1. || abs(p.x - J[i].x) > J[i].z || p.y > J[i].y + 3. || p.y < J[i].y - J[i].z * 1.2) continue;
    float h = J[i].z; vec2 a = p - J[i].xy; float k = clamp(a.x / (h * .74), 0., 1.), f = k * 5.4 - Q.z * 5.2 + J[i].w;
    float y = a.y + h - sin(f) * k * h * .055, z = max(max(-a.x, a.x - h * .74 - cos(f) * h * .012), max(-y, y - h * .47));
    c = mix(c, vec3(1., .20, .16) * (.86 + .20 * cos(f + .7) * min(1., k * 2.2)), 1. - smoothstep(-aa, aa, z));
    float t = length(vec2(a.x, a.y - clamp(a.y, -h, 0.))) - h * .026;
    c = mix(c, mix(vec3(.93, .95, .97), vec3(.55, .60, .66), smoothstep(-h * .02, h * .02, a.x)), 1. - smoothstep(-aa, aa, t));
  }
  float svetlo = N.w > .5 ? 1. : 1. - smoothstep(N.z - 70., N.z, length(p - N.xy));
  if (svetlo < 1.) c = mix(vec3(.006, .009, .013) + c * .012, c, svetlo);
  for (int i = 0; i < 4; i++) {
    vec4 e = E[i]; float m = max(e.z, e.w) * 1.9 + 3.;
    if (e.w > .4 && abs(w.x - e.x) < m && abs(w.y - e.y) < m) {
      bool b = i < 2; float d = oko(w, e, F[i], G[i], i % 2 == 0 ? -1. : 1.), v = clamp((w.y - e.y) / e.w * .5 + .5, 0., 1.), vid = b ? V.z : V.w;
      vec3 f = b ? mix(vec3(1.), mix(vec3(.175, .185, .205), vec3(.0), smoothstep(0., .75, v)), svetlo) : mix(vec3(1.), vec3(.86, .925, .955), smoothstep(.35, 1., v));
      c = mix(c, c * (b ? .9 : .4), vid * svetlo * .5 * (1. - smoothstep(0., 5., d)));
      c = mix(c, f, vid * (1. - smoothstep(-aa, aa, d)));
    }
    if (T[i].w > .01 && length(w - T[i].xy) < T[i].z * 3.6) {
      float t = T[i].z, d = kapka(w - T[i].xy, t); vec2 a = (w - T[i].xy) / t;
      vec3 f = mix(vec3(.30, .87, 1.), vec3(0., .66, .88), smoothstep(-1.2, 1., a.y)); f = mix(f, vec3(1.), .9 * (1. - smoothstep(.16, .26, length(a - vec2(-.36, .02)))));
      c = mix(c, f, T[i].w * (1. - smoothstep(-aa, aa, d)));
    }
  }
  o = vec4(c + sum(gl_FragCoord.xy) / 255., 1.);
}`;

const HRANY = ['l', 't', 'r', 'b'];
const pruzina = (x = 0) => ({ x, v: 0, c: x });

/** onFrame dostane před každým nakreslením skutečné hrany obou bublin v bodech plátna: { L: { l, t, r, b }, P: { … }, ohyb, osa } a dobu od minula. Ohyb je, o kolik je
    spára uprostřed vyboulená. Vrátí, co je na bublinách živého: { E, F, G, V, T, J, N, B, lampa, dech, cas }. */
export function scena(canvas, onFrame) {
  const L = Object.fromEntries(HRANY.map((h) => [h, pruzina()]));
  const P = Object.fromEntries(HRANY.map((h) => [h, pruzina()]));
  const ohyb = pruzina();
  const navic = [];                   // odchylky, které se hýbou se scénou (velikost a výška jmen)
  let k = 190; let b = 20;            // tuhost a tlumení
  let w = 0; let h = 0; let d = 1;
  let osa = 0; let spara = false;     // jestli se bubliny dotýkají, a jak spára leží
  let run = 0; let last = 0; let tik = null; let minule = 0; let ztraceno = false; let zmena = false;
  let ostrost = 1;                    // na pomalém telefonu se kreslí o něco hruběji
  const mereni = { t: [], bylo: 0, vynech: 20, drzi: false };

  // ---------- kreslení ----------
  let kresli = null;
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  const zaved = () => {
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(prog, 0, 'a');
    gl.vertexAttribPointer(gl.getAttribLocation(prog, 'a'), 2, gl.FLOAT, false, 0, 0);
    const u = Object.fromEntries(['R', 'D', 'L', 'P', 'rL', 'rP', 'O', 'S', 'E', 'F', 'G', 'V', 'T', 'J', 'N', 'B', 'Q'].map((n) => [n, gl.getUniformLocation(prog, n)]));
    return (a, c, x) => {
      const box = (q, d = 0) => { const bw = (q.r - q.l) / 2; const bh = (q.b - q.t) / 2; return [(q.l + q.r) / 2, (q.t + q.b) / 2, bw > 4 ? bw + d : 0, bh > 4 ? bh + d : 0]; };
      const roh = (x, tail) => { const m = Math.min(x.r - x.l, x.b - x.t) / 2; const big = Math.min(m, rohy.velky); const small = Math.min(m, rohy.maly); return tail === 'L' ? [big, big, small, big] : [small, big, big, big]; };
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(u.R, w, h); gl.uniform1f(u.D, d);
      gl.uniform4fv(u.L, box(a, x.dech[0])); gl.uniform4fv(u.P, box(c, x.dech[1]));
      for (const q of ['E', 'F', 'G', 'V', 'T', 'J', 'N', 'B']) gl.uniform4fv(u[q], x[q]);
      gl.uniform3f(u.Q, x.lampa, 0, x.cas);
      gl.uniform4fv(u.rL, roh(a, 'L')); gl.uniform4fv(u.rP, roh(c, 'P'));
      const [s0, s1, kde] = osa ? [Math.min(a.t, c.t), Math.max(a.b, c.b), (a.r + c.l) / 2] : [Math.min(a.l, c.l), Math.max(a.r, c.r), (a.b + c.t) / 2];
      gl.uniform4f(u.O, spara ? ohyb.x + x.tuk : 0, kde, osa, Math.max(60, (osa ? w : h) * 0.16));
      gl.uniform2f(u.S, (s0 + s1) / 2, Math.max(1, (s1 - s0) / 2));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  };
  const rohy = { velky: 44, maly: 12, mezera: 0 };
  if (gl) {
    kresli = zaved();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ztraceno = true; });
    canvas.addEventListener('webglcontextrestored', () => { ztraceno = false; kresli = zaved(); probud(); });
  }
  if (!kresli) { // bez WebGL aspoň ploché tvary
    const g = canvas.getContext('2d');
    kresli = g ? (a, c, x) => {
      g.setTransform(d, 0, 0, d, 0, 0);
      g.fillStyle = '#00C2F5'; g.fillRect(0, 0, w, h);
      for (const [q, color, tail] of [[a, '#fff', 3], [c, '#0B0C0E', 2]]) {
        const [bw, bh] = [q.r - q.l, q.b - q.t]; if (bw < 4 || bh < 4) continue;
        const m = Math.min(bw, bh) / 2; const r = [0, 1, 2, 3].map((i) => Math.min(m, i === tail ? rohy.maly : rohy.velky));
        g.fillStyle = color; g.beginPath(); g.roundRect(q.l, q.t, bw, bh, r); g.fill();
      }
      for (let i = 0; i < 4; i += 1) { const [ex, ey, ew, eh] = x.E.slice(i * 4, i * 4 + 4); if (eh < 1) continue; g.fillStyle = i < 2 ? '#000' : '#fff'; g.beginPath(); g.roundRect(ex - ew, ey - eh, ew * 2, eh * 2, Math.min(ew, eh)); g.fill(); }
    } : () => {};
  }

  // ---------- pohyb ----------
  const hrany = (x) => ({ l: x.l.x, t: x.t.x, r: x.r.x, b: x.b.x });
  const stoji = (s) => Math.abs(s.v) < 1.2 && Math.abs(s.x - s.c) < 0.08;
  const vse = [...HRANY.map((q) => L[q]), ...HRANY.map((q) => P[q])];
  const klid = () => vse.every(stoji) && navic.every(stoji) && Math.abs(ohyb.x) < 0.05 && Math.abs(ohyb.v) < 1;
  function nakresli() {
    const a = hrany(L); const c = hrany(P); const now = performance.now();
    const x = onFrame({ L: a, P: c, ohyb: spara ? ohyb.x : 0, osa }, Math.min(0.05, (now - (minule || now)) / 1000)); minule = now;
    if (w && !ztraceno) kresli(a, c, x);
  }
  /** Když snímky nestíhají, ubere se ostrost. Nepomůže-li to, brzdí něco jiného (třeba úsporný režim) a ostrost se vrátí. */
  function hlidej(ms) {
    if (mereni.drzi || ms > 100) return;
    if (mereni.vynech) { mereni.vynech -= 1; return; }
    if (mereni.t.push(ms) < 40) return;
    const mid = mereni.t.sort((x, y) => x - y)[20];
    mereni.t = []; mereni.vynech = 8;
    if (mereni.bylo && mid > mereni.bylo * 0.88) { ostrost /= 0.8; mereni.bylo = 0; mereni.drzi = true; platno(); return; }
    mereni.bylo = 0;
    if (mid > 19.5 && ostrost > 0.55) { ostrost *= 0.8; mereni.bylo = mid; platno(); }
  }
  let zaklad = 1;
  function platno() { d = zaklad * ostrost; canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); zmena = true; }
  function smycka(now) {
    run = 0;
    if (last) hlidej(now - last);
    const dt = Math.min(0.05, (now - (last || now - 16)) / 1000);
    last = now;
    const dal = tik?.(now) === true;
    const n = Math.max(1, Math.ceil(dt * 240));
    const h1 = dt / n;
    for (let i = 0; i < n; i += 1) {
      for (const s of vse) { s.v += (-k * (s.x - s.c) - b * s.v) * h1; s.x += s.v * h1; }
      for (const s of navic) { s.v += (-520 * (s.x - s.c) - 44 * s.v) * h1; s.x += s.v * h1; }
      if (rohy.mezera) { // srážka: bubliny do sebe nevjedou, zastaví se o sebe a kousek odskočí
        const [a, c] = osa ? [L.r, P.l] : [L.b, P.t]; const o = a.x + rohy.mezera - c.x;
        if (o > 0.02) { a.x -= o / 2; c.x += o / 2; const v = (a.v + c.v) / 2; const r = Math.max(0, a.v - c.v) * 0.16; a.v = v - r; c.v = v + r; }
      }
      // spára se prohýbá podle toho, jak rychle ji zrovna někdo tlačí
      const tlak = spara ? (osa ? (L.r.v + P.l.v) : (L.b.v + P.t.v)) / 2 : 0;
      const kam = Math.max(-1, Math.min(1, tlak / 900)) * (osa ? w : h) * 0.036;
      ohyb.v += (-330 * (ohyb.x - kam) - 19 * ohyb.v) * h1; ohyb.x += ohyb.v * h1;
    }
    const hotovo = klid();
    if (hotovo) { for (const s of [...vse, ...navic]) { s.x = s.c; s.v = 0; } ohyb.x = 0; ohyb.v = 0; }
    if (dal || !hotovo || zmena || hybe) nakresli();
    zmena = false; hybe = !hotovo;
    if (dal || !hotovo || !klid()) run = requestAnimationFrame(smycka); else last = 0;
  }
  let hybe = false;
  function probud() { zmena = true; if (!run && w) { last = 0; run = requestAnimationFrame(smycka); } }

  return {
    rohy,
    velikost(width, height, ratio) {
      if (width === w && height === h && ratio === zaklad) return;
      w = width; h = height; zaklad = ratio;
      platno(); probud();
    },
    /** Kam se mají hrany dostat. kde = { L: {l,t,r,b}, P: {…} }, dotek = bubliny se o sebe opírají, svisla = spára je svislá. */
    cil(kde, { dotek = false, svisla = false, hned = false, pruznost = null } = {}) {
      spara = dotek; osa = svisla ? 1 : 0;
      if (pruznost) [k, b] = pruznost;
      for (const [s, x] of [[L, kde.L], [P, kde.P]]) for (const q of HRANY) { s[q].c = x[q]; if (hned) { s[q].x = x[q]; s[q].v = 0; } }
      probud();
      if (hned && w) { nakresli(); zmena = false; } // při tažení prstem musí být na místě hned, ne až v příštím snímku
    },
    /** Odchylka na tuhé pružině: vrací se k nule. Kdo do ní dá skok, tomu ho vyhladí (jména, když se změní text nebo rozložení). */
    hodnota() { const s = pruzina(); navic.push(s); return s; },
    /** Rána do jednotlivých hran: { L: { b: 300 }, P: { t: 300 } }, rychlost v bodech za vteřinu. */
    rana(o) { for (const [s, x] of [[L, o.L], [P, o.P]]) for (const q in x) s[q].v += x[q]; probud(); },
    /** Strčení do spáry: rychlost v bodech za vteřinu, kladná tlačí bílá. */
    strc(v) { const [a, c] = osa ? [L.r, P.l] : [L.b, P.t]; a.v += v; c.v += v; probud(); },
    /** Volá se před každým krokem; dokud vrací true, scéna běží. */
    tik(f) { tik = f; if (f) probud(); },
    get hrany() { return { L: hrany(L), P: hrany(P) }; },
    prekresli: probud,
    nakresli,
  };
}
