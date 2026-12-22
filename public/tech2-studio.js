// blynkr /tech – modré studio ve WebGL, bez knihoven: stěna plynule přechází v podlahu, na ní jsou namalovaná slova a před nimi 3D iPhone.
// Všechno kreslí jedno plátno. Displej telefonu je obyčejné HTML POD plátnem a je vidět dírou ve skle, takže texty zůstanou ostré a živé.
// Aby displej přesně seděl, vrací screenMatrix() matici pro CSS.
// Jednotky: body obrazovky. Osy jako v CSS: x doprava, y dolů, z k divákovi. Kamera stojí v bodě (0, 0, f), střed obrazovky je (0, 0).

export const SCREEN = { w: 402, h: 874, r: 62 };     // iPhone 16 Pro v bodech iOS
const BORDER = 13;                                   // od displeje k okraji těla (černý rámeček + kov)
const W = SCREEN.w + 2 * BORDER, H = SCREEN.h + 2 * BORDER, D0 = 48;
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
  for (let j = 0; j <= 9; j++) { const f = (Math.PI / 2) * (1 - j / 9); prof.push([EDGE * (1 - Math.cos(f)), D0 / 2 - EDGE * (1 - Math.sin(f)), Math.cos(f), Math.sin(f)]); }
  for (let j = 1; j < 6; j++) prof.push([0, (D0 / 2 - EDGE) * (1 - (2 * j) / 6), 1, 0]);
  for (let j = 0; j <= 9; j++) { const f = (Math.PI / 2) * (j / 9); prof.push([EDGE * (1 - Math.cos(f)), -D0 / 2 + EDGE * (1 - Math.sin(f)), Math.cos(f), -Math.sin(f)]); }
  strip(prof.map(([inset, z, no, nz]) => out.map(([x, y, nx, ny]) => put([x - nx * inset, y - ny * inset, z], [nx * no, ny * no, nz], 0))));

  const face = (pts, z, nz, m, inset, c = [0, 0]) => fan(pts.map(([x, y, nx, ny]) => put([x - nx * inset, y - ny * inset, z], [0, 0, nz], m)), put([c[0], c[1], z], [0, 0, nz], m));
  face(out, -D0 / 2, -1, 4, EDGE);
  face(out, D0 / 2 + 0.05, 1, 1, EDGE - 0.4);

  // fotoaparát na zádech; je vidět při úvodní otočce
  const cx = W / 2 - 98, cy = -H / 2 + 100, z0 = -D0 / 2, plate = outline(172, 176, 50, 2.5, 12, cx, cy);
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

// světlo ve studiu: velký softbox vlevo nahoře; `up` je 0 na stěně a 1 na podlaze
const ROOM = `
uniform float uF, uY, uZw, uRc, uLit; uniform vec2 uAim;
float studio(vec3 p, float up){
  float u = up * up * (3.0 - 2.0 * up); vec2 a = (p.xy - uAim) / uSize;
  float pool = exp(-a.x * a.x * 0.62 - a.y * a.y * 0.97);
  float wall = 0.80 + 0.36 * pool - 0.10 * smoothstep(0.1, 1.1, a.y);
  float flr = 0.90 + 0.24 * exp(-a.x * a.x * 0.55) - 0.12 * smoothstep(0.2, 1.4, (p.z + uZw) / uSize);
  return mix(wall, flr, u) - 0.07 * sin(up * 3.1416);
}
float dim(float l, vec3 p, float up){ float u = up * up * (3.0 - 2.0 * up); return l * mix(0.10, 1.0, uLit) + 0.34 * lamp(p, normalize(vec3(0.0, -u, 1.001 - u))); }`;
// válec se jmény: nahoře na něj svítí softbox, dolů se stáčí do stínu
const DRUM = `
uniform vec3 uDrum;
float barrel(vec3 p, vec3 n, float f, float ax){
  vec3 v = normalize(vec3(-p.x, p.y, f - p.z)), r = reflect(-v, n);
  float x = ax / uSize, pool = exp(-x * x * 0.7), el = atan(r.y, r.z);
  return 0.34 + 0.60 * max(dot(n, normalize(vec3(0.0, 0.50, 0.87))), 0.0) + 0.10 * pool + (0.05 + 0.13 * pool) * exp(-(el - 0.95) * (el - 0.95) * 5.0);
}`;
// studio: stěna, oblý přechod a podlaha
const RVS = `${HEAD}uniform vec2 uHalf; uniform float uZoom; out vec2 vQ;
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0; vQ = vec2(p.x, -p.y) * uHalf / uZoom; gl_Position = vec4(p, 0.0, 1.0); }`;
const RFS = `${HEAD}in vec2 vQ; out vec4 o; uniform float uWhite; uniform vec4 uFlat; uniform sampler2D uMask; uniform vec2 uPx;
${PAINT}${ROOM}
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
  float l = studio(p, up), w = smoothstep(0.62, 1.12, l); l = dim(l * (1.0 - 0.62 * uLit * texture(uMask, gl_FragCoord.xy * uPx).r), p, up);
  vec3 c = mix(enc(paint(l)), mix(vec3(0.80, 0.905, 0.955), vec3(1.0), w), uWhite);
  o = vec4(dither(mix(c, uFlat.rgb, uFlat.a)), 1.0);
}`;
const DFS = `${HEAD}in vec2 vQ; out vec4 o; uniform float uF; uniform vec2 uAim; uniform vec4 uFlat;
${PAINT}${DRUM}
void main(){
  vec2 c = vec2(-uDrum.x, uF - uDrum.y), d = vec2(vQ.y, -uF); float a = dot(d, d), b = dot(c, d);
  float t = (-b - sqrt(max(b * b - a * (dot(c, c) - uDrum.z * uDrum.z), 0.0))) / a; vec2 h = c + d * t;
  float l = barrel(vec3(vQ.x * t, vQ.y * t, uF - uF * t), normalize(vec3(0.0, -h.x, h.y)), uF, vQ.x - uAim.x);
  o = vec4(dither(mix(enc(paint(l)), uFlat.rgb, uFlat.a)), 1.0);
}`;

// písmo: ploché a ostré, bez hloubky. Buď stojí na podlaze jako vyříznuté z tenkého plechu (0), nebo visí na stěně (1), nebo je natřené na válci (2).
// Kreslí se jako pás, aby kopírovalo plochu pod sebou; světlo má stejné jako studio.
const ROWS = 28;
const LVS = `${HEAD}uniform vec2 uHalf; uniform float uF, uY, uZw, uRc, uZs, uZoom, uKind; uniform vec3 uDrum;
uniform vec4 uBox, uAt; uniform vec3 uForm; // uAt: x účaří, výška účaří nad podlahou (nebo poloha na ploše), šířka a výška znaku; uForm: náklon, stlačení, rozšíření
out vec2 vT; out vec3 vP, vN;
void main(){
  vec2 e = mix(uBox.xy, uBox.zw, vec2(gl_VertexID & 1, float(gl_VertexID >> 1) / ${ROWS}.0)); vT = e;
  float mid = (uBox.x + uBox.z) * 0.5, X = uAt.x + (mid + (e.x - mid) * uForm.z + e.y * uForm.y * uForm.x) * uAt.z, S = uAt.y + e.y * uForm.y * uAt.w;
  vN = vec3(0.0, 0.0, 1.0);
  if (uKind > 1.5) { float a = S / uDrum.z; vP = vec3(X, uDrum.x - sin(a) * uDrum.z, uDrum.y + cos(a) * uDrum.z); vN = vec3(0.0, sin(a), cos(a)); }
  else vP = uKind > 0.5 ? vec3(X, S, -uZw) : vec3(X, uY - S, uZs);
  gl_Position = vec4(vP.xy / uHalf * vec2(uZoom, -uZoom), 0.0, (uF - vP.z) / uF);
}`;
const LFS = `${HEAD}in vec2 vT; in vec3 vP, vN; out vec4 o;
uniform sampler2D uTex; uniform vec4 uUV; uniform float uE, uAlpha, uKind; uniform vec4 uInk; // uInk: barva a kolik v ní zůstane z nátěru plochy
${PAINT}${ROOM}${DRUM}
void main(){
  // hrana je ostrá přesně na jeden bod displeje, i když je písmo větší než jeho předloha
  vec2 g = fwidth(vT) * uE; float a = clamp((texture(uTex, uUV.xy + vT * uUV.zw).r - 0.5) * max(1.0, 1.0 / max(max(g.x, g.y), 1e-3)) + 0.5, 0.0, 1.0) * uAlpha;
  if (a < 0.004) discard;
  float l = uKind > 1.5 ? barrel(vP, normalize(vN), uF, vP.x * uF / (uF - vP.z) - uAim.x) : studio(vP, 0.0), w = l;
  if (uKind < 1.5) l = dim(l, vP, 0.0);
  float foot = uKind < 0.5 ? exp(-max(uY - vP.y, 0.0) / uSize * 9.0) : 0.0; // u podlahy se do bílé odráží modrá
  vec3 white = mix(vec3(0.62, 0.88, 0.97), vec3(1.0), smoothstep(0.40, 0.88, w - 0.14 * foot)) * mix(vec3(0.33, 0.50, 0.60), vec3(1.0), uLit) + vec3(0.62, 0.70, 0.72) * (1.0 - uLit) * max(l - 0.1 * w, 0.0) * 6.0; // potmě na slovo svítí displej
  vec3 c = mix(min(white, 1.0) * uInk.rgb, enc(paint(l * 0.62)), uInk.a);
  o = vec4(dither(c) * a, a);
}`;
// stín slova: tentýž pás promítnutý světlem na podlahu, oblouk a stěnu; čím dál od písmene dopadne, tím je měkčí
const CVS = `${HEAD}uniform vec2 uHalf; uniform float uF, uY, uZw, uRc, uZs, uZoom, uKind; uniform vec4 uBox, uAt; uniform vec3 uForm;
out vec2 vT; out float vD;
const vec3 L = vec3(0.4242, 0.7071, -0.5657);
void main(){
  vec2 e = mix(uBox.xy, uBox.zw, vec2(gl_VertexID & 1, float(gl_VertexID >> 1) / ${ROWS}.0)); vT = e;
  float X = uAt.x + (e.x + e.y * uForm.y * uForm.x) * uAt.z, H = uAt.y + e.y * uForm.y * uAt.w, t = H / L.y; vec3 p = vec3(0.0, uY, uZs + L.z * t);
  if (p.z < uRc - uZw) {
    t = (uZs + uZw) / -L.z; p.yz = vec2(uY - H + L.y * t, -uZw);
    if (p.y > uY - uRc) { vec2 q = vec2(uRc - H, uZs - uRc + uZw), d = L.yz; float a = dot(d, d), b = dot(q, d); t = (-b + sqrt(max(b * b - a * (dot(q, q) - uRc * uRc), 0.0))) / a; p.yz = vec2(uY - H, uZs) + d * t; }
  }
  p.x = X + L.x * t; vD = t / uAt.z;
  if (uKind > 0.5) { p = vec3(X + L.x * uAt.z * 0.34, uAt.y + e.y * uForm.y * uAt.w + L.y * uAt.z * 0.34, -uZw); vD = 1.7; } // slovo u stěny se vznáší kus před ní, stín je široký a měkký jako u telefonu
  gl_Position = vec4(p.xy / uHalf * vec2(uZoom, -uZoom), 0.0, (uF - p.z) / uF);
}`;
const CFS = `${HEAD}in vec2 vT; in float vD; out vec4 o; uniform sampler2D uTex; uniform vec4 uUV, uCell; uniform float uE;
float ink(vec2 p, float r){ vec2 c = clamp(p, uCell.xy, uCell.zw); return textureLod(uTex, uUV.xy + c * uUV.zw, log2(max(r * uE * 0.9, 1.0))).r * step(distance(p, c), 1e-4); }
void main(){
  float d = max(vD, 0.0), r = 0.012 + 0.15 * d, a = 0.0;
  for (int i = 0; i < 16; i++) { float k = float(i) + 0.5, g = k * 2.39996; a += ink(vT + vec2(cos(g), sin(g)) * r * sqrt(k / 16.0), r * 0.5); }
  a *= 0.0625 * mix(1.0, 0.55, clamp(d, 0.0, 1.0));
  // těsně u paty je stín nejhlubší
  float c = 0.0, w = 0.02 + 0.5 * abs(vD); for (int i = -2; i <= 2; i++) c += ink(vec2(vT.x + 0.4242 * vD + float(i) * w * 0.4, 0.03), w * 0.6);
  o = vec4(max(a, c * 0.2 * exp(-abs(vD) * 9.0) * 1.15));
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
  const R = rotation(s.rx, s.ry, s.rz), k = s.k, z0 = D0 / 2;
  const [ox, oy] = [-SCREEN.w / 2, -SCREEN.h / 2];
  const tx = k * (R[0] * ox + R[1] * oy + R[2] * z0) + s.x, ty = k * (R[3] * ox + R[4] * oy + R[5] * z0) + s.y, tz = k * (R[6] * ox + R[7] * oy + R[8] * z0) + (s.z || 0);
  const cx = vw / 2, cy = vh / 2, q = -1 / s.f;
  const col = (x, y, z, w) => { const h = w + q * z; return [x + cx * h, y + cy * h, z, h]; };
  const m = [col(k * R[0], k * R[3], k * R[6], 0), col(k * R[1], k * R[4], k * R[7], 0), col(k * R[2], k * R[5], k * R[8], 0), col(tx, ty, tz, 1)];
  return `matrix3d(${m.flat().map((n) => +n.toFixed(6)).join(',')})`;
}

// ---------- kreslení ----------
const FAMILY = `-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, sans-serif`;
const FONT = (px) => `800 expanded ${px}px ${FAMILY}`;
const UP = 1.04, DOWN = 0.25, PAD = 0.07; // políčko znaku v násobcích velikosti písma: nad a pod účařím, okraj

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
  let room, letter, cast, drum, shade, main, mesh, vao, empty, mask, lost = false;
  const abc = { E: 0, tex: null, g: new Map(), rows: [], img: null, size: [1, 1], h: 1, base: 0, ctx: document.createElement('canvas').getContext('2d') };
  const buffer = (type, data) => { gl.bindBuffer(type, gl.createBuffer()); gl.bufferData(type, data, gl.STATIC_DRAW); };
  const init = () => {
    room = compile(RVS, RFS); letter = compile(LVS, LFS); cast = compile(CVS, CFS); drum = compile(RVS, DFS); shade = compile(SVS, SFS); main = compile(VS, FS);
    mesh = mesh || buildPhone();
    vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    buffer(gl.ARRAY_BUFFER, mesh.v); buffer(gl.ELEMENT_ARRAY_BUFFER, mesh.i);
    [[0, 3, 0], [1, 3, 12], [2, 1, 24]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 28, o); });
    empty = gl.createVertexArray(); gl.bindVertexArray(null);
    mask = { t: null, f: gl.createFramebuffer(), w: 0, h: 0 };
    if (abc.rows.length) upload();
  };

  // abeceda: všechny znaky v jedné textuře, řádek po řádku (velké plátno by na iPhonu bralo zbytečně paměť)
  const ATLAS = 2048;
  const ruler = document.createElement('i'); // změří slovo tak, jak ho vykreslí stránka
  function widths(word) { // vzdálenost každého znaku od začátku slova
    const { E, ctx, img } = abc;
    if (!img) { ctx.font = FONT(E); return [...word].map((c, i) => (ctx.measureText(word.slice(0, i + 1)).width - ctx.measureText(c).width) / E); }
    ruler.textContent = word;
    const r = document.createRange(), t = ruler.firstChild; r.setStart(t, 0);
    return [...word].map((c, i) => { r.setEnd(t, i); return i ? r.getBoundingClientRect().width / E : 0; });
  }
  function place(cells) { // rozdělí políčka do řádků
    let x = 0; abc.g.clear(); abc.rows = [[]];
    for (const G of cells) {
      if (x + G.w > ATLAS) { x = 0; abc.rows.push([]); }
      G.x = x; G.y = (abc.rows.length - 1) * abc.h; G.h = abc.h; G.base = abc.base; x += G.w;
      abc.g.set(G.ch, G); abc.rows.at(-1).push(G);
    }
    abc.size = [ATLAS, abc.rows.length * abc.h];
  }
  /** Připraví znaky. Když je hned hotovo, vrátí null, jinak slib. */
  function alphabet(chars, E) {
    const { ctx } = abc, pad = Math.ceil(PAD * E), list = [...new Set(chars.replace(/\s/g, ''))], word = 'Podrž';
    Object.assign(abc, { E, img: null, base: pad + Math.ceil(UP * E) }); abc.h = abc.base + Math.ceil(DOWN * E) + pad;
    const plain = () => { // plátno umí stejně široké písmo jako stránka
      abc.img = null; ctx.font = FONT(E);
      place(list.map((ch) => { const m = ctx.measureText(ch), l = Math.ceil(m.actualBoundingBoxLeft), r = Math.ceil(m.actualBoundingBoxRight); return { ch, w: l + r + 2 * pad, ox: pad + l, x0: -l / E, x1: r / E, y0: -m.actualBoundingBoxDescent / E, y1: m.actualBoundingBoxAscent / E }; }));
      upload();
    };
    const box = document.createElement('i');
    box.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none'; box.setAttribute('aria-hidden', 'true');
    ruler.style.cssText = `font:800 ${E}px ${FAMILY};font-stretch:125%;letter-spacing:0;white-space:pre`; ruler.textContent = word;
    box.append(ruler); document.body.append(box);
    ctx.font = FONT(E);
    if (Math.abs(ruler.getBoundingClientRect().width / ctx.measureText(word).width - 1) < 0.01) { box.remove(); plain(); return null; }
    // Safari na plátně širokou verzi systémového písma neumí, na stránce ano. Písmena se proto nakreslí jako obrázek a plátno je jen přenese.
    const over = Math.ceil(0.1 * E);
    place(list.map((ch) => { ruler.textContent = ch; return { ch, w: Math.ceil(ruler.getBoundingClientRect().width) + 2 * (pad + over), ox: pad + over }; }));
    const draw = (row) => new Promise((ok, no) => {
      const i = new Image(), esc = (c) => c.replace(/[&<>]/g, (x) => `&#${x.charCodeAt(0)};`);
      i.onload = () => ok(i); i.onerror = no;
      i.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${ATLAS}" height="${abc.h}"><g font-family="${FAMILY}" font-weight="800" font-stretch="expanded" font-size="${E}" fill="#fff">${row.map((G) => `<text x="${G.x + G.ox}" y="${abc.base}">${esc(G.ch)}</text>`).join('')}</g></svg>`)}`;
    });
    return Promise.race([Promise.all(abc.rows.map(draw)), new Promise((ok, no) => setTimeout(no, 1500))])
      .then((img) => { abc.img = img; ink(); upload(); })
      .catch(() => { box.remove(); plain(); });
  }
  function ink() { // kde přesně znak v políčku začíná a končí (na poloviční předloze, s přesností na zlomek bodu)
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), w = c.canvas.width = ATLAS / 2, h = c.canvas.height = Math.ceil(abc.h / 2), { E } = abc;
    abc.rows.forEach((row, k) => {
      c.clearRect(0, 0, w, h); c.drawImage(abc.img[k], 0, 0, ATLAS / 2, abc.h / 2);
      const d = c.getImageData(0, 0, w, h).data;
      for (const G of row) {
        const a = G.x >> 1, b = Math.min(w, (G.x + G.w) >> 1), col = new Uint8Array(b - a), line = new Uint8Array(h);
        for (let y = 0; y < h; y++) for (let x = a; x < b; x++) { const v = d[(y * w + x) * 4 + 3]; if (v > col[x - a]) col[x - a] = v; if (v > line[y]) line[y] = v; }
        const from = (m) => { const i = m.findIndex((v) => v > 24); return i + 1 - m[i] / 255; }, to = (m) => { const i = m.findLastIndex((v) => v > 24); return i + m[i] / 255; };
        G.x0 = ((a + from(col)) * 2 - G.x - G.ox) / E; G.x1 = ((a + to(col)) * 2 - G.x - G.ox) / E;
        G.y1 = (abc.base - from(line) * 2) / E; G.y0 = (abc.base - to(line) * 2) / E;
      }
    });
  }
  function upload() {
    const { ctx, E, rows, img, h, base, size: [AW, AH] } = abc;
    abc.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, abc.tex);
    gl.texStorage2D(gl.TEXTURE_2D, 5, gl.R8, AW, AH);
    ctx.canvas.width = AW; ctx.canvas.height = h; ctx.font = FONT(E); ctx.fillStyle = '#fff';
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    rows.forEach((row, k) => {
      ctx.clearRect(0, 0, AW, h);
      if (img) ctx.drawImage(img[k], 0, 0, AW, h); else row.forEach((G) => ctx.fillText(G.ch, G.x + G.ox, base));
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, k * h, gl.RED, gl.UNSIGNED_BYTE, ctx.canvas);
    });
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameteri(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    ctx.canvas.width = ctx.canvas.height = 1;
  }
  try { init(); } catch (e) { console.warn('3D studio:', e.message); return null; }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; init(); });

  let vw = 1, vh = 1, dpr = 1;
  function maskSize(w, h) { // stíny jsou měkké, stačí jim třetinová předloha
    if (mask.w === w && mask.h === h) return;
    if (mask.t) gl.deleteTexture(mask.t);
    mask.t = gl.createTexture(); mask.w = w; mask.h = h; gl.bindTexture(gl.TEXTURE_2D, mask.t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, mask.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mask.t, 0);
  }
  const quad = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  return {
    alphabet,
    /** Rozměry znaku a slova v násobcích velikosti písma. */
    set(word, track = -0.032) {
      const at = widths(word);
      const list = [...word].map((ch, i) => { const g = abc.g.get(ch); return g && { ch, x: at[i] + track * i, x0: g.x0, x1: g.x1, y0: g.y0, y1: g.y1 }; }).filter(Boolean);
      return { list, x0: list[0].x + list[0].x0, x1: list.at(-1).x + list.at(-1).x1, up: Math.max(...list.map((l) => l.y1)) };
    },
    resize(w, h, ratio) {
      vw = w; vh = h;
      dpr = Math.min(ratio, Math.sqrt(4.6e6 / (w * h))); // velké obrazovky: strop na počet bodů
      const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    },
    /**
     * r = { f, floor, wall, cove, stand: z stojících slov, zoom, lit, aim: [x, y], size, drum: [y, z, poloměr], flat: [r, g, b, a], white: 0–1 bílé studio, lamp: [x, y, z, síla, směr xyz] }
     * letters = [{ ch, on: 0 stojí na podlaze | 1 na stěně | 2 na válci, x, s, k, h, lean, sy, sx, ink: [r, g, b, nátěr], alpha }]: x účaří,
     * s = výška účaří nad podlahou, na stěně y, na válci délka oblouku od nejbližšího místa; k a h = šířka a výška písma (na stěně jde výška dolů, h < 0)
     * s = poloha telefonu nebo null
     */
    render(r, letters, s) {
      if (lost) return;
      const half = [vw / 2, vh / 2], L = r.lamp || [0, 0, 0, 0, 0, 0, 1], D = r.drum;
      const scene = ({ u }) => { // společné údaje o studiu; co program nepoužívá, to WebGL přeskočí
        gl.uniform4f(u.uLamp, L[0], L[1], L[2], L[3]); gl.uniform3f(u.uLampN, L[4], L[5], L[6]); gl.uniform1f(u.uSize, r.size);
        gl.uniform2f(u.uHalf, ...half); gl.uniform1f(u.uZoom, r.zoom || 1); gl.uniform1f(u.uF, r.f); gl.uniform2f(u.uAim, ...r.aim); gl.uniform1f(u.uLit, r.lit);
        gl.uniform1f(u.uY, r.floor); gl.uniform1f(u.uZw, r.wall); gl.uniform1f(u.uRc, r.cove); gl.uniform1f(u.uZs, r.stand); gl.uniform1f(u.uWhite, r.white || 0);
        gl.uniform4f(u.uFlat, ...(r.flat || [0, 0, 0, 0])); gl.uniform3f(u.uDrum, ...(D || [0, 0, 1]));
      };
      const [AW, AH] = abc.size, { E } = abc;
      const strip = ({ u }, l, grow) => { // jeden znak: políčko v abecedě, místo a tvar
        const g = abc.g.get(l.ch); if (!g) return;
        gl.uniform4f(u.uUV, (g.x + g.ox) / AW, (g.y + g.base) / AH, E / AW, -E / AH);
        gl.uniform4f(u.uCell, (1 - g.ox) / E, (g.base - g.h + 1) / E, (g.w - 1 - g.ox) / E, (g.base - 1) / E);
        gl.uniform4f(u.uBox, g.x0 - grow, g.y0 - grow, g.x1 + grow, g.y1 + grow);
        gl.uniform4f(u.uAt, l.x, l.s, l.k, l.h ?? l.k); gl.uniform3f(u.uForm, l.lean || 0, l.sy ?? 1, l.sx ?? 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 2 * (ROWS + 1));
      };
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(empty); gl.activeTexture(gl.TEXTURE0);
      // stíny slov: všechny do jedné masky, kde se překrývají, platí ten tmavší
      const casting = D ? [] : letters, mw = Math.ceil(canvas.width / 3), mh = Math.ceil(canvas.height / 3);
      maskSize(mw, mh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, mask.f); gl.viewport(0, 0, mw, mh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      if (casting.length) {
        gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.useProgram(cast.p); scene(cast); gl.uniform1f(cast.u.uE, E); gl.bindTexture(gl.TEXTURE_2D, abc.tex);
        for (const l of casting) { gl.uniform1f(cast.u.uKind, l.on || 0); strip(cast, l, l.on ? 0.3 : 0.26); }
        gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const back = D ? drum : room;
      gl.useProgram(back.p); scene(back); gl.bindTexture(gl.TEXTURE_2D, mask.t); gl.uniform2f(back.u.uPx, 1 / canvas.width, 1 / canvas.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.enable(gl.BLEND);
      if (letters.length) {
        const { u } = letter;
        gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(letter.p); scene(letter); gl.uniform1f(u.uE, E); gl.bindTexture(gl.TEXTURE_2D, abc.tex);
        for (const l of letters) { gl.uniform1f(u.uKind, l.on || 0); gl.uniform4f(u.uInk, ...l.ink); gl.uniform1f(u.uAlpha, l.alpha ?? 1); strip(letter, l, 0.03); }
      }
      if (!s) { gl.bindVertexArray(null); return; }

      // stín telefonu na stěně i na slovech: široký a těsný, padá od softboxu doprava dolů
      if (s.shadow > 0.002) {
        const c = Math.abs(Math.cos(s.ry)), n = Math.abs(Math.sin(s.ry));
        const bw = (W / 2) * s.k * c + (D0 / 2) * s.k * n, bh = (H / 2) * s.k * Math.abs(Math.cos(s.rx));
        gl.blendFuncSeparate(gl.ZERO, gl.SRC_COLOR, gl.ZERO, gl.ONE); gl.useProgram(shade.p);
        gl.uniform2f(shade.u.uHalf, ...half); gl.uniform1f(shade.u.uZ, s.rz); gl.uniform1f(shade.u.uRad, 76 * s.k); gl.uniform2f(shade.u.uB, bw * 0.95, bh * 0.96);
        for (const [dx, dy, blur, a] of [[0.16, 0.11, 128, 0.52], [0.045, 0.03, 34, 0.40]]) {
          gl.uniform2f(shade.u.uC, s.x + W * dx * s.k, s.y + H * dy * s.k); gl.uniform1f(shade.u.uBlur, blur * s.k); gl.uniform1f(shade.u.uA, a * s.shadow * (0.35 + 0.65 * r.lit));
          quad();
        }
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
