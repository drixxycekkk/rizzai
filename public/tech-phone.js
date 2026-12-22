// blynkr /tech – 3D iPhone kreslený přímo ve WebGL, bez knihoven.
// Tělo, tlačítka, sklo a stín kreslí tenhle soubor. Displej je obyčejné HTML pod sklem (texty zůstanou ostré a živé),
// a aby na sebe přesně seděly, vrací render() i matici pro CSS transform displeje.
// Jednotky: body iOS (displej 402 × 874 jako iPhone 16 Pro). Osy jako v CSS: x doprava, y dolů, z k divákovi.

export const SCREEN = { w: 402, h: 874, r: 62 };
const BORDER = 14;                                   // od displeje k okraji těla (černý rámeček + kov)
const W = SCREEN.w + 2 * BORDER, H = SCREEN.h + 2 * BORDER, D = 50;
const EDGE = 6;                                      // zaoblení hrany kovového rámu
export const BODY = { w: W, h: H, d: D };
export const ACTION = { x: -W / 2, y: -H / 2 + 190, z: 0 }; // střed akčního tlačítka

// ---------- tvar ----------
// obrys těla: rovné strany a plynulé (ne kruhové) rohy jako u iPhonu
function outline(w, h, a = 91, n = 2.5, steps = 22) {
  const pts = [];
  const corner = (cx, cy, from) => {
    for (let i = 0; i <= steps; i++) {
      const t = from + (Math.PI / 2) * (i / steps);
      const c = Math.cos(t), s = Math.sin(t);
      const x = Math.sign(c) * Math.abs(c) ** (2 / n), y = Math.sign(s) * Math.abs(s) ** (2 / n);
      let nx = Math.sign(c) * Math.abs(x) ** (n - 1), ny = Math.sign(s) * Math.abs(y) ** (n - 1);
      const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      pts.push([cx + x * a, cy + y * a, nx, ny]);
    }
  };
  corner(w / 2 - a, h / 2 - a, 0);
  corner(-w / 2 + a, h / 2 - a, Math.PI / 2);
  corner(-w / 2 + a, -h / 2 + a, Math.PI);
  corner(w / 2 - a, -h / 2 + a, Math.PI * 1.5);
  return pts;
}

function build() {
  const v = [], idx = []; // poloha 3, normála 3, materiál 1
  const put = (p, n, m) => { v.push(p[0], p[1], p[2], n[0], n[1], n[2], m); return v.length / 7 - 1; };
  const strip = (rings) => { // pás mezi sousedními prstenci
    for (let r = 0; r + 1 < rings.length; r++) {
      const A = rings[r], B = rings[r + 1];
      for (let i = 0; i < A.length; i++) { const j = (i + 1) % A.length; idx.push(A[i], B[i], A[j], A[j], B[i], B[j]); }
    }
  };
  const fan = (ring, center) => { for (let i = 0; i < ring.length; i++) idx.push(center, ring[i], ring[(i + 1) % ring.length]); };

  // kovový rám: profil od přední hrany přes rovný bok k zadní
  const out = outline(W, H);
  const prof = [];
  for (let j = 0; j <= 8; j++) { const f = (Math.PI / 2) * (1 - j / 8); prof.push([EDGE * (1 - Math.cos(f)), D / 2 - EDGE * (1 - Math.sin(f)), Math.cos(f), Math.sin(f)]); }
  for (let j = 1; j < 6; j++) prof.push([0, (D / 2 - EDGE) * (1 - (2 * j) / 6), 1, 0]);
  for (let j = 0; j <= 8; j++) { const f = (Math.PI / 2) * (j / 8); prof.push([EDGE * (1 - Math.cos(f)), -D / 2 + EDGE * (1 - Math.sin(f)), Math.cos(f), -Math.sin(f)]); }
  strip(prof.map(([inset, z, no, nz]) => out.map(([x, y, nx, ny]) => put([x - nx * inset, y - ny * inset, z], [nx * no, ny * no, nz], 0))));

  // přední sklo a záda
  const face = (z, nz, m, inset) => fan(out.map(([x, y, nx, ny]) => put([x - nx * inset, y - ny * inset, z], [0, 0, nz], m)), put([0, 0, z], [0, 0, nz], m));
  face(-D / 2, -1, 4, EDGE);
  const glass = { from: idx.length };
  face(D / 2 + 0.05, 1, 1, EDGE - 0.4);
  glass.count = idx.length - glass.from;

  // tlačítka: pilulky vystouplé z boku, kolem nich tmavá spára
  const button = (side, yc, len, width, high, mat) => {
    const b = 1.5, r = width / 2, S = 14, ring = [];
    for (const [cy, from] of [[len / 2 - r, 0], [-len / 2 + r, Math.PI]]) {
      for (let i = 0; i <= S; i++) { const t = from + Math.PI * (i / S); ring.push([cy + Math.sin(t) * 0 + 0, 0, 0, 0, t, cy]); }
    }
    const pill = (grow) => ring.map(([, , , , t, cy]) => { const c = Math.cos(t - Math.PI / 2), s = Math.sin(t - Math.PI / 2); return [cy + c * (r - grow), s * (r - grow), c, s]; });
    const at = (grow, x, nx, no, m) => pill(grow).map(([y, z, ny, nz]) => put([side * (W / 2 + x), yc + y, z], [side * nx, ny * no, nz * no], m));
    fan(at(-1.5, 0.12, 1, 0, 3), put([side * (W / 2 + 0.12), yc, 0], [side, 0, 0], 3));
    const rings = [at(0, -3, 0, 1, mat), at(0, high - b, 0, 1, mat)];
    for (let j = 1; j <= 5; j++) { const f = (Math.PI / 2) * (j / 5); rings.push(at(b * (1 - Math.cos(f)), high - b + b * Math.sin(f), Math.sin(f), Math.cos(f), mat)); }
    strip(rings);
    fan(at(b, high, 1, 0, mat), put([side * (W / 2 + high), yc, 0], [side, 0, 0], mat));
  };
  const solid2 = idx.length;
  button(-1, ACTION.y, 44, 20, 3.2, 5);
  button(-1, -H / 2 + 268, 66, 20, 3.2, 2);
  button(-1, -H / 2 + 348, 66, 20, 3.2, 2);
  button(1, -H / 2 + 304, 104, 20, 3.2, 2);
  return { v: new Float32Array(v), i: new Uint16Array(idx), glass, solid2 };
}

// ---------- shadery ----------
const VS = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in float aM;
uniform mat3 uR; uniform vec3 uT; uniform float uK, uF, uPress; uniform vec2 uHalf;
out vec3 vW, vN, vP; flat out int vM;
void main(){
  vec3 q = aP; if (aM > 4.5) q.x += uPress;
  vec3 w = uR * q * uK + uT;
  float d = uF - w.z, n = 40.0, f = 12000.0;
  gl_Position = vec4(w.x / uHalf.x, -w.y / uHalf.y, ((f + n) / (f - n) * d - 2.0 * f * n / (f - n)) / uF, d / uF);
  vW = w; vN = uR * aN; vP = q; vM = int(aM + 0.5);
}`;

const FS = `#version 300 es
precision highp float;
in vec3 vW, vN, vP; flat in int vM;
uniform float uF, uNight, uSheen; uniform vec2 uLook;
out vec4 o;

float rect(vec2 p, vec2 h, float s){ vec2 q = smoothstep(h + s, h - s, abs(p)); return q.x * q.y; }
// měkké světlo ve studiu: obdélník ve směru n, šířka a výška h, neostrost s
float soft(vec3 r, vec3 n, vec2 h, float s){
  n = normalize(n); float t = dot(r, n); if (t <= 0.02) return 0.0;
  vec3 u = normalize(cross(vec3(0.0, 1.0, 0.001), n)), v = cross(n, u);
  return rect(vec2(dot(r, u), dot(r, v)) / t, h, s);
}
// co se v kovu a skle odráží: modrá stěna za telefonem, tma za kamerou a čtyři světla
vec3 env(vec3 r, float s){
  vec3 wall = mix(vec3(0.0, 0.20, 0.34), vec3(0.03, 0.60, 0.98), smoothstep(-0.75, 0.55, r.y));
  wall = mix(wall, vec3(0.012, 0.016, 0.022), uNight);
  vec3 room = mix(vec3(0.004, 0.006, 0.009), vec3(0.035, 0.05, 0.065), smoothstep(-0.5, 0.9, r.y));
  vec3 c = mix(room, wall, smoothstep(0.35, -0.35, r.z));
  c += vec3(1.0, 1.0, 1.0) * 2.7 * soft(r, vec3(0.0, 1.0, 0.35), vec2(1.3, 0.55), 0.12 + s);
  c += vec3(0.93, 0.98, 1.0) * 4.2 * soft(r, vec3(-0.94, 0.12, 0.62), vec2(0.13, 1.5), 0.05 + s);
  c += vec3(0.93, 0.98, 1.0) * 2.4 * soft(r, vec3(0.95, 0.10, 0.30), vec2(0.20, 1.3), 0.06 + s);
  c += vec3(0.80, 0.93, 1.0) * 0.5 * soft(r, vec3(-0.35, 0.25, 1.0), vec2(0.30, 0.9), 0.05 + s);
  return c;
}
float hash(float x){ return fract(sin(x * 91.17) * 43758.5453); }
vec3 tone(vec3 c){ c = 1.0 - exp(-c * 1.25); return pow(c, vec3(1.0 / 2.2)); }
float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }

void main(){
  vec3 n = normalize(vN) * vec3(1.0, -1.0, 1.0);
  vec3 v = normalize(vec3(0.0, 0.0, uF) - vW) * vec3(1.0, -1.0, 1.0);
  float nv = clamp(dot(n, v), 0.0, 1.0), fr = pow(1.0 - nv, 5.0);

  if (vM == 1) { // sklo: kolem displeje černé, nad displejem jen odlesk
    vec3 r = reflect(-v, n);
    float d = box(vP.xy, vec2(${SCREEN.w / 2}.0, ${SCREEN.h / 2}.0), ${SCREEN.r}.0), aa = fwidth(d);
    float ring = smoothstep(-aa, aa, d);
    vec3 e = env(r, 0.03) * (0.045 + 0.9 * fr);
    vec3 black = tone(vec3(0.0015) + e * 0.7);
    vec3 sheen = tone(e * uSheen) * (0.35 + 0.65 * fr);
    o = vec4(mix(sheen, black, ring), ring);
    return;
  }
  if (vM == 3) { o = vec4(vec3(0.012, 0.014, 0.018), 1.0); return; }

  float edge = abs(n.z);
  vec3 c = vec3(0.0);
  if (vM == 4) { // záda: matné sklo
    vec3 r = reflect(-v, n);
    c = vec3(0.018, 0.021, 0.026) * (0.6 + 1.6 * max(n.y * 0.5 + 0.5, 0.0)) + env(r, 0.35) * (0.05 + 0.6 * fr);
  } else { // kartáčovaný titan: odraz rozmazaný napříč bokem
    vec3 f0 = vec3(0.40, 0.41, 0.43); vec3 acc = vec3(0.0);
    for (int i = 0; i < 5; i++) {
      float k = (float(i) - 2.0) * 0.075;
      vec3 m = normalize(n + vec3(0.0, k * 0.35, k) * (1.0 - edge * 0.5));
      acc += env(reflect(-v, m), 0.10);
    }
    acc /= 5.0;
    float line = mix(hash(floor(vP.z * 9.0)), hash(floor(vP.z * 23.0) + 7.0), 0.5);
    c = acc * mix(f0, vec3(1.0), fr) * (0.93 + 0.12 * line * (1.0 - edge)) + vec3(0.006, 0.007, 0.009);
    // proužky antén
    float ax = abs(vP.x) > ${W / 2 - 8}.0 ? abs(abs(vP.y) - ${H / 2 - 104}.0) : (abs(vP.y) > ${H / 2 - 8}.0 ? abs(abs(vP.x) - ${W / 2 - 104}.0) : 99.0);
    if (vM == 0) c = mix(c * 0.45 + vec3(0.02), c, smoothstep(1.9, 2.5, ax));
    if (vM == 5 || vM == 2) c *= 1.12;
  }
  o = vec4(tone(c), 1.0);
}`;

// stín na stěně za telefonem: zaoblený obdélník s měkkým okrajem, dva za sebou (široký a těsný)
const SVS = `#version 300 es
const vec2 q[4] = vec2[4](vec2(-1,-1), vec2(1,-1), vec2(-1,1), vec2(1,1));
uniform vec2 uC, uB, uHalf; uniform float uZ, uBlur; out vec2 p;
void main(){ vec2 e = q[gl_VertexID] * (uB + uBlur * 2.2); float c = cos(uZ), s = sin(uZ); p = e;
  vec2 w = uC + vec2(e.x * c - e.y * s, e.x * s + e.y * c); gl_Position = vec4(w.x / uHalf.x, -w.y / uHalf.y, 0.999, 1.0); }`;
const SFS = `#version 300 es
precision highp float; in vec2 p; uniform vec2 uB; uniform float uBlur, uR, uA; uniform vec3 uCol; out vec4 o;
float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){ float d = box(p, uB, min(uR, min(uB.x, uB.y))) / uBlur; float a = uA * exp(-pow(max(d + 1.0, 0.0), 2.0) * 0.62);
  a += (h(gl_FragCoord.xy) - 0.5) / 255.0; a = max(a, 0.0); o = vec4(uCol * a, a); }`;

// ---------- matice ----------
// otočení: nejdřív kolem svislé osy telefonu, pak náklon, nakonec natočení v ploše
export function rotation(rx, ry, rz) {
  const [a, b] = [Math.cos(rx), Math.sin(rx)], [c, d] = [Math.cos(ry), Math.sin(ry)], [e, f] = [Math.cos(rz), Math.sin(rz)];
  // Rx * Ry
  const m = [c, 0, d, b * d, a, -b * c, -a * d, b, a * c];
  // Rz * (Rx * Ry), po řádcích
  return [e * m[0] - f * m[3], e * m[1] - f * m[4], e * m[2] - f * m[5], f * m[0] + e * m[3], f * m[1] + e * m[4], f * m[2] + e * m[5], m[6], m[7], m[8]];
}

/** Kam na obrazovce padne bod telefonu (v bodech iOS od středu telefonu). */
export function project(s, p, vw, vh) {
  const R = rotation(s.rx, s.ry, s.rz);
  const x = (R[0] * p.x + R[1] * p.y + R[2] * p.z) * s.k + s.x, y = (R[3] * p.x + R[4] * p.y + R[5] * p.z) * s.k + s.y, z = (R[6] * p.x + R[7] * p.y + R[8] * p.z) * s.k + (s.z || 0);
  const w = s.f / (s.f - z);
  return [vw / 2 + x * w, vh / 2 + y * w, w];
}

/** CSS matice pro displej (prvek 402 × 874 v levém horním rohu, transform-origin 0 0). */
export function screenMatrix(s, vw, vh) {
  const R = rotation(s.rx, s.ry, s.rz), k = s.k, z0 = D / 2;
  const [ox, oy] = [-SCREEN.w / 2, -SCREEN.h / 2];
  // poloha v prostoru = k * R * (p + o) + T
  const tx = k * (R[0] * ox + R[1] * oy + R[2] * z0) + s.x, ty = k * (R[3] * ox + R[4] * oy + R[5] * z0) + s.y, tz = k * (R[6] * ox + R[7] * oy + R[8] * z0) + (s.z || 0);
  const cx = vw / 2, cy = vh / 2, q = -1 / s.f;
  const col = (x, y, z, w) => { const h = w + q * z; return [x + cx * h, y + cy * h, z, h]; };
  const m = [col(k * R[0], k * R[3], k * R[6], 0), col(k * R[1], k * R[4], k * R[7], 0), col(k * R[2], k * R[5], k * R[8], 0), col(tx, ty, tz, 1)];
  return `matrix3d(${m.flat().map((n) => +n.toFixed(6)).join(',')})`;
}

// ---------- kreslení ----------
export function createPhone(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  if (!gl) return null;
  const compile = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  let main, shade, mesh, vao, empty;
  const init = () => {
    main = compile(VS, FS); shade = compile(SVS, SFS); mesh = mesh || build();
    vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, mesh.v, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.i, gl.STATIC_DRAW);
    [[0, 3, 0], [1, 3, 12], [2, 1, 24]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 28, o); });
    empty = gl.createVertexArray();
    gl.bindVertexArray(null);
  };
  try { init(); } catch (e) { console.warn('3D telefon:', e.message); return null; }
  let lost = false;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; init(); });

  let vw = 1, vh = 1;
  return {
    resize(w, h, dpr) {
      vw = w; vh = h;
      const k = Math.min(dpr, Math.sqrt(5.2e6 / (w * h)), 2.5); // velké obrazovky: strop na počet bodů
      const pw = Math.round(w * k), ph = Math.round(h * k);
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    },
    clear() { if (!lost) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } },
    /** s = { x, y, z, k, rx, ry, rz, f, press, night, sheen, shadow } */
    render(s) {
      if (lost) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const half = [vw / 2, vh / 2];
      // stín
      if (s.shadow > 0.002) {
        gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(shade.p); gl.bindVertexArray(empty);
        const c = Math.abs(Math.cos(s.ry)), n = Math.abs(Math.sin(s.ry));
        const bw = (W / 2) * s.k * c + (D / 2) * s.k * n, bh = (H / 2) * s.k * Math.abs(Math.cos(s.rx));
        gl.uniform2f(shade.u.uHalf, half[0], half[1]); gl.uniform1f(shade.u.uZ, s.rz); gl.uniform1f(shade.u.uR, 76 * s.k);
        gl.uniform3f(shade.u.uCol, 0.0, 0.09, 0.15);
        for (const [dy, blur, a, dx] of [[H * 0.085, 88, 0.42, -0.06], [H * 0.03, 26, 0.30, -0.015]]) {
          gl.uniform2f(shade.u.uC, s.x + W * dx * s.k, s.y + dy * s.k); gl.uniform2f(shade.u.uB, bw * 0.96, bh * 0.97);
          gl.uniform1f(shade.u.uBlur, blur * s.k); gl.uniform1f(shade.u.uA, a * s.shadow);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      }
      // telefon
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      gl.useProgram(main.p); gl.bindVertexArray(vao);
      const R = rotation(s.rx, s.ry, s.rz);
      gl.uniformMatrix3fv(main.u.uR, true, R);
      gl.uniform3f(main.u.uT, s.x, s.y, s.z || 0); gl.uniform1f(main.u.uK, s.k); gl.uniform1f(main.u.uF, s.f);
      gl.uniform2f(main.u.uHalf, half[0], half[1]); gl.uniform1f(main.u.uPress, s.press || 0);
      gl.uniform1f(main.u.uNight, s.night || 0); gl.uniform1f(main.u.uSheen, s.sheen ?? 1);
      gl.drawElements(gl.TRIANGLES, mesh.i.length, gl.UNSIGNED_SHORT, 0);
      gl.bindVertexArray(null);
    },
  };
}
