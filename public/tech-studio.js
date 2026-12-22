// blynkr /tech – modré studio ve WebGL, bez knihoven: stěna plynule přechází v podlahu, stojí na ní písmena a před nimi 3D iPhone.
// Všechno kreslí jedno plátno. Displej telefonu je obyčejné HTML POD plátnem a je vidět dírou ve skle, takže texty zůstanou ostré a živé.
// Aby displej přesně seděl, vrací screenMatrix() matici pro CSS.
// Jednotky: body obrazovky. Osy jako v CSS: x doprava, y dolů, z k divákovi. Kamera stojí v bodě (0, 0, f), střed obrazovky je (0, 0).

export const SCREEN = { w: 402, h: 874, r: 62 };     // iPhone 16 Pro v bodech iOS
const BORDER = 13;                                   // od displeje k okraji těla (černý rámeček + kov)
const W = SCREEN.w + 2 * BORDER, H = SCREEN.h + 2 * BORDER, D = 48;
const EDGE = 7;                                      // zaoblení hrany kovového rámu
export const ACTION = { x: -W / 2, y: -H / 2 + 190, z: 0 }; // střed akčního tlačítka
export const TOP = -H / 2;

// ---------- telefon: tvar ----------
// obrys: rovné strany a plynulé (ne kruhové) rohy jako u iPhonu
function outline(w, h, a, n = 2.5, steps = 22, ox = 0, oy = 0) {
  const pts = [];
  const corner = (cx, cy, from) => {
    for (let i = 0; i <= steps; i++) {
      const t = from + (Math.PI / 2) * (i / steps);
      const c = Math.cos(t), s = Math.sin(t);
      const x = Math.sign(c) * Math.abs(c) ** (2 / n), y = Math.sign(s) * Math.abs(s) ** (2 / n);
      let nx = Math.sign(c) * Math.abs(x) ** (n - 1), ny = Math.sign(s) * Math.abs(y) ** (n - 1);
      const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      pts.push([ox + cx + x * a, oy + cy + y * a, nx, ny]);
    }
  };
  corner(w / 2 - a, h / 2 - a, 0);
  corner(-w / 2 + a, h / 2 - a, Math.PI / 2);
  corner(-w / 2 + a, -h / 2 + a, Math.PI);
  corner(w / 2 - a, -h / 2 + a, Math.PI * 1.5);
  return pts;
}

// materiály: 0 rám · 1 přední sklo · 2 tlačítka · 3 spára · 4 záda · 5 akční tlačítko · 6 čočka · 7 kov kolem čočky
function buildPhone() {
  const v = [], idx = [];
  const put = (p, n, m) => { v.push(p[0], p[1], p[2], n[0], n[1], n[2], m); return v.length / 7 - 1; };
  const strip = (rings) => {
    for (let r = 0; r + 1 < rings.length; r++) {
      const A = rings[r], B = rings[r + 1];
      for (let i = 0; i < A.length; i++) { const j = (i + 1) % A.length; idx.push(A[i], B[i], A[j], A[j], B[i], B[j]); }
    }
  };
  const fan = (ring, center) => { for (let i = 0; i < ring.length; i++) idx.push(center, ring[i], ring[(i + 1) % ring.length]); };

  // rám: od přední hrany přes rovný bok k zadní
  const out = outline(W, H, 90), prof = [];
  for (let j = 0; j <= 9; j++) { const f = (Math.PI / 2) * (1 - j / 9); prof.push([EDGE * (1 - Math.cos(f)), D / 2 - EDGE * (1 - Math.sin(f)), Math.cos(f), Math.sin(f)]); }
  for (let j = 1; j < 6; j++) prof.push([0, (D / 2 - EDGE) * (1 - (2 * j) / 6), 1, 0]);
  for (let j = 0; j <= 9; j++) { const f = (Math.PI / 2) * (j / 9); prof.push([EDGE * (1 - Math.cos(f)), -D / 2 + EDGE * (1 - Math.sin(f)), Math.cos(f), -Math.sin(f)]); }
  strip(prof.map(([inset, z, no, nz]) => out.map(([x, y, nx, ny]) => put([x - nx * inset, y - ny * inset, z], [nx * no, ny * no, nz], 0))));

  const face = (pts, z, nz, m, inset, c = [0, 0]) => fan(pts.map(([x, y, nx, ny]) => put([x - nx * inset, y - ny * inset, z], [0, 0, nz], m)), put([c[0], c[1], z], [0, 0, nz], m));
  face(out, -D / 2, -1, 4, EDGE);
  face(out, D / 2 + 0.05, 1, 1, EDGE - 0.4);

  // fotoaparát na zádech; je vidět při úvodní otočce
  const cx = W / 2 - 98, cy = -H / 2 + 100, z0 = -D / 2, plate = outline(172, 176, 50, 2.5, 12, cx, cy);
  const lift = (h, r, m, pts) => {
    const p = [[0, 0.5, 1, 0], [0, -h + r, 1, 0]];
    for (let j = 1; j <= 5; j++) { const f = (Math.PI / 2) * (j / 5); p.push([r * (1 - Math.cos(f)), -h + r * (1 - Math.sin(f)), Math.cos(f), -Math.sin(f)]); }
    strip(p.map(([inset, z, no, nz]) => pts.map(([x, y, nx, ny]) => put([x - nx * inset, y - ny * inset, z0 + z], [nx * no, ny * no, nz], m))));
  };
  lift(6, 5, 4, plate); face(plate, z0 - 6, -1, 4, 5, [cx, cy]);
  const circle = (x, y, r) => Array.from({ length: 40 }, (_, i) => { const t = (i / 40) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); return [x + c * r, y + s * r, c, s]; });
  for (const [x, y] of [[cx + 40, cy - 42], [cx + 40, cy + 42], [cx - 42, cy]]) {
    const o = circle(x, y, 37), i = circle(x, y, 30);
    strip([[o, 0.5, 1, 0], [o, -13, 1, 0]].map(([p, z, no, nz]) => p.map(([a, b, nx, ny]) => put([a, b, z0 - 6 + z], [nx * no, ny * no, nz], 7))));
    strip([[o, -13], [i, -14]].map(([p, z]) => p.map(([a, b, nx, ny]) => put([a, b, z0 - 6 + z], [nx * 0.14, ny * 0.14, -0.99], 7))));
    fan(i.map(([a, b, nx, ny]) => put([a, b, z0 - 6 - 12], [nx * 0.3, ny * 0.3, -0.95], 6)), put([x, y, z0 - 6 - 12.6], [0, 0, -1], 6));
  }

  // tlačítka: pilulky vystouplé z boku, kolem nich tmavá spára
  const button = (side, yc, len, width, high, mat) => {
    const b = 1.7, r = width / 2, S = 14, ring = [];
    for (const [c, from] of [[len / 2 - r, 0], [-len / 2 + r, Math.PI]]) for (let i = 0; i <= S; i++) ring.push([c, from + Math.PI * (i / S)]);
    const pill = (grow) => ring.map(([cc, t]) => { const c = Math.cos(t - Math.PI / 2), s = Math.sin(t - Math.PI / 2); return [cc + c * (r - grow), s * (r - grow), c, s]; });
    const at = (grow, x, nx, no, m) => pill(grow).map(([y, z, ny, nz]) => put([side * (W / 2 + x), yc + y, z], [side * nx, ny * no, nz * no], m));
    fan(at(-1.3, 0.12, 1, 0, 3), put([side * (W / 2 + 0.12), yc, 0], [side, 0, 0], 3));
    const rings = [at(0, -3, 0, 1, mat), at(0, high - b, 0, 1, mat)];
    for (let j = 1; j <= 6; j++) { const f = (Math.PI / 2) * (j / 6); rings.push(at(b * (1 - Math.cos(f)), high - b + b * Math.sin(f), Math.sin(f), Math.cos(f), mat)); }
    strip(rings);
    fan(at(b, high, 1, 0, mat), put([side * (W / 2 + high), yc, 0], [side, 0, 0], mat));
  };
  button(-1, ACTION.y, 44, 19, 3.4, 5);
  button(-1, -H / 2 + 268, 66, 19, 3.4, 2);
  button(-1, -H / 2 + 348, 66, 19, 3.4, 2);
  button(1, -H / 2 + 304, 104, 19, 3.4, 2);
  return { v: new Float32Array(v), i: new Uint16Array(idx) };
}

// ---------- shadery ----------
const HEAD = '#version 300 es\nprecision highp float; precision highp sampler2D;\n';
// barva nátěru studia podle množství světla: 1 = přesně Blink Blue #00C2F5, stín jde do hlubší modré, přesvětlení k bílé
const PAINT = `
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
vec3 enc(vec3 c){ return pow(max(c, 0.0), vec3(1.0 / 2.2)); }
vec3 paint(float l){
  float h = max(l - 0.86, 0.0); h = h * h / (h + 0.3); float s = l - h;
  return lin(min(vec3(0.0, 0.7608 * pow(s, 0.6), 0.9608 * pow(s, 0.46)) + vec3(1.15, 0.40, 0.10) * h, 1.0));
}
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
uniform vec4 uLamp; uniform vec3 uLampN; uniform float uSize; // displej jako lampa: poloha, síla, kam svítí
float lamp(vec3 p, vec3 n){
  vec3 d = uLamp.xyz - p; float q = length(d); d /= q; q /= uSize;
  return uLamp.w * max(dot(n, d) * 0.7 + 0.3, 0.0) * max(0.35 - 0.65 * dot(uLampN, d), 0.0) / (0.16 + 2.6 * q * q);
}
vec3 dither(vec3 c){ return c + (hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 7.1) - 1.0) / 255.0; }`;

// studio: stěna, oblý přechod a podlaha; světlo je velký softbox vlevo nahoře
const RVS = `${HEAD}uniform vec2 uHalf; out vec2 vQ;
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0; vQ = vec2(p.x, -p.y) * uHalf; gl_Position = vec4(p, 0.0, 1.0); }`;
const RFS = `${HEAD}in vec2 vQ; out vec4 o;
uniform float uF, uY, uZw, uRc, uLit, uWhite; uniform vec2 uAim; uniform vec4 uFlat;
${PAINT}
void main(){
  float k = (uF + uZw) / uF, yw = vQ.y * k, up = 0.0; vec3 p = vec3(vQ.x * k, yw, -uZw);
  float cy = uY - uRc, cz = -uZw + uRc;
  if (yw > cy) {
    float t = uY / max(vQ.y, 1e-3), z = uF - uF * t; // paprsek nad obzorem podlahu nikdy netrefí
    if (z > cz) { p = vec3(vQ.x * t, uY, z); up = 1.0; }
    else { // oblouk mezi stěnou a podlahou
      vec2 d = normalize(vec2(vQ.y, -uF)), c = vec2(-cy, uF - cz);
      float b = dot(c, d), q = -b + sqrt(max(b * b - dot(c, c) + uRc * uRc, 0.0));
      vec2 h = vec2(0.0, uF) + d * q; p = vec3(vQ.x * (uF - h.y) / uF, h.x, h.y); up = clamp((h.x - cy) / uRc, 0.0, 1.0);
    }
  }
  float u = up * up * (3.0 - 2.0 * up);
  vec2 a = (p.xy - uAim) / uSize;
  float pool = exp(-a.x * a.x * 0.62 - a.y * a.y * 0.97);
  float wall = 0.80 + 0.36 * pool - 0.10 * smoothstep(0.1, 1.1, a.y);
  float dz = (p.z + uZw) / uSize;
  float flr = 0.90 + 0.24 * exp(-a.x * a.x * 0.55) - 0.12 * smoothstep(0.2, 1.4, dz);
  float l = mix(wall, flr, u) - 0.07 * sin(up * 3.1416);
  float w = smoothstep(0.62, 1.12, l);
  l = l * mix(0.10, 1.0, uLit) + 0.34 * lamp(p, normalize(vec3(0.0, -u, 1.001 - u)));
  vec3 c = mix(enc(paint(l)), mix(vec3(0.80, 0.905, 0.955), vec3(1.0), w), uWhite);
  o = vec4(dither(mix(c, uFlat.rgb, uFlat.a)), 1.0);
}`;

// písmena: obrys z písma je vzdálenostní mapa, hloubku a zaoblené hrany dopočítá paprsek v každém bodě
const GLYPH = `
uniform sampler2D uTex; uniform vec4 uUV; uniform vec4 uCell;
const float DEEP = 0.105, SOFT = 0.02;
float glyph(vec2 p){ vec2 c = clamp(p, uCell.xy, uCell.zw); return textureLod(uTex, uUV.xy + c * uUV.zw, 0.0).r + distance(p, c); }
float body(vec3 p){ vec2 w = vec2(glyph(p.xy) + SOFT, abs(p.z) - DEEP + SOFT); return min(max(w.x, w.y), 0.0) + length(max(w, 0.0)) - SOFT; }`;
const LVS = `${HEAD}layout(location=0) in vec3 aP;
uniform mat3 uR; uniform vec3 uT; uniform float uK, uF, uY, uMir; uniform vec2 uHalf; uniform vec3 uB0, uB1;
out vec3 vL; flat out vec3 vC;
void main(){
  vec3 l = mix(uB0, uB1, aP); vec3 w = uR * vec3(l.x, -l.y, l.z) * uK + uT, c = vec3(0.0, 0.0, uF);
  if (uMir > 0.0) { w.y = 2.0 * uY - w.y; c.y = 2.0 * uY; }
  gl_Position = vec4(w.xy / uHalf * vec2(1.0, -1.0), 0.0, (uF - w.z) / uF);
  vL = l; vC = transpose(uR) * (c - uT) / uK; vC.y = -vC.y;
}`;
const LFS = `${HEAD}in vec3 vL; flat in vec3 vC; out vec4 o;
uniform mat3 uR; uniform vec3 uB0, uB1, uT; uniform float uK, uPx, uMir, uLit, uHop, uTexel, uBounce, uTint, uAlpha;
${PAINT}${GLYPH}
void main(){
  vec3 rd = normalize(vL - vC), iv = 1.0 / rd, a = (uB0 - vC) * iv, b = (uB1 - vC) * iv, n0 = min(a, b), f0 = max(a, b);
  float t = max(max(n0.x, n0.y), n0.z), end = min(min(f0.x, f0.y), f0.z), m = 1e5, tm = t, d = 0.0; bool hit = false;
  int N = uMir > 0.0 ? 22 : 44;
  for (int i = 0; i < N; i++) {
    d = body(vC + rd * t); float q = d / (t * uPx);
    if (q < m) { m = q; tm = t; }
    if (q < 0.3) { hit = true; break; }
    t += max(d, t * uPx * 0.5); if (t > end) break;
  }
  float cov = hit ? 1.0 : clamp(1.35 - m, 0.0, 1.0);
  vec3 p = vC + rd * (hit ? t : tm);
  float high = p.y + uHop;
  if (uMir > 0.0) { float soft = 1.0 + high * 26.0; cov = hit ? 1.0 : clamp(1.0 - m / soft, 0.0, 1.0); }
  cov *= uAlpha; if (cov < 0.004) discard;
  float e = uTexel * 4.0;
  vec2 g = vec2(glyph(p.xy + vec2(e, 0.0)) - glyph(p.xy - vec2(e, 0.0)), glyph(p.xy + vec2(0.0, e)) - glyph(p.xy - vec2(0.0, e)));
  g /= max(length(g), 1e-5);
  vec2 w = vec2(glyph(p.xy) + SOFT, abs(p.z) - DEEP + SOFT);
  float sz = p.z < 0.0 ? -1.0 : 1.0;
  vec3 n = min(w.x, w.y) > 0.0 ? normalize(vec3(g * w.x, sz * w.y)) : (w.x > w.y ? vec3(g, 0.0) : vec3(0.0, 0.0, sz));
  n = uR * vec3(n.x, -n.y, n.z); n.y = -n.y;                 // do světa, y nahoru
  vec3 v = uR * vec3(-rd.x, rd.y, -rd.z); v.y = -v.y;
  const vec3 KEY = vec3(-0.4242, 0.7071, 0.5657);
  float key = clamp((dot(n, KEY) + 0.14) / 1.14, 0.0, 1.0), sky = n.y * 0.5 + 0.5, front = max(n.z, 0.0);
  float base = 1.0 - exp(-max(high, 0.0) * 5.5);              // u podlahy je méně světla a víc modrého odrazu
  vec3 bounce = uBounce * paint(0.95) * (0.50 - 0.34 * n.y) * (1.0 - 0.62 * front) * mix(1.0, 0.72, min(high, 1.0));
  vec3 c = vec3(1.0) * (0.98 * key + 0.06 * sky + 0.10 * front) * mix(0.66, 1.0, base) + bounce * mix(1.15, 0.85, base);
  // saténový lak: rozmazaný odraz softboxu, sklouzne po písmenu, když se pohne
  vec3 r = reflect(-v, n); float fr = 0.04 + 0.5 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
  c += fr * (2.4 * smoothstep(0.55, 0.98, dot(r, normalize(vec3(-0.5, 0.62, 0.6)))) + paint(0.9) * smoothstep(0.3, -0.5, r.z));
  c = 1.0 - exp(-c * 2.9);
  // modrý lak: stejný nátěr jako stěna studia, tvar ukáže jen světlo
  c = mix(c, paint(0.42 + 0.60 * key + 0.08 * sky + 0.07 * front) + fr * (1.0 - front * front) * vec3(0.85, 0.96, 1.0) * 1.5 * smoothstep(0.55, 0.98, dot(r, normalize(vec3(-0.5, 0.62, 0.6)))), uTint);
  c *= mix(vec3(0.03, 0.16, 0.26), vec3(1.0), uLit);
  c += vec3(0.60, 0.88, 1.0) * 0.44 * lamp(uT + uR * vec3(p.x, -p.y, p.z) * uK, n * vec3(1.0, -1.0, 1.0));
  c = enc(c);
  float al = cov * (uMir > 0.0 ? 0.46 * exp(-max(high, 0.0) * 2.7) * mix(0.5, 1.0, uLit) : 1.0);
  o = vec4(dither(c) * al, al);
}`;
// stín písmene na podlaze: těsný u paty a měkký od softboxu
const GVS = `${HEAD}uniform vec4 uBox; uniform float uF, uY; uniform vec2 uHalf; out vec3 vW;
void main(){ vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); vW = vec3(mix(uBox.x, uBox.z, q.x), uY, mix(uBox.y, uBox.w, q.y));
  gl_Position = vec4(vW.xy / uHalf * vec2(1.0, -1.0), 0.0, (uF - vW.z) / uF); }`;
const GFS = `${HEAD}in vec3 vW; out vec4 o; uniform mat3 uR; uniform vec3 uT; uniform float uK, uHop, uLit; uniform vec4 uBox;
${PAINT}${GLYPH}
void main(){
  vec3 p = transpose(uR) * (vW - uT) / uK; p.y = -p.y;
  float a = 0.0;
  a += 0.50 * exp(-max(body(p + vec3(0.0, 0.05, 0.0)), 0.0) * 17.0);
  a += 0.26 * exp(-max(body(p + vec3(0.0, 0.22, 0.0)), 0.0) * 5.2);
  vec3 l = transpose(uR) * vec3(-0.4242, -0.7071, 0.5657); l.y = -l.y;
  float r = 1.0, t = 0.04;
  for (int i = 0; i < 18; i++) { float d = body(p + l * t); r = min(r, 0.5 + 3.4 * d / t); t += clamp(d, 0.035, 0.13); if (r < 0.0 || t > 1.7) break; }
  r = clamp(r, 0.0, 1.0); r = r * r * (3.0 - 2.0 * r);
  a = 1.0 - (1.0 - a / (1.0 + uHop * 7.0)) * (1.0 - 0.46 * (1.0 - r) * uLit);
  vec2 e = smoothstep(vec2(0.0), vec2(0.22 * uK), min(vW.xz - uBox.xy, uBox.zw - vW.xz)); a *= e.x * e.y;
  o = vec4(mix(vec3(1.0), vec3(0.0, 0.40, 0.58), a) + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;

// stín písmene na stěně těsně za ním (mobil: slovo visí nahoře jako nápis)
const WVS = `${HEAD}uniform vec4 uBox; uniform mat3 uR; uniform vec3 uT; uniform float uF, uK; uniform vec2 uHalf; out vec2 vP;
void main(){ vP = mix(uBox.xy, uBox.zw, vec2(gl_VertexID & 1, gl_VertexID >> 1)); vec3 w = uT + uR * vec3(vP.x, -vP.y, 0.0) * uK;
  gl_Position = vec4(w.xy / uHalf * vec2(1.0, -1.0), 0.0, (uF - w.z) / uF); }`;
const WFS = `${HEAD}in vec2 vP; out vec4 o; uniform vec4 uBox; uniform float uGap, uLit, uWhite;
${PAINT}${GLYPH}
void main(){
  float a = 0.0;
  for (int i = 1; i <= 4; i++) { float t = float(i) / 4.0; a += 0.17 * smoothstep(0.05 + 0.20 * t * uGap, -0.05 - 0.06 * t * uGap, glyph(vP + vec2(-0.20, 0.27) * t * uGap)); }
  a = 1.0 - (1.0 - a) * (1.0 - 0.34 * exp(-max(glyph(vP), 0.0) * 11.0 / uGap));
  vec2 e = smoothstep(vec2(0.0), vec2(0.12), min(vP - uBox.xy, uBox.zw - vP)); a *= e.x * e.y * mix(0.5, 1.0, uLit);
  o = vec4(mix(vec3(1.0), mix(vec3(0.0, 0.42, 0.60), vec3(0.42, 0.62, 0.74), uWhite), a) + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;
// válec přes celé okno se stejným nátěrem jako studio: nahoře na něj svítí softbox, dolů se stáčí do stínu
const DFS = `${HEAD}in vec2 vQ; out vec4 o; uniform float uF, uY, uZ, uRad; uniform vec2 uAim; uniform vec4 uFlat;
${PAINT}
void main(){
  vec2 c = vec2(-uY, uF - uZ), d = vec2(vQ.y, -uF); float a = dot(d, d), b = dot(c, d);
  float t = (-b - sqrt(max(b * b - a * (dot(c, c) - uRad * uRad), 0.0))) / a; vec2 h = c + d * t;
  vec3 n = normalize(vec3(0.0, -h.x, h.y)), v = normalize(vec3(-vQ.x, vQ.y, uF)), r = reflect(-v, n);
  float x = (vQ.x - uAim.x) / uSize, pool = exp(-x * x * 0.7);
  float l = 0.34 + 0.60 * max(dot(n, normalize(vec3(0.0, 0.50, 0.87))) , 0.0) + 0.10 * pool;
  float el = atan(r.y, r.z); l += (0.05 + 0.13 * pool) * exp(-(el - 0.95) * (el - 0.95) * 5.0);
  o = vec4(dither(mix(enc(paint(l)), uFlat.rgb, uFlat.a)), 1.0);
}`;

const VS = `${HEAD}layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in float aM;
uniform mat3 uR; uniform vec3 uT; uniform float uK, uF, uPress; uniform vec2 uHalf;
out vec3 vW, vN, vP; flat out int vM; flat out vec3 vF;
void main(){
  vF = uR * vec3(0.0, 0.0, 1.0) * vec3(1.0, -1.0, 1.0);
  vec3 q = aP; if (aM > 4.5 && aM < 5.5) q.x += uPress;
  vec3 w = uR * q * uK + uT; float d = uF - w.z, n = 40.0, f = 12000.0;
  gl_Position = vec4(w.x / uHalf.x, -w.y / uHalf.y, ((f + n) / (f - n) * d - 2.0 * f * n / (f - n)) / uF, d / uF);
  vW = w; vN = uR * aN; vP = q; vM = int(aM + 0.5);
}`;
const FS = `${HEAD}in vec3 vW, vN, vP; flat in int vM; flat in vec3 vF; out vec4 o;
uniform float uF, uNight, uSheen, uLit;
${PAINT}
float rect(vec2 p, vec2 h, float s){ vec2 q = smoothstep(h + s, h - s, abs(p)); return q.x * q.y; }
// studiové světlo: obdélník ve směru n, polovina šířky a výšky h, neostrost s
float soft(vec3 r, vec3 n, vec2 h, float s){
  n = normalize(n); float t = dot(r, n); if (t <= 0.02) return 0.0;
  vec3 u = normalize(cross(vec3(0.0, 1.0, 0.001), n)), v = cross(n, u);
  return rect(vec2(dot(r, u), dot(r, v)) / t, h, s);
}
float band(float x, float c, float h, float s){ x = abs(x - c); return smoothstep(h + s, h - s, x); }
// co se v kovu odráží: modrá stěna za telefonem, tma za kamerou, softbox nahoře a úzké svislé pruhy světla po stranách
vec3 env(vec3 r, float s){
  vec3 wall = paint(mix(0.30, 0.86, smoothstep(-0.7, 0.5, r.y))) * mix(0.12, 1.0, uLit) * (1.0 - uNight);
  vec3 room = mix(vec3(0.003), vec3(0.03, 0.036, 0.042), smoothstep(-0.4, 0.9, r.y));
  float az = atan(abs(r.x), r.z), tall = smoothstep(0.95, 0.35, abs(r.y - 0.06));   // úhel od kamery, 0 vpředu, 3,14 za telefonem
  vec3 c = mix(room, wall * 0.75, smoothstep(2.25, 2.75, az));                       // do stran jsou černé desky, bez nich kov splyne se stěnou
  c += 2.6 * soft(r, vec3(-0.25, 1.0, 0.40), vec2(1.1, 0.5), 0.10 + s);
  c += (r.x < 0.0 ? 1.0 : 0.72) * tall * (2.1 * band(az, 1.17, 0.085, 0.03 + s) + 0.9 * band(az, 1.60, 0.03, 0.02 + s) + 3.3 * band(az, 2.16, 0.12, 0.05 + s)) * vec3(0.95, 0.985, 1.0);
  return c;
}
vec3 tone(vec3 c){ return enc(1.0 - exp(-c * 1.35)); }
float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){
  vec3 n = normalize(vN) * vec3(1.0, -1.0, 1.0);
  vec3 v = normalize(vec3(0.0, 0.0, uF) - vW) * vec3(1.0, -1.0, 1.0);
  if (vM == 0 || vM == 2 || vM == 5) n = normalize(n + vF * (vP.z / 24.0) * 0.16 * (1.0 - abs(dot(n, vF))));
  float nv = clamp(dot(n, v), 0.0, 1.0), fr = pow(1.0 - nv, 5.0);
  // kde se normála mezi body láme, odraz se rozmaže (hrany a tlačítka pak nejiskří)
  float bend = clamp(length(fwidth(n)) * 0.9, 0.0, 0.5);
  if (vM == 1) { // sklo: kolem displeje černé, nad displejem jen čistý odraz softboxu s ostrou hranou
    vec3 r = reflect(-v, n);
    float d = box(vP.xy, vec2(${SCREEN.w / 2}.0, ${SCREEN.h / 2}.0), ${SCREEN.r}.0), aa = fwidth(d);
    float ring = smoothstep(-aa, aa, d);
    float g = soft(r, vec3(0.86, 0.30, 0.52), vec2(0.42, 0.75), 0.02) * 0.085 + soft(r, vec3(-0.86, 0.34, 0.52), vec2(0.40, 0.8), 0.02) * 0.075;
    g *= smoothstep(-0.55, 0.65, r.y + 0.25 * r.x) ;
    vec3 sheen = vec3(0.90, 0.97, 1.0) * g * uSheen + vec3(0.5, 0.8, 1.0) * fr * 0.35 * uSheen;
    o = vec4(mix(sheen, vec3(0.010, 0.012, 0.015) + sheen * 1.1, ring), ring);
    return;
  }
  if (vM == 3) { o = vec4(vec3(0.02, 0.024, 0.03), 1.0); return; }
  vec3 c;
  if (vM == 4) c = vec3(0.020, 0.022, 0.026) * (0.5 + 1.5 * max(n.y * 0.5 + 0.5, 0.0)) + env(reflect(-v, n), 0.30 + bend) * (0.055 + 0.5 * fr);
  else if (vM == 6) c = vec3(0.004, 0.006, 0.010) + env(reflect(-v, n), 0.02) * vec3(0.10, 0.13, 0.20) * (1.0 + 4.0 * fr);
  else { // tmavý titan: odraz rozmazaný napříč bokem
    vec3 f0 = vM == 7 ? vec3(0.42, 0.43, 0.45) : vec3(0.36, 0.37, 0.39), acc = vec3(0.0);
    float edge = abs(n.z);
    for (int i = 0; i < 5; i++) {
      float k = (float(i) - 2.0) * 0.06;
      acc += env(reflect(-v, normalize(n + vec3(0.0, k * 0.4, k) * (1.0 - edge * 0.5))), 0.07 + bend);
    }
    c = acc / 5.0 * mix(f0, vec3(1.0), fr) + vec3(0.010, 0.011, 0.013);
    // proužky antén
    float ax = abs(vP.x) > ${W / 2 - 9}.0 ? abs(abs(vP.y) - ${H / 2 - 104}.0) : (abs(vP.y) > ${H / 2 - 9}.0 ? abs(abs(vP.x) - ${W / 2 - 104}.0) : 99.0);
    if (vM == 0) c = mix(c * 0.62 + vec3(0.012), c, smoothstep(1.4, 1.4 + max(fwidth(ax), 0.5), ax));
  }
  o = vec4(dither(tone(c)), 1.0);
}`;

// stín telefonu na všem, co je za ním: zaoblený obdélník s měkkým okrajem
const SVS = `${HEAD}uniform vec2 uC, uB, uHalf; uniform float uZ, uBlur; out vec2 p;
void main(){ vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; p = q * (uB + uBlur * 2.4); float c = cos(uZ), s = sin(uZ);
  vec2 w = uC + vec2(p.x * c - p.y * s, p.x * s + p.y * c); gl_Position = vec4(w.x / uHalf.x, -w.y / uHalf.y, 0.0, 1.0); }`;
const SFS = `${HEAD}in vec2 p; out vec4 o; uniform vec2 uB; uniform float uBlur, uRad, uA;
${PAINT}
float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){ float d = box(p, uB, min(uRad, min(uB.x, uB.y))) / uBlur, a = uA * exp(-pow(max(d + 1.0, 0.0), 2.0) * 0.62);
  o = vec4(mix(vec3(1.0), vec3(0.0, 0.34, 0.52), a) + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0); }`;

// ---------- matice ----------
// otočení: nejdřív kolem svislé osy telefonu, pak náklon, nakonec natočení v ploše (po řádcích)
export function rotation(rx, ry, rz) {
  const [a, b] = [Math.cos(rx), Math.sin(rx)], [c, d] = [Math.cos(ry), Math.sin(ry)], [e, f] = [Math.cos(rz), Math.sin(rz)];
  const m = [c, 0, d, b * d, a, -b * c, -a * d, b, a * c];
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
  const tx = k * (R[0] * ox + R[1] * oy + R[2] * z0) + s.x, ty = k * (R[3] * ox + R[4] * oy + R[5] * z0) + s.y, tz = k * (R[6] * ox + R[7] * oy + R[8] * z0) + (s.z || 0);
  const cx = vw / 2, cy = vh / 2, q = -1 / s.f;
  const col = (x, y, z, w) => { const h = w + q * z; return [x + cx * h, y + cy * h, z, h]; };
  const m = [col(k * R[0], k * R[3], k * R[6], 0), col(k * R[1], k * R[4], k * R[7], 0), col(k * R[2], k * R[5], k * R[8], 0), col(tx, ty, tz, 1)];
  return `matrix3d(${m.flat().map((n) => +n.toFixed(6)).join(',')})`;
}

// ---------- písmo → vzdálenostní mapa ----------
const FONT = (px) => `800 expanded ${px}px -apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, sans-serif`;
// přesná vzdálenost k nejbližšímu bodu tvaru (Felzenszwalb), nejdřív po sloupcích, pak po řádcích
function edt(g, w, h) {
  const n = Math.max(w, h), f = new Float64Array(n), v = new Uint16Array(n), z = new Float64Array(n + 1), INF = 1e20;
  const line = (at, step, len) => {
    let k = 0, s = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 0; q < len; q++) f[q] = g[at + q * step];
    for (let q = 1; q < len; q++) {
      do { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    for (let q = 0, j = 0; q < len; q++) { while (z[j + 1] < q) j++; const r = v[j]; g[at + q * step] = f[r] + (q - r) * (q - r); }
  };
  for (let x = 0; x < w; x++) line(x, w, h);
  for (let y = 0; y < h; y++) line(y * w, 1, w);
}
function distances(px, w, h, E) {
  const N = w * h, out = new Float64Array(N), inn = new Float64Array(N), INF = 1e20;
  for (let i = 0; i < N; i++) {
    const a = px[i * 4 + 3] / 255;
    if (a === 1) { out[i] = 0; inn[i] = INF; } else if (a === 0) { out[i] = INF; inn[i] = 0; } else { const d = 0.5 - a; out[i] = d > 0 ? d * d : 0; inn[i] = d < 0 ? d * d : 0; }
  }
  edt(out, w, h); edt(inn, w, h);
  const d = new Float32Array(N), t = new Float32Array(N);
  for (let i = 0; i < N; i++) d[i] = (Math.sqrt(out[i]) - Math.sqrt(inn[i])) / E;
  // lehké vyhlazení, ať se na zaoblené hraně neobjeví schůdky
  for (let r = 0; r < 5; r++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; t[i] = (d[x ? i - 1 : i] + 2 * d[i] + d[x < w - 1 ? i + 1 : i]) / 4; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; d[i] = (t[y ? i - w : i] + 2 * t[i] + t[y < h - 1 ? i + w : i]) / 4; }
  }
  return d;
}

// stejný soubor běží i jako vedlejší vlákno: tam jen počítá vzdálenosti
if (typeof document === 'undefined') self.onmessage = ({ data: { px, w, h, E } }) => { const d = distances(px, w, h, E); self.postMessage(d, [d.buffer]); };

// ---------- kreslení ----------
export function createStudio(canvas) {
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
  let room, letter, ground, behind, drum, shade, main, mesh, vao, cube, empty;
  // abeceda: jedna textura, znaky se do ní dopočítávají postupně, ať se stránka nezasekne
  const abc = { E: 0, tex: null, g: new Map(), size: [1, 1], todo: [], ctx: null, all: '', busy: null };
  const buffer = (type, data) => { gl.bindBuffer(type, gl.createBuffer()); gl.bufferData(type, data, gl.STATIC_DRAW); };
  const init = () => {
    room = compile(RVS, RFS); letter = compile(LVS, LFS); ground = compile(GVS, GFS); behind = compile(WVS, WFS); drum = compile(RVS, DFS); shade = compile(SVS, SFS); main = compile(VS, FS);
    mesh = mesh || buildPhone();
    vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    buffer(gl.ARRAY_BUFFER, mesh.v); buffer(gl.ELEMENT_ARRAY_BUFFER, mesh.i);
    [[0, 3, 0], [1, 3, 12], [2, 1, 24]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 28, o); });
    cube = gl.createVertexArray(); gl.bindVertexArray(cube);
    buffer(gl.ARRAY_BUFFER, new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1]));
    buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([4, 5, 6, 6, 5, 7, 1, 0, 3, 3, 0, 2, 0, 4, 2, 2, 4, 6, 5, 1, 7, 7, 1, 3, 6, 7, 2, 2, 7, 3, 0, 1, 4, 4, 1, 5]));
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    empty = gl.createVertexArray(); gl.bindVertexArray(null);
    if (abc.all) alphabet(abc.all, abc.E);
  };

  const UP = 1.04, DOWN = 0.25, PAD = 0.12; // výška políčka v násobcích velikosti písma: nad a pod účařím, okraj
  function alphabet(chars, E, ready) {
    const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true }), AW = 2048;
    abc.E = E; abc.all = chars; abc.ctx = ctx; abc.g.clear(); abc.todo = []; told = ready || told;
    ctx.font = FONT(E);
    const pad = Math.ceil(PAD * E), h = Math.ceil((UP + DOWN) * E) + 2 * pad, base = pad + Math.ceil(UP * E);
    let x = 0, y = 0, wide = 0;
    for (const ch of new Set(chars.replace(/\s/g, ''))) {
      const m = ctx.measureText(ch), l = Math.ceil(m.actualBoundingBoxLeft), r = Math.ceil(m.actualBoundingBoxRight), w = l + r + 2 * pad;
      if (x + w > AW) { x = 0; y += h; }
      wide = Math.max(wide, w);
      const G = { ch, x, y, w, h, base, ox: pad + l, ready: false, x0: -l / E, x1: r / E, y0: -m.actualBoundingBoxDescent / E, y1: m.actualBoundingBoxAscent / E };
      abc.g.set(ch, G); abc.todo.push(G); x += w;
    }
    c.width = wide; c.height = h; abc.size = [AW, y + h];
    abc.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, abc.tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16F, AW, y + h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    nextGlyph();
  }
  let worker = null, told = null;
  try { worker = new Worker(import.meta.url, { type: 'module' }); worker.onmessage = (e) => upload(e.data); worker.onerror = () => { worker = null; if (abc.busy) { abc.todo.unshift(abc.busy); abc.busy = null; } nextGlyph(); }; } catch { worker = null; }
  function upload(d) {
    const G = abc.busy; abc.busy = null;
    if (!G || lost) return;
    gl.bindTexture(gl.TEXTURE_2D, abc.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, G.x, G.y, G.w, G.h, gl.RED, gl.FLOAT, d);
    G.ready = true; told?.(G.ch, abc.todo.length);
    nextGlyph();
  }
  function nextGlyph() { // připraví další znak; až bude hotový, ozve se přes `told`
    if (abc.busy || lost || !abc.todo.length) return;
    const G = abc.busy = abc.todo.shift(), { ctx, E } = abc;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.font = FONT(E); ctx.fillStyle = '#000'; ctx.fillText(G.ch, G.ox, G.base);
    const { data } = ctx.getImageData(0, 0, G.w, G.h);
    if (worker) worker.postMessage({ px: data, w: G.w, h: G.h, E }, [data.buffer]);
    else setTimeout(() => upload(distances(data, G.w, G.h, E)), 30);
  }
  let lost = false;
  try { init(); } catch (e) { console.warn('3D studio:', e.message); return null; }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; abc.busy = null; init(); });

  let vw = 1, vh = 1, dpr = 1;
  const ONE = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const quad = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  function glyphUniforms(p, G) {
    const [AW, AH] = abc.size, { E } = abc;
    gl.uniform4f(p.u.uUV, (G.x + G.ox) / AW, (G.y + G.base) / AH, E / AW, -E / AH);
    // o půl bodu dovnitř políčka, ať se nenačte soused
    gl.uniform4f(p.u.uCell, (1 - G.ox) / E, (G.base - G.h + 1) / E, (G.w - 1 - G.ox) / E, (G.base - 1) / E);
  }
  return {
    alphabet,
    /** Rozměry znaku a slova v násobcích velikosti písma. */
    set(word, track = -0.03) {
      const { ctx, E } = abc; ctx.font = FONT(E);
      const list = [...word].map((ch, i) => { const g = abc.g.get(ch); return g && { ch, x: ctx.measureText(word.slice(0, i)).width / E + track * i, x0: g.x0, x1: g.x1, y0: g.y0, y1: g.y1 }; }).filter(Boolean);
      return { list, x0: list[0].x + list[0].x0, x1: list.at(-1).x + list.at(-1).x1, up: Math.max(...list.map((l) => l.y1)) };
    },
    resize(w, h, ratio) {
      vw = w; vh = h;
      dpr = Math.min(ratio, Math.sqrt(4.6e6 / (w * h))); // velké obrazovky: strop na počet bodů
      const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    },
    /**
     * r = { f, floor, wall, cove, lit, aim: [x, y], size, drum: { y, z, r }, flat: [r, g, b, a], white: 0–1 bílé studio, lamp: [x, y, z, síla, směr xyz] }
     * letters = [{ ch, on: 'floor' | 'wall' | 'drum', x, y, z, k, rx, ry, rz, hop, lit, tint, alpha, base }]: bod účaří vlevo dole, k = velikost písma,
     * hop = výška nad podlahou nebo odstup od plochy v násobcích k, tint = 1 modrý lak, base = bod na ploše válce, kam padá stín
     * s = poloha telefonu nebo null
     */
    render(r, letters, s) {
      if (lost) return;
      const half = [vw / 2, vh / 2], L = r.lamp || [0, 0, 0, 0, 0, 0, 1];
      const light = (p) => { gl.uniform4f(p.u.uLamp, L[0], L[1], L[2], L[3]); gl.uniform3f(p.u.uLampN, L[4], L[5], L[6]); gl.uniform1f(p.u.uSize, r.size); };
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      // pozadí: studio, nebo válec se jmény
      const back = r.drum ? drum : room, D = r.drum;
      gl.bindVertexArray(empty); gl.useProgram(back.p); light(back);
      gl.uniform2f(back.u.uHalf, ...half); gl.uniform1f(back.u.uF, r.f); gl.uniform2f(back.u.uAim, ...r.aim); gl.uniform4f(back.u.uFlat, ...(r.flat || [0, 0, 0, 0]));
      if (D) { gl.uniform1f(drum.u.uY, D.y); gl.uniform1f(drum.u.uZ, D.z); gl.uniform1f(drum.u.uRad, D.r); }
      else { gl.uniform1f(room.u.uY, r.floor); gl.uniform1f(room.u.uZw, r.wall); gl.uniform1f(room.u.uRc, r.cove); gl.uniform1f(room.u.uLit, r.lit); gl.uniform1f(room.u.uWhite, r.white || 0); }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND);
      const multiply = () => gl.blendFuncSeparate(gl.ZERO, gl.SRC_COLOR, gl.ZERO, gl.ONE), over = () => gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const shadow = (cx, cy, bw, bh, rad, rz, blur, a) => {
        multiply(); gl.useProgram(shade.p); gl.bindVertexArray(empty);
        gl.uniform2f(shade.u.uHalf, ...half); gl.uniform1f(shade.u.uZ, rz); gl.uniform1f(shade.u.uRad, rad);
        gl.uniform2f(shade.u.uC, cx, cy); gl.uniform2f(shade.u.uB, bw, bh); gl.uniform1f(shade.u.uBlur, blur); gl.uniform1f(shade.u.uA, a);
        quad();
      };
      // písmena: stín, odraz v podlaze, tělo
      const seen = [];
      for (const l of letters) {
        const G = abc.g.get(l.ch);
        if (!G?.ready) continue;
        const w = r.f / (r.f - l.z), x0 = (l.x + (G.x0 - 0.9) * l.k) * w, x1 = (l.x + (G.x1 + 0.9) * l.k) * w;
        if (x1 < -half[0] || x0 > half[0]) continue;
        seen.push([l, G, rotation(l.rx || 0, l.ry || 0, l.rz || 0)]);
      }
      if (seen.length) {
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, abc.tex); gl.bindVertexArray(empty);
        const floor = seen.filter(([l]) => l.on === 'floor'), wall = seen.filter(([l]) => l.on !== 'floor');
        if (floor.length) {
          multiply(); gl.useProgram(ground.p);
          gl.uniform2f(ground.u.uHalf, ...half); gl.uniform1f(ground.u.uF, r.f); gl.uniform1f(ground.u.uY, r.floor); gl.uniform1f(ground.u.uLit, r.lit);
          for (const [l, G, R] of floor) {
            glyphUniforms(ground, G); gl.uniformMatrix3fv(ground.u.uR, true, R);
            gl.uniform3f(ground.u.uT, l.x, l.y, l.z); gl.uniform1f(ground.u.uK, l.k); gl.uniform1f(ground.u.uHop, l.hop);
            gl.uniform4f(ground.u.uBox, l.x + (G.x0 - 0.42) * l.k, l.z - 1.0 * l.k, l.x + (G.x1 + 0.72) * l.k, l.z + 0.5 * l.k);
            quad();
          }
        }
        if (wall.length) {
          multiply(); gl.useProgram(behind.p);
          gl.uniform2f(behind.u.uHalf, ...half); gl.uniform1f(behind.u.uF, r.f); gl.uniform1f(behind.u.uWhite, r.white || 0);
          for (const [l, G, R] of wall) {
            glyphUniforms(behind, G); gl.uniformMatrix3fv(behind.u.uR, true, l.base ? R : ONE); gl.uniform3f(behind.u.uT, ...(l.base || [l.x, l.y, -r.wall])); gl.uniform1f(behind.u.uK, l.k); gl.uniform1f(behind.u.uLit, r.lit * (l.alpha ?? 1));
            gl.uniform1f(behind.u.uGap, 1 + Math.max(0, l.hop) * 2.4); gl.uniform4f(behind.u.uBox, G.x0 - 0.3, G.y0 - 0.75, G.x1 + 0.6, G.y1 + 0.3);
            quad();
          }
        }
        over(); gl.useProgram(letter.p); gl.bindVertexArray(cube); gl.enable(gl.CULL_FACE);
        gl.uniform2f(letter.u.uHalf, ...half); gl.uniform1f(letter.u.uF, r.f); gl.uniform1f(letter.u.uY, r.floor);
        gl.uniform1f(letter.u.uTexel, 1 / abc.E); gl.uniform1f(letter.u.uPx, 1 / (dpr * r.f)); light(letter);
        for (const mir of [1, 0]) {
          gl.uniform1f(letter.u.uMir, mir); gl.cullFace(mir ? gl.BACK : gl.FRONT);
          for (const [l, G, R] of mir ? floor : seen) {
            const m = 2.5 / (l.k * dpr);
            gl.uniform1f(letter.u.uBounce, l.on === 'drum' ? 0.6 : 1); gl.uniform1f(letter.u.uTint, l.tint || 0); gl.uniform1f(letter.u.uAlpha, l.alpha ?? 1);
            glyphUniforms(letter, G); gl.uniformMatrix3fv(letter.u.uR, true, R); gl.uniform1f(letter.u.uLit, r.lit * (l.lit ?? 1));
            gl.uniform3f(letter.u.uT, l.x, l.y, l.z); gl.uniform1f(letter.u.uK, l.k); gl.uniform1f(letter.u.uHop, l.on === 'floor' ? l.hop : 0.3);
            gl.uniform3f(letter.u.uB0, G.x0 - m, G.y0 - m, -0.105 - m); gl.uniform3f(letter.u.uB1, G.x1 + m, G.y1 + m, 0.105 + m);
            gl.drawElements(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0);
          }
        }
        gl.disable(gl.CULL_FACE);
      }
      if (!s) { gl.bindVertexArray(null); return; }

      // stín telefonu na stěně i na písmenech: široký a těsný, padá od softboxu doprava dolů
      if (s.shadow > 0.002) {
        const c = Math.abs(Math.cos(s.ry)), n = Math.abs(Math.sin(s.ry));
        const bw = (W / 2) * s.k * c + (D / 2) * s.k * n, bh = (H / 2) * s.k * Math.abs(Math.cos(s.rx));
        for (const [dx, dy, blur, a] of [[0.16, 0.11, 128, 0.52], [0.045, 0.03, 34, 0.40]]) shadow(s.x + W * dx * s.k, s.y + H * dy * s.k, bw * 0.95, bh * 0.96, 76 * s.k, s.rz, blur * s.k, a * s.shadow * (0.35 + 0.65 * r.lit));
      }
      // telefon; přes displej se nemíchá, jen se do plátna vyřízne díra s odleskem
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      gl.useProgram(main.p); gl.bindVertexArray(vao);
      gl.uniformMatrix3fv(main.u.uR, true, rotation(s.rx, s.ry, s.rz));
      gl.uniform3f(main.u.uT, s.x, s.y, s.z || 0); gl.uniform1f(main.u.uK, s.k); gl.uniform1f(main.u.uF, s.f);
      gl.uniform2f(main.u.uHalf, ...half); gl.uniform1f(main.u.uPress, s.press || 0); gl.uniform1f(main.u.uLit, r.lit);
      gl.uniform1f(main.u.uNight, s.night || 0); gl.uniform1f(main.u.uSheen, s.sheen ?? 1);
      gl.drawElements(gl.TRIANGLES, mesh.i.length, gl.UNSIGNED_SHORT, 0);
      gl.bindVertexArray(null);
    },
  };
}
