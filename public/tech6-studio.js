// blynkr, úvodní stránka – studio ve WebGL, bez knihoven: stěna plynule přechází v podlahu, na ní jsou namalovaná slova a před nimi 3D iPhone.
// Všechno kreslí jedno plátno. Displej telefonu je obyčejné HTML POD plátnem a je vidět dírou ve skle, takže texty zůstanou ostré a živé.
// Aby displej přesně seděl, vrací screenMatrix() matici pro CSS.
// Jednotky: body obrazovky. Osy jako v CSS: x doprava, y dolů, z k divákovi. Kamera stojí v bodě (0, 0, f), střed obrazovky je (0, 0).

export const SCREEN = { w: 402, h: 874, r: 62 };     // obrazovka v bodech iOS (zůstává kvůli přesnému překryvu HTML)
const BORDER = 9.5;                                  // tenký rámeček iPhone 18 Pro Max (černý rámeček + kov)
const W = SCREEN.w + 2 * BORDER, H = SCREEN.h + 2 * BORDER, D0 = 45;
const EDGE = 6.5;                                    // zaoblení hrany kovového rámu
export const ACTION = { x: -W / 2, y: -H / 2 + 190, z: 0 }; // střed akčního tlačítka
export const TOP = -H / 2;
export const BODY = { ch: '\u25AE', w: W, h: H }; // obrys telefonu mezi písmeny: jen pro stín, když telefon stojí na podlaze

// ---------- telefon: tvar ----------
// obrys: rovné strany a plynulé (ne kruhové) rohy jako u iPhonu
function outline(w, h, a, n = 2.5, steps = 40, ox = 0, oy = 0) {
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
  for (let j = 0; j <= 14; j++) { const f = (Math.PI / 2) * (1 - j / 14); prof.push([EDGE * (1 - Math.cos(f)), D0 / 2 - EDGE * (1 - Math.sin(f)), Math.cos(f), Math.sin(f)]); }
  for (let j = 1; j < 6; j++) prof.push([0, (D0 / 2 - EDGE) * (1 - (2 * j) / 6), 1, 0]);
  for (let j = 0; j <= 14; j++) { const f = (Math.PI / 2) * (j / 14); prof.push([EDGE * (1 - Math.cos(f)), -D0 / 2 + EDGE * (1 - Math.sin(f)), Math.cos(f), -Math.sin(f)]); }
  strip(prof.map(([inset, z, no, nz]) => out.map(([x, y, nx, ny]) => put([x - nx * inset, y - ny * inset, z], [nx * no, ny * no, nz], 0))));

  const face = (pts, z, nz, m, inset, c = [0, 0]) => fan(pts.map(([x, y, nx, ny]) => put([x - nx * inset, y - ny * inset, z], [0, 0, nz], m)), put([c[0], c[1], z], [0, 0, nz], m));
  face(out, -D0 / 2, -1, 4, EDGE);
  face(out, D0 / 2 + 0.05, 1, 1, EDGE - 0.4);

  // fotoaparát na zádech: široké Pro Max plato přes celou šířku; je vidět při úvodní otočce
  const cy = -H / 2 + 114, z0 = -D0 / 2, plate = outline(W - 44, 176, 50, 2.5, 14, 0, cy);
  const lift = (h, r, m, pts) => {
    const p = [[0, 0.5, 1, 0], [0, -h + r, 1, 0]];
    for (let j = 1; j <= 5; j++) { const f = (Math.PI / 2) * (j / 5); p.push([r * (1 - Math.cos(f)), -h + r * (1 - Math.sin(f)), Math.cos(f), -Math.sin(f)]); }
    strip(p.map(([inset, z, no, nz]) => pts.map(([x, y, nx, ny]) => put([x - nx * inset, y - ny * inset, z0 + z], [nx * no, ny * no, nz], m))));
  };
  lift(6, 5, 4, plate); face(plate, z0 - 6, -1, 4, 5, [0, cy]);
  const circle = (x, y, r, segs = 40) => Array.from({ length: segs }, (_, i) => { const t = (i / segs) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); return [x + c * r, y + s * r, c, s]; });
  const cx = W / 2 - 114;
  for (const [x, y] of [[cx + 42, cy - 42], [cx + 42, cy + 42], [cx - 42, cy]]) {
    const o = circle(x, y, 39), i = circle(x, y, 32);
    strip([[o, 0.5, 1, 0], [o, -13, 1, 0]].map(([p, z, no, nz]) => p.map(([a, b, nx, ny]) => put([a, b, z0 - 6 + z], [nx * no, ny * no, nz], 7))));
    strip([[o, -13], [i, -14]].map(([p, z]) => p.map(([a, b, nx, ny]) => put([a, b, z0 - 6 + z], [nx * 0.14, ny * 0.14, -0.99], 7))));
    fan(i.map(([a, b, nx, ny]) => put([a, b, z0 - 6 - 12], [nx * 0.3, ny * 0.3, -0.95], 6)), put([x, y, z0 - 6 - 12.6], [0, 0, -1], 6));
  }
  // blesk a LiDAR na levé straně širokého plata
  const lx = -W / 2 + 78;
  for (const [y, mat] of [[cy - 36, 7], [cy + 36, 6]]) {
    const r0 = circle(lx, y, 14, 24), r1 = circle(lx, y, 11, 24);
    strip([[r0, 0.4, 1, 0], [r0, -2.2, 1, 0]].map(([p, z, no, nz]) => p.map(([a, b, nx, ny]) => put([a, b, z0 - 6 + z], [nx * no, ny * no, nz], 7))));
    fan(r1.map(([a, b, nx, ny]) => put([a, b, z0 - 6 - 1.6], [nx * 0.2, ny * 0.2, -0.98], mat)), put([lx, y, z0 - 6 - 1.8], [0, 0, -1], mat));
  }

  // tlačítka: pilulky vystouplé z boku, kolem nich tmavá spára
  const button = (side, yc, len, width, high, mat) => {
    const b = 1.7, r = width / 2, S = 40, ring = [];
    for (const [c, from] of [[len / 2 - r, 0], [-len / 2 + r, Math.PI]]) for (let i = 0; i <= S; i++) ring.push([c, from + Math.PI * (i / S)]);
    const pill = (grow) => ring.map(([cc, t]) => { const c = Math.cos(t - Math.PI / 2), s = Math.sin(t - Math.PI / 2); return [cc + c * (r - grow), s * (r - grow), c, s]; });
    const at = (grow, x, nx, no, m) => pill(grow).map(([y, z, ny, nz]) => put([side * (W / 2 + x), yc + y, z], [side * nx, ny * no, nz * no], m));
    fan(at(-1.3, 0.12, 1, 0, 3), put([side * (W / 2 + 0.12), yc, 0], [side, 0, 0], 3));
    const rings = [at(0, -3, 0, 1, mat), at(0, high - b, 0, 1, mat)];
    for (let j = 1; j <= 10; j++) { const f = (Math.PI / 2) * (j / 10); rings.push(at(b * (1 - Math.cos(f)), high - b + b * Math.sin(f), Math.sin(f), Math.cos(f), mat)); }
    strip(rings);
    fan(at(b, high, 1, 0, mat), put([side * (W / 2 + high), yc, 0], [side, 0, 0], mat));
  };
  button(-1, ACTION.y, 44, 19, 3.4, 5);
  button(-1, -H / 2 + 268, 66, 19, 3.4, 2);
  button(-1, -H / 2 + 348, 66, 19, 3.4, 2);
  button(1, -H / 2 + 304, 104, 19, 3.4, 2);
  button(1, H / 2 - 250, 74, 15, 1.4, 2); // Camera Control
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
uniform float uLit, uDeep; uniform vec4 uWave; uniform vec2 uSun; /* kam se zhoupla lampa */ // uDeep: kolik ze studia zbude v noci; uWave: světlo z tlačítka (střed a poloměr v bodech plátna, šířka okraje)
float F = 0.0, Q = 1.0; // v tomhle bodě: světlo z tlačítka a jak moc se svítí
void light(){
  F = uWave.z > 0.0 ? 1.0 - smoothstep(uWave.z - uWave.w, uWave.z, length(gl_FragCoord.xy - uWave.xy)) : 0.0;
  Q = max(uLit, F);
}
uniform vec4 uLamp; uniform vec3 uLampN; uniform float uSize; // displej jako lampa: poloha, síla, kam svítí
float lamp(vec3 p, vec3 n){
  vec3 d = uLamp.xyz - p; float q = length(d); d /= q; q /= uSize;
  return uLamp.w * max(dot(n, d) * 0.7 + 0.3, 0.0) * max(0.35 - 0.65 * dot(uLampN, d), 0.0) / (0.16 + 2.6 * q * q);
}
vec3 dither(vec3 c){ return c + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0; }`;

// světlo ve studiu: velký softbox vlevo nahoře; `up` je 0 na stěně a 1 na podlaze
const ROOM = `
uniform float uF, uY, uZw, uRc; uniform vec2 uAim;
float studio(vec3 p, float up){
  float u = up * up * (3.0 - 2.0 * up); vec2 a = (p.xy - uAim) / uSize;
  float pool = exp(-a.x * a.x * 0.56 - a.y * a.y * 0.88);
  float vig = smoothstep(0.6, 2.2, length(p.xy / uSize)); // rohy studia jdou do hlubší modré
  float wall = 0.76 + 0.42 * pool - 0.12 * smoothstep(0.1, 1.1, a.y) - 0.09 * vig;
  float flr = 0.88 + 0.28 * exp(-a.x * a.x * 0.50) - 0.14 * smoothstep(0.2, 1.4, (p.z + uZw) / uSize);
  return mix(wall, flr, u) - 0.07 * sin(up * 3.1416);
}
float dim(float l, vec3 p, float up){ float u = up * up * (3.0 - 2.0 * up); return l * mix(uDeep, 1.0, Q) + 0.34 * (1.0 - F) * lamp(p, normalize(vec3(0.0, -u, 1.001 - u))); }`;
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
const RFS = `${HEAD}in vec2 vQ; out vec4 o; uniform float uWhite, uZs; uniform vec4 uFlat, uGloss, uStand; uniform sampler2D uMask, uFloor; uniform vec2 uPx, uDof; uniform vec3 uVeil;
${PAINT}${ROOM}
// leštěná podlaha: co na ní stojí, to se v ní zrcadlí. U paty ostře, s výškou se odraz rozplývá, a čím šikměji se na podlahu kouká, tím víc vrací. uGloss: síla, body plátna → obraz odrazu (x, y), rozostření; uStand: telefon na podlaze (střed x, půlka šířky, jak šikmo stojí, kde má přední stěnu)
vec3 polish(vec3 c, vec3 p){
  float x = p.x - uStand.x, far = p.z - uZs - (abs(x) < uStand.y ? uStand.w + x * uStand.z : 0.0); if (far < -uStand.y - 1.0) return c;
  vec2 uv = gl_FragCoord.xy * uGloss.yz, px = 1.0 / vec2(textureSize(uFloor, 0)); float r = uGloss.w * max(far, 0.0), lod = log2(max(r * 0.62, 1.0)), turn = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec4 a = vec4(0.0); for (int i = 0; i < 9; i++) { float k = float(i) + 0.5, g = k * 2.39996 + turn; a += textureLod(uFloor, uv + vec2(cos(g), sin(g)) * px * r * sqrt(k / 9.0), lod); }
  float up = (uY - 0.0) / length(vec3(p.x, uY, p.z - uF)), k = uGloss.x * (0.05 + 0.95 * pow(1.0 - up, 5.0)); a *= k / 9.0;
  return c * (1.0 - a.a) + a.rgb;
}
void main(){
  light();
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
  float l = studio(p, up), w = smoothstep(0.62, 1.12, l), m = texture(uMask, gl_FragCoord.xy * uPx).r; l = dim(l * (1.0 - 0.70 * Q * m), p, up);
  vec3 snow = mix(vec3(0.80, 0.905, 0.955), vec3(1.0), w) * mix(vec3(1.0), vec3(0.865, 0.925, 0.955), up * up * (3.0 - 2.0 * up) * smoothstep(0.62, 0.0, (p.z + uZw) / uSize));
  vec3 c = mix(enc(paint(l)), snow * (1.0 - m * vec3(0.62, 0.47, 0.40)), uWhite);
  if (uGloss.x > 0.0 && up > 0.999) c = polish(c, p);
  o = vec4(dither(mix(c, uFlat.rgb, uFlat.a)), uVeil.z > 0.0 ? uVeil.z * smoothstep(uVeil.x, uVeil.y, gl_FragCoord.y) : uDof.x > 0.0 ? 0.5 + 0.5 * uDof.x : 1.0);
}`;
const DFS = `${HEAD}in vec2 vQ; out vec4 o; uniform float uF, uSolid; uniform vec2 uAim; uniform vec4 uFlat;
${PAINT}${DRUM}
void main(){
  vec2 c = vec2(-uDrum.x, uF - uDrum.y), d = vec2(vQ.y, -uF); float a = dot(d, d), b = dot(c, d);
  float t = (-b - sqrt(max(b * b - a * (dot(c, c) - uDrum.z * uDrum.z), 0.0))) / a; vec2 h = c + d * t;
  float l = barrel(vec3(vQ.x * t, vQ.y * t, uF - uF * t), normalize(vec3(0.0, -h.x, h.y)), uF, vQ.x - uAim.x);
  o = vec4(dither(mix(enc(paint(l)), uFlat.rgb, uFlat.a)), uSolid);
}`;

// písmo: ploché a ostré, bez hloubky. Buď stojí na podlaze jako vyříznuté z tenkého plechu (0), nebo visí na stěně (1), nebo je natřené na válci (2).
// Kreslí se jako pás, aby kopírovalo plochu pod sebou; světlo má stejné jako studio.
const ROWS = 28;
// znaménka, která z písmen spadnou, se točí kolem svého těžiště: uTurn = cos, sin, těžiště
const TURN = `uniform vec4 uTurn; vec2 turn(vec2 e){ vec2 d = e - uTurn.zw; return uTurn.zw + vec2(d.x * uTurn.x - d.y * uTurn.y, d.x * uTurn.y + d.y * uTurn.x); }`;
const LVS = `${HEAD}uniform vec2 uHalf; uniform float uF, uY, uZw, uRc, uZs, uZoom, uKind; uniform vec3 uDrum;
uniform vec4 uBox, uAt; uniform vec3 uForm; uniform float uUnder; // uAt: x účaří, výška účaří nad podlahou (nebo poloha na ploše), šířka a výška znaku; uForm: náklon, stlačení, rozšíření; uUnder: 1 = odraz v podlaze
out vec2 vT; out vec3 vP, vN;
${TURN}
void main(){
  vec2 e = mix(uBox.xy, uBox.zw, vec2(gl_VertexID & 1, float(gl_VertexID >> 1) / ${ROWS}.0)); vT = e; e = turn(e);
  float mid = (uBox.x + uBox.z) * 0.5, X = uAt.x + (mid + (e.x - mid) * uForm.z + e.y * uForm.y * uForm.x) * uAt.z, S = uAt.y + e.y * uForm.y * uAt.w;
  vN = vec3(0.0, 0.0, 1.0);
  if (uKind > 1.5) { float a = S / uDrum.z; vP = vec3(X, uDrum.x - sin(a) * uDrum.z, uDrum.y + cos(a) * uDrum.z); vN = vec3(0.0, sin(a), cos(a)); }
  else vP = uKind > 0.5 ? vec3(X, S, -uZw) : vec3(X, uY - S, uZs);
  gl_Position = vec4(vec2(vP.x, mix(vP.y, 2.0 * uY - vP.y, uUnder)) / uHalf * vec2(uZoom, -uZoom), 0.0, (uF - vP.z) / uF);
}`;
const LFS = `${HEAD}in vec2 vT; in vec3 vP, vN; out vec4 o;
uniform sampler2D uTex; uniform vec4 uUV; uniform float uE, uAlpha, uKind; uniform vec4 uInk; // uInk: barva a kolik v ní zůstane z nátěru plochy
${PAINT}${ROOM}${DRUM}
void main(){
  light();
  // hrana je ostrá přesně na jeden bod displeje, i když je písmo větší než jeho předloha
  vec2 g = fwidth(vT) * uE; float a = clamp((texture(uTex, uUV.xy + vT * uUV.zw).r - 0.5) * max(1.0, 1.0 / max(max(g.x, g.y), 1e-3)) + 0.5, 0.0, 1.0) * uAlpha;
  if (a < 0.004) discard;
  float l = uKind > 1.5 ? barrel(vP, normalize(vN), uF, vP.x * uF / (uF - vP.z) - uAim.x) : studio(vP, 0.0), w = l;
  if (uKind < 1.5) l = dim(l, vP, 0.0);
  float foot = uKind < 0.5 ? exp(-max(uY - vP.y, 0.0) / uSize * 9.0) : 0.0; // u podlahy se do bílé odráží modrá
  vec3 white = mix(vec3(0.62, 0.88, 0.97), vec3(1.0), smoothstep(0.40, 0.88, w - 0.14 * foot)) * mix(vec3(0.33, 0.50, 0.60), vec3(1.0), Q) + vec3(0.62, 0.70, 0.72) * (1.0 - Q) * max(l - 0.1 * w, 0.0) * 6.0; // potmě na slovo svítí displej
  vec3 c = mix(min(white, 1.0) * uInk.rgb, enc(paint(l * 0.62)), uInk.a);
  o = vec4(dither(c) * a, a);
}`;
// stín slova: tentýž pás promítnutý světlem na podlahu, oblouk a stěnu; čím dál od písmene dopadne, tím je měkčí
const CVS = `${HEAD}uniform vec2 uHalf; uniform float uF, uY, uZw, uRc, uZs, uZoom, uKind; uniform vec4 uBox, uAt; uniform vec3 uForm;
out vec2 vT; out float vD;
${TURN}
uniform vec2 uSun;
#define L vec3(0.4242 + uSun.x, 0.7071, -0.5657 - uSun.y)
void main(){
  vec2 e = mix(uBox.xy, uBox.zw, vec2(gl_VertexID & 1, float(gl_VertexID >> 1) / ${ROWS}.0)); vT = e; e = turn(e);
  float X = uAt.x + (e.x + e.y * uForm.y * uForm.x) * uAt.z, H = uAt.y + e.y * uForm.y * uAt.w, t = H / L.y; vec3 p = vec3(0.0, uY, uZs + L.z * t);
  if (p.z < uRc - uZw) {
    t = (uZs + uZw) / -L.z; p.yz = vec2(uY - H + L.y * t, -uZw);
    if (p.y > uY - uRc) { vec2 q = vec2(uRc - H, uZs - uRc + uZw), d = L.yz; float a = dot(d, d), b = dot(q, d); t = (-b + sqrt(max(b * b - a * (dot(q, q) - uRc * uRc), 0.0))) / a; p.yz = vec2(uY - H, uZs) + d * t; }
  }
  p.x = X + L.x * t; vD = t / uAt.z;
  if (uKind > 0.5) { p = vec3(X + L.x * uAt.z * 0.27, uAt.y + e.y * uForm.y * uAt.w + L.y * uAt.z * 0.27, -uZw); vD = 1.08; } // slovo u stěny se vznáší kus před ní, stín je široký a měkký jako u telefonu
  gl_Position = vec4(p.xy / uHalf * vec2(uZoom, -uZoom), 0.0, (uF - p.z) / uF);
}`;
const CFS = `${HEAD}in vec2 vT; in float vD; out vec4 o; uniform sampler2D uTex; uniform vec4 uUV, uCell; uniform float uE, uFoot, uAlpha; uniform vec2 uSun;
float ink(vec2 p, float r){ vec2 c = clamp(p, uCell.xy, uCell.zw); return textureLod(uTex, uUV.xy + c * uUV.zw, log2(max(r * uE * 0.9, 1.0))).r * step(distance(p, c), 1e-4); }
void main(){
  float d = max(vD, 0.0), r = 0.012 + 0.15 * d, a = 0.0; int n = d > 1.0 ? 34 : 16; // na zdi je stín nejširší, potřebuje víc vzorků
  for (int i = 0; i < n; i++) { float k = float(i) + 0.5, g = k * 2.39996; a += ink(vT + vec2(cos(g), sin(g)) * r * sqrt(k / float(n)), r * 0.5); }
  a *= mix(1.0, 0.55, clamp(d, 0.0, 1.0)) / float(n);
  // těsně u paty je stín nejhlubší
  float c = 0.0, w = 0.02 + 0.5 * abs(vD); for (int i = -2; i <= 2; i++) c += ink(vec2(vT.x + (0.4242 + uSun.x) * vD + float(i) * w * 0.4, 0.03), w * 0.6);
  o = vec4(max(a, uFoot * c * 0.2 * exp(-abs(vD) * 9.0) * 1.15) * uAlpha);
}`;

const VS = `${HEAD}layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in float aM;
uniform mat3 uR; uniform vec3 uT; uniform float uK, uF, uPress, uY, uUnder; uniform vec2 uHalf; // uUnder: nad nulou je to odraz v podlaze a jak je silný
out vec3 vW, vN, vP; flat out int vM; flat out vec3 vF;
void main(){
  vF = uR * vec3(0.0, 0.0, 1.0) * vec3(1.0, -1.0, 1.0);
  vec3 q = aP; if (aM > 4.5 && aM < 5.5) q.x += uPress;
  vec3 w = uR * q * uK + uT; float d = uF - w.z, n = 40.0, f = 12000.0;
  gl_Position = vec4(w.x / uHalf.x, -(uUnder > 0.0 ? 2.0 * uY - w.y : w.y) / uHalf.y, ((f + n) / (f - n) * d - 2.0 * f * n / (f - n)) / uF, d / uF);
  vW = w; vN = uR * aN; vP = q; vM = int(aM + 0.5);
}`;
// Stíny palmy: dva listy, každý v jiné výšce. Slunce není bod, takže vyšší list má stín měkčí; ohýbá je vítr a posouvají se, když se pohne slunce. (Spočítané předem ve skutečném prostoru, obrázek má pod sebou oba.)
const PALMA = `
uniform sampler2D uPalm; uniform vec4 uList[2]; uniform vec4 uVitr; uniform float uPalmy; // uList: kde má list řapík, natočení a velikost; uVitr: ohyb obou listů, čas, jak je sklenice úzká
float list(vec2 p, vec4 m, float w, float k){
  vec2 q = (p - m.xy) / m.w; float r = length(q), a = m.z + w * (0.35 + r * 0.0011), c = cos(a), s = sin(a); q = vec2(q.x * c + q.y * s, q.y * c - q.x * s);
  q += vec2(sin(q.y * 0.011 + uVitr.z * 1.7), cos(q.x * 0.013 + uVitr.z * 2.3 + k)) * r * 0.0042; q = (q + vec2(40.0, 720.0)) / 1500.0;
  vec2 e = smoothstep(vec2(0.0), vec2(0.02), q) * smoothstep(vec2(1.0), vec2(0.98), q); return mix(1.0, textureLod(uPalm, vec2(q.x, (clamp(q.y, 0.002, 0.998) + k) * 0.5), 0.0).r, e.x * e.y);
}
float palmy(vec2 p){ return mix(1.0, list(p, uList[0], uVitr.x, 0.0) * mix(1.0, list(p, uList[1], uVitr.y, 1.0), 0.86), uPalmy); }`;
const FS = `${HEAD}in vec3 vW, vN, vP; flat in int vM; flat in vec3 vF; out vec4 o;
uniform float uF, uNight, uSheen, uWhite, uUnder, uPaper, uDim, uDay; uniform vec3 uSol, uTU, uTV, uT0; uniform float uTK; uniform vec4 uTab; uniform vec3 uSpill; // stůl ve tmě: kolmice a výška desky, světlo, které kolem telefonu uteklo na dřevo a svítí mu na boky; uDim: kolik zbylo z ateliéru
uniform sampler2D uScr, uTile, uPop; uniform vec4 uTileB, uPopB, uShow; uniform vec2 uDof; // uShow: kolik z displeje kreslí plátno, záblesk, o kolik jsou zprávy níž, velikost nové zprávy; uDof: síla rozostření, vzdálenost ostré roviny
${PAINT}
/** Displej v bodě p (body iOS od středu). Přes celý leží hrubší obraz, u posledních zpráv ostřejší výřez a na něm zpráva, která právě přišla. */
vec3 chat(vec2 p){
  vec2 q = p + vec2(${SCREEN.w / 2}.0, ${SCREEN.h / 2}.0), g = q; g.y -= uShow.z * step(168.0, q.y) * step(q.y, uPopB.y + uPopB.w); // dokud nová zpráva nepřišla, jsou ostatní níž
  vec2 dx = dFdx(q), dy = dFdy(q), S = vec2(${SCREEN.w}.0, ${SCREEN.h}.0); // jemnost obrazu podle displeje, ne podle posunutých zpráv, jinak by na hranici posunu běžela tečkovaná čára
  vec3 c = textureGrad(uScr, g / S, dx / S, dy / S).rgb, h = textureGrad(uTile, (g - uTileB.xy) / uTileB.zw, dx / uTileB.zw, dy / uTileB.zw).rgb;
  vec2 e = min(g - uTileB.xy, uTileB.xy + uTileB.zw - g); c = mix(c, h, clamp(min(e.x, e.y), 0.0, 1.0));
  vec2 b = (q - uPopB.xy - vec2(8.0, uPopB.w)) / max(uShow.w, 1e-3) + vec2(8.0, uPopB.w); vec4 n = texture(uPop, b / uPopB.zw) * step(0.02, uShow.w);
  c = c * (1.0 - n.a) + n.rgb; return uShow.y < 0.0 ? c * (1.0 + uShow.y) : mix(c, vec3(1.0), uShow.y); // pod nulou se displej teprve rozsvěcí, nad nulou je záblesk snímku
}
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
  float up = smoothstep(-0.7, 0.5, r.y); vec3 wall = mix(paint(mix(0.30, 0.86, up)), vec3(0.50, 0.56, 0.60) * mix(0.5, 1.0, up), uWhite) * mix(1.2 * uDeep, 1.0, Q) * (1.0 - uNight);
  vec3 room = mix(vec3(0.003), vec3(0.03, 0.036, 0.042), smoothstep(-0.4, 0.9, r.y));
  float az = atan(abs(r.x), r.z), tall = smoothstep(0.95, 0.35, abs(r.y - 0.06));   // úhel od kamery, 0 vpředu, 3,14 za telefonem
  vec3 c = mix(room, wall * 0.75, smoothstep(2.25, 2.75, az));                       // do stran jsou černé desky, bez nich kov splyne se stěnou
  c += 2.6 * soft(r, vec3(-0.25 - 1.3 * uSun.x, 1.0, 0.40), vec2(1.1, 0.5), 0.10 + s);
  az += (r.x < 0.0 ? 0.32 : -0.32) * uSun.x;                                        // pruhy se po kovu posouvají s lampou
  c += (r.x < 0.0 ? 1.0 : 0.72) * tall * (2.1 * band(az, 1.17, 0.085, 0.03 + s) + 0.9 * band(az, 1.60, 0.03, 0.02 + s) + 3.3 * band(az, 2.16, 0.12, 0.05 + s)) * vec3(0.95, 0.985, 1.0);
  return c;
}
vec3 tone(vec3 c){ return enc(1.0 - exp(-c * 1.35)); }
${PALMA}
// na stole ve dne (uDay: -1 jinde, 0 až 1 den; uSol: kde je slunce, osa y nahoru): v kovu a ve skle se zrcadlí obloha, slunce a bílý stůl, na straně od slunce jeho stín
vec3 venku(vec3 r, float s, float sun){
  vec3 n = uTab.xyz * vec3(1.0, -1.0, 1.0); float h = dot(r, n), q = max(dot(r, uSol), 0.0), k = dot(r - n * h, uSol - n * dot(uSol, n));
  vec3 deska = mix(vec3(0.92, 0.91, 0.89), vec3(0.13, 0.36, 0.52), smoothstep(0.12, -0.22, k) * smoothstep(-0.95, -0.35, h));
  return mix(deska, mix(vec3(0.62, 0.80, 0.93), vec3(0.10, 0.33, 0.72), smoothstep(0.0, 0.9, h)), smoothstep(-0.05 - s, 0.05 + s, h)) + sun * vec3(1.0, 0.96, 0.90) * (pow(q, 420.0 / (1.0 + s * 26.0)) * 22.0 + pow(q, 14.0) * 0.55);
}
float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
// jemně pískovaný povrch kovu: vidět je jen zblízka, z dálky splyne
vec3 bead(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec3 r = vec3(0.0);
  for (int k = 0; k < 8; k++) { vec3 c = vec3(k & 1, (k >> 1) & 1, k >> 2), q = i + c, w = mix(1.0 - f, f, c); r += w.x * w.y * w.z * fract(sin(vec3(dot(q, vec3(127.1, 311.7, 74.7)), dot(q, vec3(269.5, 183.3, 246.1)), dot(q, vec3(113.5, 271.9, 124.6)))) * 43758.5453); }
  return r - 0.5; }
// maskot vyleštěný do zad telefonu: kroužek, oko, mrknutí, klopy saka a kravata; q je v násobcích poloměru, y dolů
float badge(vec2 q){
  float r = length(q), x = abs(q.x), y = q.y, neck = 0.375 - 0.369 * x;
  vec2 w = q - vec2(0.31, -0.13);
  float wink = (w.y < 0.0 ? abs(length(w) - 0.155) : length(vec2(abs(w.x) - 0.155, w.y))) - 0.042;
  float coat = max(max(neck - y, r - 0.93), 0.40 - 0.34 * (y - 0.234) - x), tie = max(max(0.45 - y, r - 0.93), x - 0.075 - 0.10 * abs(y - 0.60));
  return min(min(abs(r - 0.94) - 0.045, box(q - vec2(-0.31, -0.20), vec2(0.095, 0.185), 0.095)), min(wink, min(coat, tie)));
}
// kov na slunci
vec3 slunko(vec3 n, vec3 v, float fr, float bend, float jas){
  vec3 f0 = vM == 7 ? vec3(0.11, 0.115, 0.135) : vec3(0.075, 0.078, 0.088), acc = vec3(0.0); float edge = abs(n.z);
  for (int i = 0; i < 5; i++) { float k = (float(i) - 2.0) * 0.06; acc += venku(reflect(-v, normalize(n + vec3(0.0, k * 0.4, k) * (1.0 - edge * 0.5))), 0.05 + bend, jas); }
  return acc / 5.0 * mix(f0, vec3(0.80), fr) + vec3(0.010, 0.011, 0.013) * (0.4 + 1.6 * jas * max(dot(n, uSol), 0.0));
}
vec4 look(){
  light();
  vec3 n = normalize(vN) * vec3(1.0, -1.0, 1.0);
  vec3 v = normalize(vec3(0.0, 0.0, uF) - vW) * vec3(1.0, -1.0, 1.0);
  if (vM == 0 || vM == 2 || vM == 5) n = normalize(n + vF * (vP.z / 24.0) * 0.16 * (1.0 - abs(dot(n, vF))));
  float nv = clamp(dot(n, v), 0.0, 1.0), fr = pow(1.0 - nv, 5.0);
  // kde se normála mezi body láme, odraz se rozmaže (hrany a tlačítka pak nejiskří)
  float bend = clamp(length(fwidth(n)) * 0.9, 0.0, 0.5);
  float px = length(fwidth(vP)) * 3.6; if (vM != 1 && vM != 3 && vM != 4 && vM != 6 && px < 0.8) n = normalize(n + bead(vP * 3.6) * 0.10 * smoothstep(0.8, 0.35, px)); // zrno menší než bod by jen roztřepilo hrany odlesků
  float G = uDay < 0.0 ? 0.0 : max(uDay, smoothstep(0.34, 1.0, F)), jas = 1.0; if (G > 0.0) { vec3 q = vW - uT0; jas = palmy(vec2(dot(q, uTU), dot(q, uTV)) / uTK); }
  if (vM == 1) { // sklo: kolem displeje černé, nad displejem jen čistý odraz softboxu s ostrou hranou
    vec3 r = reflect(-v, n);
    float d = box(vP.xy, vec2(${SCREEN.w / 2}.0, ${SCREEN.h / 2}.0), ${SCREEN.r}.0), aa = fwidth(d);
    float ring = smoothstep(-aa, aa, d);
    float g = soft(r, vec3(0.86 + 0.6 * uSun.x, 0.30, 0.52), vec2(0.42, 0.75), 0.02) * 0.085 + soft(r, vec3(-0.86 + 0.6 * uSun.x, 0.34, 0.52), vec2(0.40, 0.8), 0.02) * 0.075;
    g *= smoothstep(-0.55, 0.65, r.y + 0.25 * r.x);
    vec3 sheen = (vec3(0.90, 0.97, 1.0) * g + vec3(0.5, 0.8, 1.0) * fr * 0.35) * uSheen * uDim;
    vec3 lit = uShow.x > 0.0 ? chat(vP.xy) * uShow.x : vec3(0.0);
    if (uUnder > 0.0) { // v odrazu displej kreslí plátno: černá s řádkem na psaní a čárkou dole
      float bar = box(vP.xy - vec2(0.0, 424.5), vec2(67.0, 2.5), 2.5), field = box(vP.xy - vec2(24.0, 366.0), vec2(152.0, 29.0), 22.0), send = length(vP.xy - vec2(157.0, 376.0)) - 14.0;
      lit = mix(mix(mix(vec3(0.0), vec3(0.10, 0.105, 0.115), smoothstep(1.0, -1.0, field)), vec3(0.0, 0.7608, 0.9608), smoothstep(1.0, -1.0, send)), vec3(0.95), smoothstep(1.0, -1.0, bar));
      lit = mix(lit, vec3(1.0 - smoothstep(1.0, -1.0, bar)), uPaper); sheen *= 0.4;
    }
    if (G > 0.0) { // sklo na slunci: nad displejem jen odraz oblohy a stín palmy, okraj je lesklá černá
      vec3 nebe = venku(r, 0.0, jas) * (0.045 + 0.9 * fr); 
      return mix(vec4(mix(sheen, vec3(0.010, 0.012, 0.015) + sheen * 1.1, ring), ring), vec4(mix(nebe * 0.5 + 0.055 * jas * vec3(1.0, 0.98, 0.94), enc(vec3(0.0035, 0.004, 0.005) + nebe * 0.8 + 0.004 * jas), ring), ring), G);
    }
    return vec4(mix(lit + sheen, vec3(0.010, 0.012, 0.015) + sheen * 1.1, ring), max(ring, uUnder > 0.0 ? 1.0 : uShow.x));
  }
  if (vM == 3) return vec4(vec3(0.02, 0.024, 0.03), 1.0);
  if (G >= 1.0 && vM != 4 && vM != 6) return vec4(dither(tone(slunko(n, v, fr, bend, jas))), 1.0);
  vec3 c;
  if (vM == 4) {
    c = vec3(0.007, 0.008, 0.010) * (0.5 + 1.5 * max(n.y * 0.5 + 0.5, 0.0)) + env(reflect(-v, n), 0.30 + bend) * (0.035 + 0.34 * fr);
    float d = badge(vec2(-vP.x, vP.y + 4.0) / 58.0), aa = fwidth(d);
    c = mix(c, vec3(0.085, 0.090, 0.100) * mix(1.25, 0.8, clamp(vP.y / 116.0 + 0.5, 0.0, 1.0)) * mix(0.25, 1.0, Q) + env(reflect(-v, n), 0.05 + bend) * 0.34, smoothstep(aa, -aa, d) * step(-${D0.toFixed(1)}, vP.z * 2.0 + 0.2));
  }
  if (vM == 4) { if (uDay >= 0.0) { vec3 r = reflect(-v, n); float x = (r.x - 0.04) / 0.30; c += vec3(0.024, 0.029, 0.039) * exp(-x * x) * smoothstep(0.35, 0.95, r.y); } }
  else if (vM == 6) c = vec3(0.003, 0.005, 0.010) + env(reflect(-v, n), 0.02) * vec3(0.08, 0.12, 0.22) * (1.0 + 4.0 * fr);
  else { // černý titan (Matte Space Black): hluboká černá s čistým odleskem na hranách
    vec3 f0 = vM == 7 ? vec3(0.11, 0.115, 0.135) : vec3(0.065, 0.070, 0.082), acc = vec3(0.0);
    float edge = abs(n.z);
    for (int i = 0; i < 5; i++) {
      float k = (float(i) - 2.0) * 0.06;
      acc += env(reflect(-v, normalize(n + vec3(0.0, k * 0.4, k) * (1.0 - edge * 0.5))), 0.07 + bend);
    }
    c = acc / 5.0 * mix(f0, vec3(0.76), fr) + vec3(0.004, 0.0045, 0.006);
    if (uSpill.b > 0.0) { vec3 r = reflect(-v, n) * vec3(1.0, -1.0, 1.0); c += uSpill * smoothstep(0.35, -0.75, dot(r, uTab.xyz)) * exp(-max(dot(vW, uTab.xyz) - uTab.w, 0.0) * 0.085) * mix(vec3(0.10), vec3(0.9), fr); }
    // proužky antén
    float ax = abs(vP.x) > ${(W / 2 - 9).toFixed(1)} ? abs(abs(vP.y) - ${(H / 2 - 104).toFixed(1)}) : (abs(vP.y) > ${(H / 2 - 9).toFixed(1)} ? abs(abs(vP.x) - ${(W / 2 - 104).toFixed(1)}) : 99.0);
    if (vM == 0) c = mix(c * 0.48 + vec3(0.003), c, smoothstep(1.4, 1.4 + max(fwidth(ax), 0.5), ax));
  }
  c = tone(c * uDim);
  if (G > 0.0) { // záda a kov, než přes ně světlo přejede celé
    vec3 q = slunko(n, v, fr, bend, jas); if (vM == 4) { float d = badge(vec2(-vP.x, vP.y + 4.0) / 58.0), aa = fwidth(d), a = smoothstep(aa, -aa, d) * step(-${D0.toFixed(1)}, vP.z * 2.0 + 0.2); q = mix(q * 0.6 + vec3(0.012, 0.013, 0.015) * (0.5 + 1.8 * jas * max(dot(n, uSol), 0.0)), venku(reflect(-v, n), 0.05, jas) * 0.42, a); }
    c = mix(c, tone(q), G);
  }
  return vec4(dither(c), 1.0);
}
void main(){
  o = look(); if (uUnder > 0.0) { o *= uUnder; return; }
  if (uDof.x > 0.0) o.a = 0.5 + 0.5 * clamp(uDof.x * (1.0 - uDof.y / max(uF - vW.z, 1.0)), -1.0, 1.0);
}`;

// stín telefonu na všem, co je za ním: zaoblený obdélník s měkkým okrajem
const SVS = `${HEAD}uniform vec2 uC, uB, uHalf; uniform float uZ, uBlur; out vec2 p;
void main(){ vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; p = q * (uB + uBlur * 2.4); float c = cos(uZ), s = sin(uZ);
  vec2 w = uC + vec2(p.x * c - p.y * s, p.x * s + p.y * c); gl_Position = vec4(w.x / uHalf.x, -w.y / uHalf.y, 0.0, 1.0); }`;
const SFS = `${HEAD}in vec2 p; out vec4 o; uniform vec2 uB; uniform float uBlur, uRad, uA; uniform vec3 uTone;
${PAINT}
float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){ float d = box(p, uB, min(uRad, min(uB.x, uB.y))) / uBlur, a = uA * exp(-pow(max(d + 1.0, 0.0), 2.0) * 0.62);
  o = vec4(mix(vec3(1.0), uTone, a) + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0); }`;

// skleněná čočka nad válcem se jmény, jako Liquid Glass v iOS: u okraje láme obraz pod sebou, uprostřed ho lehce zvětší a písmena pod ní zbělají
const GFS = `${HEAD}out vec4 o; uniform sampler2D uPic; uniform vec2 uPx; uniform vec4 uG; uniform vec4 uGl; // uG: střed a poloviční rozměry (body plátna, y nahoru); uGl: zaoblení, přítomnost, hustota bodů, posun světla
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float sd(vec2 p){ vec2 q = abs(p) - uG.zw + uGl.x; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uGl.x; }
vec4 pic(vec2 p){ return texture(uPic, p * uPx); }
void main(){
  vec2 px = gl_FragCoord.xy, p = px - uG.xy; float d = sd(p), H = uG.w, one = uGl.z; vec3 c = pic(px).rgb;
  if (uGl.y > 0.001) {
    // stín skla na válci: široký měkký a těsný pod spodní hranou
    float a = 1.0 - smoothstep(-0.55 * H, 0.62 * H, sd(p - vec2(0.05, -0.30) * H)), b = 1.0 - smoothstep(-0.10 * H, 0.13 * H, sd(p - vec2(0.01, -0.055) * H));
    c *= mix(vec3(1.0), vec3(0.42, 0.72, 0.84), (0.42 * a + 0.30 * b) * uGl.y);
    if (d < 1.5 * one) {
      vec2 e = vec2(1.0, 0.0), n = normalize(vec2(sd(p + e.xy) - sd(p - e.xy), sd(p + e.yx) - sd(p - e.yx)) + 1e-5);
      float t = clamp(-d / (0.26 * H), 0.0, 1.0), h = sqrt(max(1.0 - (1.0 - t) * (1.0 - t), 0.0)), slope = (1.0 - t) / max(h, 0.14);
      vec3 T = refract(vec3(0.0, 0.0, -1.0), normalize(vec3(n * slope, 1.0)), 1.0 / 1.24);
      vec2 s = T.xy / max(-T.z, 0.3) * H * (0.07 + 0.16 * h) * uGl.y, q = px + s - p * 0.02 * uGl.y;
      vec4 g0 = pic(q + s * 0.04); vec3 g = vec3(pic(q).r, g0.g, pic(q + s * 0.08).b);
      float letter = smoothstep(0.02, 0.62, g0.a), f = dot(n, normalize(vec2(-0.55 + uGl.w, 0.83))), rim = pow(1.0 - t, 2.6);
      g += vec3(0.10, 0.07, 0.04) * (0.35 + 0.65 * smoothstep(-1.0, 1.0, p.y / H));                  // jemný skleněný nádech
      g = mix(g, vec3(1.0), letter);
      g += rim * (0.04 + 0.22 * pow(max(f, 0.0), 2.2) + 0.14 * pow(max(-f, 0.0), 2.2)) * (1.0 - 0.65 * letter);
      g *= 1.0 - 0.10 * rim * (1.0 - abs(f));
      float line = smoothstep(1.5 * one, 0.35 * one, abs(d + 1.05 * one));                           // čistá tenká skleněná hrana
      g += line * (0.14 + 0.72 * pow(abs(f), 2.2)) * mix(0.55, 0.88, step(0.0, f));
      c = mix(c, min(g, 1.0), smoothstep(0.75 * one, -0.75 * one, d) * uGl.y);
    }
  }
  o = vec4(c + (hash(px) + hash(px.yx + 7.1) - 1.0) / 255.0, 1.0);
}`;

// makro objektiv: co není v rovině ostrosti, rozplyne se do kroužků. Průhlednost obrazu nese, jak moc je bod rozostřený (0,5 = ostrý, víc = za rovinou, míň = před ní).
const EVS = `${HEAD}out vec2 uv; void main(){ uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }`;
const HFS = `${HEAD}in vec2 uv; out vec4 o; uniform sampler2D uPic; uniform float uFull; void main(){ o = texture(uPic, uv); o.a = max(o.a, uFull); }`;
const BFS = `${HEAD}in vec2 uv; out vec4 o; uniform sampler2D uPic; uniform vec2 uPx; uniform float uMax; // uMax: největší kroužek v bodech polovičního obrazu
#define N 72
void main(){
  vec4 c = texture(uPic, uv); float c0 = (c.a - 0.5) * 2.0 * uMax, s0 = abs(c0), tot = 1.0, near = 0.0;
  float R = clamp(max(s0, (0.5 - textureLod(uPic, uv, 4.0).a) * 3.0 * uMax), 0.6, uMax), lod = max(log2(R * 0.21), 0.0), gap = R * 0.13 + 0.3; // stačí hledat tak daleko, jak je bod sám rozostřený, nebo jak přetéká to, co je před ním
  vec3 sum = c.rgb * c.rgb;
  for (int i = 0; i < N; i++) {
    float k = float(i) + 0.5, r = R * sqrt(k / float(N)), a = k * 2.39996323;
    vec4 t = textureLod(uPic, uv + vec2(cos(a), sin(a)) * r * uPx, lod); float s = (t.a - 0.5) * 2.0 * uMax, size = abs(s);
    if (s > c0) size = min(size, s0 * 1.6);                    // co je dál, nesmí přetéct přes ostrou hranu vpředu
    float m = smoothstep(r - gap, r + gap, size) * (1.0 - 0.72 * min(r * r / max(size * size, 0.01), 1.0)); vec3 q = t.rgb * t.rgb; // ke kraji kroužku světla ubývá, tenké písmo se pak nezdvojuje
    sum += mix(sum / tot, q, m); tot += 1.0; near += m * step(s, c0 - 0.6) * smoothstep(0.5, 2.0, size);
  }
  o = vec4(sqrt(sum / tot), clamp(near / float(N) * 3.0, 0.0, 1.0));
}`;
const MFS = `${HEAD}in vec2 uv; out vec4 o; uniform sampler2D uPic, uSoft; uniform vec2 uPx; uniform float uMax; // uMax: největší kroužek v bodech plného obrazu
void main(){
  vec4 c = texture(uPic, uv), b = vec4(0.0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) b += texture(uSoft, uv + vec2(x, y) * uPx * 0.75) * float((2 - abs(x)) * (2 - abs(y))) / 16.0;
  float k = max(smoothstep(0.5, 1.9, abs(c.a - 0.5) * 2.0 * uMax), b.a);
  o = vec4(mix(c.rgb, b.rgb, k) + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0, 1.0);
}`;

// ---------- stůl: v noci na něj svítí jen displej, ve dne slunce ----------
// Bílý štuk stažený hladítkem. Nakreslí se jednou do obrázku: sklon povrchu (r, g), světlost (b), zrno (a); pak se už jen čte. Jedna jednotka = bod telefonu (asi 0,19 mm), vzor na sebe na krajích navazuje.
const WFS = `${HEAD}in vec2 uv; out vec4 o; uniform float uTile;
float h1(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float pn(vec2 u, vec2 k, float z){ k = max(floor(k + 0.5), 1.0); vec2 q = u * k, i = floor(q), f = fract(q); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(h1(mod(i, k) + z), h1(mod(i + vec2(1.0, 0.0), k) + z), f.x), mix(h1(mod(i + vec2(0.0, 1.0), k) + z), h1(mod(i + 1.0, k) + z), f.x), f.y); }
float fb(vec2 u, float k, float z){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * pn(u, vec2(k), z + float(i) * 7.3); k *= 2.0; a *= 0.5; } return s; }
float height(vec2 u){
  float T = uTile; vec2 w = u + 0.085 * vec2(fb(u, 3.0, 1.0) - 0.5, fb(u, 3.0, 9.0) - 0.5);           // ruka s hladítkem nikdy nejede rovně, tahy jsou oblouky
  float big = fb(w, T / 520.0, 3.0) * 30.0 + fb(w, T / 150.0, 21.0) * 4.6, kde = smoothstep(0.38, 0.62, fb(u, T / 400.0, 33.0));
  float tah = mix(pn(vec2(w.x + w.y, w.y), vec2(T / 420.0, T / 34.0), 40.0), pn(vec2(w.x, w.y - 2.0 * w.x), vec2(T / 300.0, T / 24.0), 51.0), kde) * 1.5;
  return big + tah + (pn(u, vec2(T / 5.3), 70.0) + pn(vec2(u.x + u.y, u.x - u.y), vec2(T / 7.9), 74.0)) * 0.20;
}
void main(){
  float e = 1.0 / uTile, a = height(uv), x = height(uv + vec2(e, 0.0)), y = height(uv + vec2(0.0, e)), l = 0.5 + 0.55 * (fb(uv, uTile / 380.0, 80.0) - 0.48) + 0.16 * (pn(uv, vec2(uTile / 6.0), 88.0) - 0.5);
  o = vec4(0.5 + 2.0 * clamp(vec2(a - x, a - y), -0.25, 0.25), clamp(l, 0.0, 1.0), 0.5 * (pn(uv, vec2(uTile / 2.9), 95.0) + pn(vec2(uv.x + uv.y, uv.x - uv.y), vec2(uTile / 4.3), 97.0)));
}`;
// Světlo z displeje na desce se počítá, ne maluje: displej je svítící plocha a každé místo na stole ví, jak velký její kus vidí. Když telefon leží, zbude jen škvíra kolem hran a světlo klouže po štuku.
// Ve dne svítí slunce a obloha: co je ve stínu, to má barvu oblohy. Skrz sklenici s pitím projde světlo tak, jak ho skutečně láme sklo a led (uDrink: osvětlení desky vůči volnému slunci).
const TFS = `${HEAD}in vec2 vQ; out vec4 o;
uniform float uF, uK, uTile, uGap, uDay; uniform vec3 uT, uU, uV, uN, uP, uInk, uL[4], uSun3; uniform vec4 uAmb, uBeam, uGlas; uniform mat3 uR; uniform sampler2D uWood, uDrink; // stůl: bod, osy, kolmice; telefon: poloha a otočení; uL: rohy displeje; uInk: barva a síla světla; uAmb: noční světlo a jak je široké; uBeam: světlo z tlačítka (střed, poloměr, okraj v bodech plátna); uSun3: směr ke slunci v osách stolu; uGlas: kde stojí sklenice, kam padá její stín, měřítko
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 edge(vec3 a, vec3 b){ float x = dot(a, b), y = abs(x), v = (0.8543985 + (0.4965155 + 0.0145206 * y) * y) / (3.4175940 + (4.1616724 + y) * y); return cross(a, b) * (x > 0.0 ? v : 0.5 * inversesqrt(max(1.0 - x * x, 1e-7)) - v); }
float rr(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
const vec3 B = vec3(${(W / 2).toFixed(1)}, ${(H / 2).toFixed(1)}, ${(D0 / 2).toFixed(1)});
${PALMA}
// kolik slunce projde kolem telefonu: paprsek od desky ke slunci buď tělo mine, nebo ne
float mimo(vec3 l, vec3 s){
  float z = abs(s.z) < 1e-3 ? 1e-3 : s.z, a = (-B.z - l.z) / z, b = (B.z - l.z) / z, t0 = max(min(a, b), 0.0), t1 = min(max(a, b), t0 + 1100.0), d = 1e4; if (t1 <= t0) return 1.0;
  for (int i = 0; i < 6; i++) { float t = mix(t0, t1, (float(i) + 0.5) / 6.0); d = min(d, rr(l.xy + s.xy * t, B.xy - 1.0, 77.0) / (1.4 + t * 0.012)); }
  return smoothstep(-1.0, 1.0, d);
}
const vec3 NEBE = vec3(0.190, 0.555, 0.800), SLUNCE = vec3(0.985, 0.972, 0.948);
vec3 den(vec2 p, vec3 l, vec4 t, float near){
  vec3 s = uSun3; vec2 k = (t.xy - 0.5) * 0.5; float sun = max(1.0 + dot(k, s.xy) / s.z * 1.15, 0.0) * mimo(l, normalize((uU * s.x + uV * s.y + uN * s.z) * uR)) * palmy(p);
  vec3 pit = vec3(1.0); float mlha = 0.0; vec2 q = (p - uGlas.xy) / uGlas.w, dir = vec2(cos(uGlas.z), sin(uGlas.z)); q = vec2(dot(q, vec2(dir.y, -dir.x)) / uVitr.w, dot(q, dir) * s.z / length(s.xy) / 1.19175); q = (q * 0.0188 + vec2(6.6, 1.2)) / vec2(13.6, 19.125);
  q += vec2(sin(q.y * 34.0 + uVitr.z * 1.1), cos(q.x * 37.0 + uVitr.z * 1.5)) * 0.0042 * smoothstep(0.262, 0.36, q.x) * smoothstep(0.71, 0.61, q.x) * smoothstep(0.25, 0.33, q.y) * smoothstep(0.62, 0.50, q.y);
  if (uPalmy > 0.0 && q.x > 0.0 && q.x < 1.0 && q.y < 1.0) { vec3 d = texture(uDrink, vec2(q.x, max(q.y, 0.002))).rgb; float e = smoothstep(0.0, 0.05, q.x) * smoothstep(1.0, 0.95, q.x) * smoothstep(-0.005, 0.004, q.y) * smoothstep(1.0, 0.97, q.y); pit = mix(vec3(1.0), d * d * 4.0, e * uPalmy); d = textureLod(uDrink, q, 4.6).rgb; mlha = clamp((d.b - d.r) * 1.9, 0.0, 1.0) * e * uPalmy * (1.0 - smoothstep(0.55, 0.9, pit.r)); }
  float modra = max(clamp(pit.b - pit.r, 0.0, 1.0), mlha * 0.72), ao = 1.0 - 0.55 * exp(-near / 9.0) - 0.17 * exp(-near / 70.0);
  vec3 c = NEBE * (1.0 - modra * vec3(0.90, 0.06, -0.12)) + (SLUNCE - NEBE) * sun * pit;
  c *= ao * (0.968 + 0.064 * (t.z - 0.5) + 0.05 * (t.w - 0.5));
  return mix(c, 1.0 - 0.2 * exp((0.8 - c) * 2.4), step(0.8, c));
}
void main(){
  vec3 C = vec3(0.0, 0.0, uF), d = vec3(vQ, -uF), h = C + d * (dot(uT - C, uN) / dot(d, uN)), w = h - uT, v = normalize(-d), Z = uR[2];
  vec2 p = vec2(dot(w, uU), dot(w, uV)) / uK; vec4 t = texture(uWood, p / uTile);
  vec3 l = (h - uP) * uR / uK, c = vec3(0.0); float near = length(vec2(max(rr(l.xy, B.xy, 78.0), 0.0), max(abs(l.z) - B.z, 0.0))), F = uBeam.z > 0.0 ? 1.0 - smoothstep(uBeam.z - uBeam.w, uBeam.z, length(gl_FragCoord.xy - uBeam.xy)) : 0.0, G = max(uDay, smoothstep(0.34, 1.0, F));
  if (G < 1.0) {
    vec3 n = normalize(uN + (uU * (t.x - 0.5) + uV * (t.y - 0.5)) * 1.1), P = vec3(0.0); float flatly = smoothstep(0.978, 0.9976, -dot(Z, uN)), E = 0.0, S = 0.0;
    if (uInk.b > 0.0) {
      if (flatly > 0.0) { // leží: nekonečně dlouhá škvíra podél nejbližší hrany
        vec2 q = abs(l.xy) - B.xy + 3.0 + 78.0, g = (q.x > 0.0 && q.y > 0.0 ? normalize(q) : q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0)) * sign(l.xy);
        float s = rr(l.xy, B.xy - 3.0, 78.0), gap = max(l.z - B.z + uGap, 1.0), far = s + 2.0 * mix(B.y, B.x, abs(g.x)), a = inversesqrt(gap * gap + s * s), b = inversesqrt(gap * gap + far * far);
        P = 0.5 * flatly * mix(0.34, 1.35, smoothstep(-0.75, 0.80, l.y / B.y)) * ((uR[0] * g.x + uR[1] * g.y) * -gap * (a - b) + uN * (far * b - s * a));
      }
      if (flatly < 1.0 && dot(h - uL[0], Z) > 0.0) { // je ve vzduchu: přesně to, co z displeje na tohle místo dopadne
        vec3 a = normalize(uL[0] - h), b = normalize(uL[1] - h), c = normalize(uL[2] - h), e = normalize(uL[3] - h), q = edge(a, b) + edge(b, c) + edge(c, e) + edge(e, a);
        P += (1.0 - flatly) * q * (dot(q, a + b + c + e) < 0.0 ? -1.0 : 1.0);
      }
      E = max(dot(P, n), 0.0);
    }
    float tone = 0.86 + 0.16 * (t.z - 0.5) + 0.10 * (t.w - 0.5);
    c = tone * (uInk * E + uAmb.rgb * exp(-dot(p, p) / (uAmb.w * uAmb.w)) * (0.86 + 1.3 * dot(t.xy - 0.5, vec2(-0.5, -0.8))) * (1.0 - 0.80 * exp(-near / 40.0)));
    c = 1.0 - exp(-c * 1.35);
  }
  if (F > 0.0 || uDay > 0.0) { // světlo se rozlévá: nejdřív modré, za ním den
    vec3 blue = vec3(0.0, 0.543, 0.913) * (0.92 + 0.2 * dot(t.xy - 0.5, vec2(-1.0, -1.6)));
    c = mix(mix(c, blue, smoothstep(0.0, 0.42, F) * step(uDay, 0.999)), G > 0.0 ? den(p, l, t, near) : c, G);
  }
  o = vec4(pow(c, vec3(1.0 / 2.2)) + (hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 7.1) - 1.0) / 255.0, 1.0);
}`;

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
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: innerWidth > 900, premultipliedAlpha: true, powerPreference: 'high-performance' });
  if (!gl) return null;
  const compile = (list) => { // všechny programy se zadají najednou, ať je grafika může překládat souběžně, a teprve pak se čeká na výsledek
    const made = list.map(([vs, fs]) => {
      const p = gl.createProgram(), parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([t, src]) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return s; });
      gl.linkProgram(p); return { p, parts };
    });
    return made.map(({ p, parts }) => {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(parts.map((s) => gl.getShaderInfoLog(s)).join(' ') || gl.getProgramInfoLog(p));
      const u = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
      return { p, u };
    });
  };
  let table = null, wood = null, palm = null, drink = null, venku = false, lom = 0; // stůl se připraví, až když se k němu blíží; palm a drink: stíny palmy a sklenice, venku: jsou stažené
  let room, letter, cast, drum, shade, glass, main, half, blur, blend, mesh, vao, empty, mask, under, small, bokeh, floor, dark, rich, view = null, lost = false, maskClean = false;
  const soft = { on: false, ok: 0, f: null, w: 0, h: 0 }; // plátno s vyhlazenými hranami, viz softer(); ok: 0 ještě nezkoušeno, 1 umí, -1 neumí
  const abc = { E: 0, tex: null, g: new Map(), rows: [], img: null, size: [1, 1], h: 1, base: 0, ctx: document.createElement('canvas').getContext('2d') };
  const buffer = (type, data) => { gl.bindBuffer(type, gl.createBuffer()); gl.bufferData(type, data, gl.STATIC_DRAW); };
  const init = () => {
    [room, letter, cast, drum, shade, glass, main, half, blur, blend] = compile([[RVS, RFS], [LVS, LFS], [CVS, CFS], [RVS, DFS], [SVS, SFS], [RVS, GFS], [VS, FS], [EVS, HFS], [EVS, BFS], [EVS, MFS]]);
    rich = gl.getExtension('EXT_color_buffer_float') ? gl.RGBA16F : gl.RGBA8; // víc odstínů pro rozostření: tmavý přechod by se jinak rozpadl na schody
    mesh = mesh || buildPhone();
    vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    buffer(gl.ARRAY_BUFFER, mesh.v); buffer(gl.ELEMENT_ARRAY_BUFFER, mesh.i);
    [[0, 3, 0], [1, 3, 12], [2, 1, 24]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 28, o); });
    empty = gl.createVertexArray(); gl.bindVertexArray(null);
    mask = { t: null, f: gl.createFramebuffer(), w: 0, h: 0 }; under = { ...mask, f: gl.createFramebuffer() }; small = { ...mask, f: gl.createFramebuffer() }; bokeh = { ...mask, f: gl.createFramebuffer() }; floor = { ...mask, f: gl.createFramebuffer(), top: 0 }; maskClean = false;
    dark = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, dark); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); // když displej kreslí stránka
    gl.useProgram(main.p); ['uScr', 'uTile', 'uPop', 'uPalm'].forEach((n, k) => gl.uniform1i(main.u[n], k + 1)); gl.uniform1f(main.u.uDay, -1); gl.useProgram(blend.p); gl.uniform1i(blend.u.uSoft, 1); gl.useProgram(room.p); gl.uniform1i(room.u.uFloor, 1);
    table = wood = palm = drink = null; venku = false; gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, dark); gl.activeTexture(gl.TEXTURE0);
    if (view) { const { src } = view; view = null; show(src); } // po ztrátě grafiky: staré obrazy zmizely s ní, nahrát znovu
    Object.assign(soft, { f: null, b: null, w: 0, h: 0 });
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
    const { ctx } = abc, pad = Math.ceil(PAD * E), list = [...new Set((chars + 'Hallo').replace(/\s/g, ''))], word = 'Podrž';
    Object.assign(abc, { E, img: null, base: pad + Math.ceil(UP * E) }); abc.h = abc.base + Math.ceil(DOWN * E) + pad;
    const body = { ch: BODY.ch, w: Math.ceil(E * W / H) + 2 * pad, ox: pad, x0: 0, x1: W / H, y0: 0, y1: 1 };
    const plain = () => { // plátno umí stejně široké písmo jako stránka
      abc.img = null; ctx.font = FONT(E);
      place([body, ...list.map((ch) => { const m = ctx.measureText(ch), l = Math.ceil(m.actualBoundingBoxLeft), r = Math.ceil(m.actualBoundingBoxRight); return { ch, w: l + r + 2 * pad, ox: pad + l, x0: -l / E, x1: r / E, y0: -m.actualBoundingBoxDescent / E, y1: m.actualBoundingBoxAscent / E }; })]);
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
    place([{ ...body }, ...list.map((ch) => { ruler.textContent = ch; return { ch, w: Math.ceil(ruler.getBoundingClientRect().width) + 2 * (pad + over), ox: pad + over }; })]);
    const draw = (row) => new Promise((ok, no) => {
      const i = new Image(), esc = (c) => c.replace(/[&<>]/g, (x) => `&#${x.charCodeAt(0)};`);
      i.onload = () => ok(i); i.onerror = no;
      i.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${ATLAS}" height="${abc.h}"><g font-family="${FAMILY}" font-weight="800" font-stretch="expanded" font-size="${E}" fill="#fff">${row.map((G) => (G.ch === BODY.ch ? `<rect x="${G.x + G.ox}" y="${abc.base - E}" width="${E * W / H}" height="${E}" rx="${E * 74 / H}"/>` : `<text x="${G.x + G.ox}" y="${abc.base}">${esc(G.ch)}</text>`)).join('')}</g></svg>`)}`;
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
      if (img) ctx.drawImage(img[k], 0, 0, AW, h); else row.forEach((G) => { if (G.ch !== BODY.ch) { ctx.fillText(G.ch, G.x + G.ox, base); return; } ctx.beginPath(); ctx.roundRect(G.x + G.ox, base - E, E * W / H, E, E * 74 / H); ctx.fill(); });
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
  function sized(b, w, h, format, levels = 1) { // obraz mimo obrazovku: maska stínů (jsou měkké, stačí třetinová) a válec pod sklem
    if (b.w === w && b.h === h) return;
    if (b.t) gl.deleteTexture(b.t);
    b.t = gl.createTexture(); b.w = w; b.h = h; gl.bindTexture(gl.TEXTURE_2D, b.t); gl.texStorage2D(gl.TEXTURE_2D, levels, format, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, b.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, b.t, 0);
  }
  // Telefon za pohybu hrany nevyhlazuje, šetří tím výkon. Když se obraz zastaví, nakreslí se jednou i s vyhlazenými hranami: bokem, a hotový se přenese do plátna.
  function softer(w, h) {
    if (!soft.f) { soft.f = gl.createFramebuffer(); soft.b = [gl.createRenderbuffer(), gl.createRenderbuffer()]; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, soft.f);
    if (soft.w === w && soft.h === h) return;
    soft.w = w; soft.h = h;
    [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].forEach(([format, at], k) => {
      gl.bindRenderbuffer(gl.RENDERBUFFER, soft.b[k]); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, format, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, soft.b[k]);
    });
  }
  const quad = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  /** Hotový ostrý obraz: vyhladit hrany, zmenšit, rozostřit a složit zpátky. Rozostřuje se jen výřez `box` (body stránky: vlevo, nahoře, vpravo, dole), kolem něj je hladké pozadí. */
  function lensBlur(most, box) {
    const w = canvas.width, h = canvas.height, w2 = w >> 1, h2 = h >> 1, one = w / vw;
    const [x0, y0, x1, y1] = [Math.max(0, box[0]), Math.max(0, box[1]), Math.min(vw, box[2]), Math.min(vh, box[3])], cut = (q) => gl.scissor(Math.floor(x0 * q), Math.floor((vh - y1) * q), Math.max(1, Math.ceil((x1 - x0) * q)), Math.max(1, Math.ceil((y1 - y0) * q)));
    const pass = (P, to, tw, th) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.viewport(0, 0, tw, th); gl.useProgram(P.p); };
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, soft.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, under.f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(empty); gl.activeTexture(gl.TEXTURE0);
    sized(small, w2, h2, rich, 4); sized(bokeh, w2, h2, rich);
    pass(half, null, w, h); gl.bindTexture(gl.TEXTURE_2D, under.t); gl.uniform1f(half.u.uFull, 1); gl.drawArrays(gl.TRIANGLES, 0, 3); // ostrý obraz rovnou do plátna, rozostřený výřez ho pak překryje
    pass(half, small.f, w2, h2); gl.uniform1f(half.u.uFull, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, small.t); gl.generateMipmap(gl.TEXTURE_2D);
    gl.enable(gl.SCISSOR_TEST); cut(one / 2);
    pass(blur, bokeh.f, w2, h2); gl.uniform2f(blur.u.uPx, 1 / w2, 1 / h2); gl.uniform1f(blur.u.uMax, most * one / 2); gl.drawArrays(gl.TRIANGLES, 0, 3);
    cut(one); pass(blend, null, w, h); gl.bindTexture(gl.TEXTURE_2D, under.t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, bokeh.t); gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(blend.u.uPx, 1 / w2, 1 / h2); gl.uniform1f(blend.u.uMax, most * one); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST);
    gl.bindVertexArray(null);
    if (!soft.ok) soft.ok = gl.getError() ? -1 : 1; // kdyby to prohlížeč neuměl, příští snímek bude bez rozostření
  }
  /** Obraz displeje pro záběry zblízka: { all, tile: [plátno, x, y, š, v], pop: [plátno, x, y, š, v] }; null ho zahodí i s pomocnými obrazy. */
  function show(src) {
    if (view) [view.all, view.tile, view.pop].forEach((t) => gl.deleteTexture(t));
    if (!src) {
      view = null;
      [under, small, bokeh].forEach((b) => { if (b.t) gl.deleteTexture(b.t); b.t = null; b.w = b.h = 0; });
      if (soft.b && innerWidth > 900) { soft.b.forEach((b) => gl.deleteRenderbuffer(b)); gl.deleteFramebuffer(soft.f); Object.assign(soft, { f: null, b: null, w: 0, h: 0 }); }
      return;
    }
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic'), load = (cv) => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      if (aniso) gl.texParameteri(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 16);
      return t;
    };
    gl.activeTexture(gl.TEXTURE0);
    view = { src, all: load(src.all), tile: load(src.tile[0]), pop: load(src.pop[0]), tileB: src.tile.slice(1), popB: src.pop.slice(1) };
  }
  function outdoors() { // stíny palmy a sklenice: dva malé obrázky, stáhnou se až u stolu
    if (venku) return; venku = true;
    const grab = async (src, format, internal, put) => {
      const i = new Image(); i.src = src; try { await i.decode(); } catch { return; } if (lost) { venku = false; return; }
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, internal, format, gl.UNSIGNED_BYTE, i); gl.generateMipmap(gl.TEXTURE_2D);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      put(t);
    };
    grab('img/stin-palma.webp', gl.RED, gl.R8, (t) => { palm = t; }); grab('img/stin-drink.webp', gl.RGB, gl.RGB8, (t) => { drink = t; });
  }
  function carpenter(tile, size) { // přeloží program stolu a jednou nakreslí štuk
    if (table && wood.tile === tile) return;
    let saw; outdoors(); [table, saw] = table ? [table, compile([[EVS, WFS]])[0]] : compile([[RVS, TFS], [EVS, WFS]]);
    gl.useProgram(table.p); gl.uniform1i(table.u.uPalm, 4); gl.uniform1i(table.u.uDrink, 5);
    if (wood) gl.deleteTexture(wood.t);
    wood = { t: null, f: gl.createFramebuffer(), w: 0, h: 0, tile };
    sized(wood, size, size, gl.RGBA8, 1 + Math.log2(size)); gl.viewport(0, 0, size, size); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    gl.useProgram(saw.p); gl.uniform1f(saw.u.uTile, tile); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, wood.t); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic'); if (aniso) gl.texParameteri(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    gl.deleteProgram(saw.p); gl.deleteFramebuffer(wood.f); gl.bindFramebuffer(gl.FRAMEBUFFER, null); maskClean = false;
  }
  return {
    show, get ready() { return Boolean(view); },
    /** Připraví stůl předem, ať první záběr neškubne. */
    prep(tile, size) { if (!lost) carpenter(tile, size); },
    /** Nakreslí jen jeden bod: grafika si při tom připraví všechno, co by jinak brzdilo první snímek. */
    dot(draw) { if (lost) return; gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, 1, 1); draw(); gl.disable(gl.SCISSOR_TEST); },
    /**
     * Telefon na stole. t = { at, u, v, n: bod, osy a kolmice desky, tile, size: dlaždice štuku, ink: světlo displeje, gap: škvíra pod ležícím telefonem, amb: noční světlo, spill: co z desky svítí telefonu na boky, dim,
     *   beam: [x, y, poloměr, okraj] světlo z tlačítka v bodech obrazovky nebo null, day: 0–1 kolik je dne, sun: směr ke slunci v osách stolu, listy: [[x, y, úhel, velikost], …], vitr: [ohyb, ohyb, čas, jak je sklenice úzká], glas: [x, y, úhel, měřítko] }, s = poloha telefonu (k: měřítko, press: tlačítko)
     */
    table(t, s) {
      if (lost) return;
      carpenter(t.tile, t.size);
      const half = [vw / 2, vh / 2], R = rotation(s.rx, s.ry, s.rz), P = [s.x, s.y, s.z || 0], at = (x, y, z) => [0, 1, 2].map((c) => (R[c * 3] * x + R[c * 3 + 1] * y + R[c * 3 + 2] * z) * s.k + P[c]);
      const fine = soft.on && soft.ok >= 0; if (fine) softer(canvas.width, canvas.height); else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.activeTexture(gl.TEXTURE0);
      let { u } = table; gl.useProgram(table.p); gl.bindVertexArray(empty); gl.bindTexture(gl.TEXTURE_2D, wood.t);
      gl.uniform2f(u.uHalf, ...half); gl.uniform1f(u.uZoom, 1); gl.uniform1f(u.uF, s.f); gl.uniform1f(u.uK, s.k); gl.uniform1f(u.uTile, t.tile); gl.uniform1f(u.uGap, t.gap);
      gl.uniform3f(u.uT, ...t.at); gl.uniform3f(u.uU, ...t.u); gl.uniform3f(u.uV, ...t.v); gl.uniform3f(u.uN, ...t.n); gl.uniform3f(u.uP, ...P); gl.uniform3f(u.uInk, ...t.ink); gl.uniform4f(u.uAmb, ...t.amb); gl.uniformMatrix3fv(u.uR, true, R);
      const dw = canvas.width / vw, bm = t.beam ? [t.beam[0] * dw, canvas.height - t.beam[1] * dw, t.beam[2] * dw, t.beam[3] * dw] : [0, 0, 0, 1], out = lom = palm && drink ? Math.min(1, lom + (t.day || t.beam ? 0.05 : 1)) : 0;
      const palms = (w) => { gl.uniform1f(w.uPalmy, out); gl.uniform4fv(w['uList[0]'], t.listy.flat()); gl.uniform4f(w.uVitr, ...t.vitr); gl.uniform1f(w.uDay, t.day); };
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, palm || dark); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, drink || dark); gl.activeTexture(gl.TEXTURE0);
      palms(u); gl.uniform4f(u.uBeam, ...bm); gl.uniform3f(u.uSun3, ...t.sun); gl.uniform4f(u.uGlas, ...t.glas);
      const [x, y, z] = [SCREEN.w / 2, SCREEN.h / 2, D0 / 2]; gl.uniform3fv(u['uL[0]'], [at(-x, -y, z), at(x, -y, z), at(x, y, z), at(-x, y, z)].flat());
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      ({ u } = main); gl.useProgram(main.p); gl.bindVertexArray(vao); gl.enable(gl.DEPTH_TEST);
      gl.uniformMatrix3fv(u.uR, true, R); gl.uniform3f(u.uT, ...P); gl.uniform1f(u.uK, s.k); gl.uniform1f(u.uF, s.f); gl.uniform2f(u.uHalf, ...half); gl.uniform1f(u.uPress, s.press || 0); gl.uniform1f(u.uLit, 1); gl.uniform2f(u.uSun, 0, 0); gl.uniform1f(u.uDeep, 1); gl.uniform4f(u.uWave, ...bm);
      palms(u); { const o = [0, 1, 2].map((i) => t.u[i] * t.sun[0] + t.v[i] * t.sun[1] + t.n[i] * t.sun[2]); gl.uniform3f(u.uSol, o[0], -o[1], o[2]); } gl.uniform3f(u.uTU, ...t.u); gl.uniform3f(u.uTV, ...t.v); gl.uniform3f(u.uT0, ...t.at); gl.uniform1f(u.uTK, s.k);
      gl.uniform1f(u.uY, 0); gl.uniform1f(u.uUnder, 0); gl.uniform1f(u.uWhite, 0); gl.uniform1f(u.uPaper, 0); gl.uniform1f(u.uNight, 1); gl.uniform1f(u.uSheen, s.sheen ?? 1); gl.uniform1f(u.uDim, t.dim); gl.uniform3f(u.uSpill, ...t.spill); gl.uniform4f(u.uTab, ...t.n, t.n[0] * t.at[0] + t.n[1] * t.at[1] + t.n[2] * t.at[2]);
      for (let k = 1; k < 4; k++) { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, dark); } gl.activeTexture(gl.TEXTURE0); gl.uniform4f(u.uShow, 0, 0, 0, 1); gl.uniform2f(u.uDof, 0, 1);
      gl.drawElements(gl.TRIANGLES, mesh.i.length, gl.UNSIGNED_SHORT, 0); gl.uniform1f(u.uDay, -1); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(null);
      if (fine) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, soft.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); gl.blitFramebuffer(0, 0, soft.w, soft.h, 0, 0, soft.w, soft.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); if (!soft.ok) { soft.ok = gl.getError() ? -1 : 1; if (soft.ok < 0) this.table(t, s); } }
    },
    alphabet,
    /** Rozměry znaku a slova v násobcích velikosti písma. */
    set(word, track = -0.032) {
      const at = widths(word);
      const list = [...word].map((ch, i) => { const g = abc.g.get(ch); return g && { ch, x: at[i] + track * i, x0: g.x0, x1: g.x1, y0: g.y0, y1: g.y1 }; }).filter(Boolean);
      return { list, x0: list[0].x + list[0].x0, x1: list.at(-1).x + list.at(-1).x1, up: Math.max(...list.map((l) => l.y1)) };
    },
    /**
     * Znaménko nad písmenem jako samostatná věc: kde ho od písmene oddělit (cut), kde má těžiště, jaký je jeho obrys pro dopad na zem a jak těžko se točí.
     * Bez `plain` je to celý znak (tečka). Vše v násobcích velikosti písma.
     */
    mark(ch, plain) {
      const g = abc.g.get(ch), { E } = abc, lv = 2, n = 1 << lv, X = g.x >> lv, Y = Math.round(g.y / n), w = g.w >> lv, h = g.h >> lv, d = new Uint8Array(w * h * 4), f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, abc.tex, lv);
      gl.readPixels(X, Y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f);
      const at = (x, y) => [((X + x + 0.5) * n - g.x - g.ox) / E, (g.base - ((Y + y + 0.5) * n - g.y)) / E], full = (y) => { for (let x = 0; x < w; x++) if (d[(y * w + x) * 4] > 70) return true; return false; };
      let cut = g.y0 - 0.02;
      if (plain) { // první prázdný řádek nad obyčejným písmenem a poslední před znaménkem
        const top = abc.g.get(plain).y1; let y = Math.round((g.base - (top - 0.02) * E) / n), a = 0;
        while (y > 0 && full(y)) y--;
        a = y; while (y > 0 && !full(y)) y--;
        cut = y > 0 ? (at(0, a)[1] + at(0, y)[1]) / 2 : top + 0.02;
      }
      let m = 0, cx = 0, cy = 0; const pts = [], in_ = [];
      for (let y = 0; y < h; y++) {
        let a = -1, b = -1; if (at(0, y)[1] < cut) break;
        for (let x = 0; x < w; x++) if (d[(y * w + x) * 4] > 110) { const [px, py] = at(x, y); m++; cx += px; cy += py; in_.push([px, py]); if (a < 0) a = x; b = x; }
        if (a >= 0) pts.push(at(a - 0.5, y), at(b + 0.5, y));
      }
      cx /= m; cy /= m;
      const J = in_.reduce((q, [x, y]) => q + (x - cx) ** 2 + (y - cy) ** 2, 0) / m;
      pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const half = (list) => { const o = []; for (const q of list) { while (o.length > 1 && (o.at(-1)[0] - o.at(-2)[0]) * (q[1] - o.at(-2)[1]) - (o.at(-1)[1] - o.at(-2)[1]) * (q[0] - o.at(-2)[0]) <= 1e-9) o.pop(); o.push(q); } o.pop(); return o; };
      let hull = [...half(pts), ...half([...pts].reverse())];
      while (hull.length > 16) { // vynechá vždy vrchol, který obrysu chybí nejmíň
        const area = hull.map((q, i) => { const a = hull.at(i - 1), b = hull[(i + 1) % hull.length]; return Math.abs((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])); });
        hull.splice(area.indexOf(Math.min(...area)), 1);
      }
      hull = hull.map(([x, y]) => [x - cx, y - cy]);
      return { cut, cx, cy, J, hull, rx: Math.max(...hull.map((q) => Math.abs(q[0]))), ry: Math.max(...hull.map((q) => Math.abs(q[1]))) };
    },
    resize(w, h, ratio, smooth) {
      vw = w; vh = h; soft.on = !!smooth;
      dpr = Math.min(ratio, Math.sqrt(4.6e6 / (w * h))); // velké obrazovky: strop na počet bodů
      const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; maskClean = false; }
    },
    /**
     * r = { f, floor, wall, cove, stand: z stojících slov, zoom, lit, aim: [x, y], size, drum: [y, z, poloměr], glass: { x, y, w, h, r, k, tilt } skleněná čočka nad válcem v bodech obrazovky, flat: [r, g, b, a], white: 0–1 bílé studio, deep: kolik ze studia zbude v noci, wave: [x, y, poloměr, šířka okraje] světlo z tlačítka v bodech obrazovky, lamp: [x, y, z, síla, směr xyz] }
     * letters = [{ ch, on: 0 stojí na podlaze | 1 na stěně | 2 na válci, x, s, k, h, lean, sy, sx, ink: [r, g, b, nátěr], alpha, part: [od, do], turn: [cos, sin, x, y], z }]: x účaří,
     * part = jen pruh znaku (háček bez písmene), turn = otočení kolem bodu, z = vlastní hloubka místo r.stand,
     * s = výška účaří nad podlahou, na stěně y, na válci délka oblouku od nejbližšího místa; k a h = šířka a výška písma (na stěně jde výška dolů, h < 0)
     * s = poloha telefonu nebo null
     */
    render(r, letters, s) {
      if (lost) return;
      const half = [vw / 2, vh / 2], L = r.lamp || [0, 0, 0, 0, 0, 0, 1], D = r.drum, lens = D && r.glass?.k > 0.001 ? r.glass : null;
      const dw = canvas.width / vw, wv = r.wave ? [r.wave[0] * dw, canvas.height - r.wave[1] * dw, r.wave[2] * dw, r.wave[3] * dw] : [0, 0, 0, 1], deep = r.deep ?? 0.1, sun = r.sun || [0, 0], day = r.wave ? Math.min(1, r.wave[2] / (0.6 * vh)) : 0, low = r.wave ? (1 - Math.min(1, r.wave[2] / (1.25 * Math.max(vw * 0.6, vh)))) ** 1.6 : 0; // low: světlo je ještě nízko u tlačítka, stín je dlouhý
      const scene = ({ u }) => { // společné údaje o studiu; co program nepoužívá, to WebGL přeskočí
        gl.uniform4f(u.uLamp, L[0], L[1], L[2], L[3]); gl.uniform3f(u.uLampN, L[4], L[5], L[6]); gl.uniform1f(u.uSize, r.size);
        gl.uniform2f(u.uHalf, ...half); gl.uniform1f(u.uZoom, r.zoom || 1); gl.uniform1f(u.uF, r.f); gl.uniform2f(u.uAim, ...r.aim); gl.uniform1f(u.uLit, r.lit); gl.uniform1f(u.uDeep, deep); gl.uniform4f(u.uWave, ...wv); gl.uniform2f(u.uSun, ...sun);
        gl.uniform1f(u.uY, r.floor); gl.uniform1f(u.uZw, r.wall); gl.uniform1f(u.uRc, r.cove); gl.uniform1f(u.uZs, r.stand); gl.uniform1f(u.uWhite, r.white || 0);
        gl.uniform4f(u.uFlat, ...(r.flat || [0, 0, 0, 0])); gl.uniform3f(u.uDrum, ...(D || [0, 0, 1]));
      };
      const [AW, AH] = abc.size, { E } = abc;
      const strip = ({ u }, l, grow) => { // jeden znak: políčko v abecedě, místo a tvar
        const g = abc.g.get(l.ch); if (!g) return;
        if ((l.on || 0) < 1.5) {
          const z = (l.on || 0) > 0.5 ? -r.wall : (l.z ?? r.stand);
          const persp = (r.f / Math.max(1, r.f - z)) * (r.zoom || 1);
          const pad = (grow > 0.1 ? 0.9 : 0.35) * l.k * persp;
          const x0 = (l.x + g.x0 * l.k) * persp, x1 = (l.x + g.x1 * l.k) * persp;
          if (Math.max(x0, x1) < -half[0] - pad || Math.min(x0, x1) > half[0] + pad) return;
        }
        gl.uniform4f(u.uUV, (g.x + g.ox) / AW, (g.y + g.base) / AH, E / AW, -E / AH);
        const [from, to] = l.part || [-9, 9], T = l.turn;
        gl.uniform4f(u.uCell, (1 - g.ox) / E, Math.max((g.base - g.h + 1) / E, from), (g.w - 1 - g.ox) / E, Math.min((g.base - 1) / E, to));
        // předloha stínu smí sahat i za hranu pruhu, tam ji zastaví uCell; samotné písmeno se na hraně pruhu uřízne
        gl.uniform4f(u.uBox, g.x0 - grow, grow > 0.1 ? Math.max(g.y0, from) - grow : Math.max(g.y0 - grow, from), g.x1 + grow, grow > 0.1 ? Math.min(g.y1, to) + grow : Math.min(g.y1 + grow, to));
        gl.uniform4f(u.uTurn, T ? T[0] : 1, T ? T[1] : 0, T ? T[2] : 0, T ? T[3] : 0); gl.uniform1f(u.uZs, l.z ?? r.stand);
        gl.uniform4f(u.uAt, l.x, l.s, l.k, l.h ?? l.k); gl.uniform3f(u.uForm, l.lean || 0, l.sy ?? 1, l.sx ?? 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 2 * (ROWS + 1));
      };
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(empty); gl.activeTexture(gl.TEXTURE0);
      // stíny slov: všechny do jedné masky, kde se překrývají, platí ten tmavší
      if (!D) {
        const casting = r.cast ? [...letters, ...r.cast] : letters, mw = Math.ceil(canvas.width / 3), mh = Math.ceil(canvas.height / 3);
        if (mask.w !== mw || mask.h !== mh) { sized(mask, mw, mh, gl.R8); maskClean = false; }
        if (casting.length || !maskClean) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, mask.f); gl.viewport(0, 0, mw, mh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
          if (casting.length) {
            gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.useProgram(cast.p); scene(cast); gl.uniform1f(cast.u.uE, E); gl.bindTexture(gl.TEXTURE_2D, abc.tex);
            for (const l of casting) { gl.uniform1f(cast.u.uKind, l.on || 0); gl.uniform1f(cast.u.uFoot, l.part ? 0 : 1); gl.uniform1f(cast.u.uAlpha, l.fade ?? 1); strip(cast, l, l.on ? 0.3 : 0.26); }
            gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
          }
          maskClean = casting.length === 0;
        }
      }
      const M = s && !lens && s.film && s.film.show > 0.001 ? s.film : null, dof = M && soft.ok >= 0 && M.blur > 0.3 ? M.blur : 0, most = 34 * Math.max(0.55, vw / 1710); // most: největší kroužek v bodech stránky
      const body = (under) => { // telefon: poloha, světlo a displej; `under` nad nulou = odraz v podlaze
        gl.useProgram(main.p); gl.bindVertexArray(vao);
        gl.uniformMatrix3fv(main.u.uR, true, rotation(s.rx, s.ry, s.rz));
        gl.uniform3f(main.u.uT, s.x, s.y, s.z || 0); gl.uniform1f(main.u.uK, s.k); gl.uniform1f(main.u.uF, s.f);
        gl.uniform2f(main.u.uHalf, ...half); gl.uniform1f(main.u.uPress, s.press || 0); gl.uniform1f(main.u.uLit, r.lit); gl.uniform2f(main.u.uSun, ...sun); gl.uniform1f(main.u.uDeep, deep); gl.uniform4f(main.u.uWave, ...(under ? wv.map((x) => x / 2) : wv)); gl.uniform1f(main.u.uY, r.floor); gl.uniform1f(main.u.uUnder, under); gl.uniform1f(main.u.uWhite, r.white || 0); gl.uniform1f(main.u.uPaper, s.paper || 0);
        gl.uniform1f(main.u.uNight, s.night || 0); gl.uniform1f(main.u.uSheen, s.sheen ?? 1); gl.uniform1f(main.u.uDim, 1); gl.uniform3f(main.u.uSpill, 0, 0, 0);
        [view?.all, view?.tile, view?.pop].forEach((t, k) => { gl.activeTexture(gl.TEXTURE1 + k); gl.bindTexture(gl.TEXTURE_2D, t || dark); }); gl.activeTexture(gl.TEXTURE0);
        gl.uniform4f(main.u.uShow, M ? M.show : 0, M ? M.flash || 0 : 0, M ? M.shift || 0 : 0, M ? M.pop ?? 1 : 1); gl.uniform4f(main.u.uTileB, ...(view?.tileB || [0, 0, 1, 1])); gl.uniform4f(main.u.uPopB, ...(view?.popB || [0, 0, 1, 1])); gl.uniform2f(main.u.uDof, dof / most, M ? M.focus : 1);
      };
      // odraz v podlaze: stojící slova vzhůru nohama do obrazu, který má jen pruh od jejich paty dolů
      const q = 0.5 * canvas.width / vw, tall = D || !(r.gloss > 0) ? [] : letters.filter((l) => (l.on || 0) < 0.5), down = s && !D && r.gloss > 0 ? s.ground || 0 : 0, n = down > 0.01 ? rotation(s.rx, s.ry, s.rz) : null, side = n ? [s.x, (W / 2) * s.k * Math.abs(n[0]) + (D0 / 2) * s.k * Math.abs(n[2]) + 6, n[6] / n[0], (D0 / 2) * s.k * n[8] + (s.z || 0) - r.stand] : [0, 0, 0, 0],
        back0 = r.stand - (n ? side[1] * Math.abs(side[2]) + D0 * s.k : 0), foot = Math.max(0, vh / 2 - r.floor * (r.f / (r.f - back0)) * (r.zoom || 1)), shine = (tall.length > 0 || down > 0.01) && foot > 2;
      if (shine) {
        const fw = Math.ceil(canvas.width / 2), fh = Math.ceil((foot + 4) * q / 32) * 32;
        sized(floor, fw, fh, gl.RGBA8, 6);
        gl.bindFramebuffer(gl.FRAMEBUFFER, floor.f);
        if (floor.dw !== fw || floor.dh !== fh) { floor.d = floor.d || gl.createRenderbuffer(); floor.dw = fw; floor.dh = fh; gl.bindRenderbuffer(gl.RENDERBUFFER, floor.d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, fw, fh); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, floor.d); }
        gl.viewport(0, 0, fw, Math.round(canvas.height / 2)); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        const { u } = letter; gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(letter.p); scene(letter); gl.uniform4f(u.uWave, wv[0] / 2, wv[1] / 2, wv[2] / 2, wv[3] / 2); gl.uniform1f(u.uUnder, 1); gl.uniform1f(u.uE, E); gl.bindTexture(gl.TEXTURE_2D, abc.tex);
        for (const l of tall) { gl.uniform1f(u.uKind, 0); gl.uniform4f(u.uInk, ...l.ink); gl.uniform1f(u.uAlpha, l.alpha ?? 1); strip(letter, l, 0.03); }
        gl.uniform1f(u.uUnder, 0); gl.disable(gl.BLEND);
        if (down > 0.01) {
          gl.enable(gl.DEPTH_TEST); body(down); gl.drawElements(gl.TRIANGLES, mesh.i.length, gl.UNSIGNED_SHORT, 0); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(empty);
        }
        gl.bindTexture(gl.TEXTURE_2D, floor.t); gl.generateMipmap(gl.TEXTURE_2D);
      }
      if (lens || dof) sized(under, canvas.width, canvas.height, gl.RGBA8);
      const fine = (soft.on || dof) && soft.ok >= 0 && s && !lens;
      if (fine) softer(canvas.width, canvas.height); else gl.bindFramebuffer(gl.FRAMEBUFFER, lens ? under.f : null);
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT | (lens ? 0 : gl.DEPTH_BUFFER_BIT));
      const back = D ? drum : room;
      gl.useProgram(back.p); scene(back); gl.uniform1f(back.u.uSolid, lens ? 0 : 1); if (!D) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shine ? floor.t : dark); gl.activeTexture(gl.TEXTURE0); gl.uniform4f(back.u.uGloss, shine ? r.gloss : 0, 0.5 / (floor.w || 1), 0.5 / (floor.h || 1), 0.085 * q); gl.uniform4f(back.u.uStand, ...side); } gl.bindTexture(gl.TEXTURE_2D, mask.t); gl.uniform2f(back.u.uPx, 1 / canvas.width, 1 / canvas.height); gl.uniform2f(back.u.uDof, dof / most, 1); gl.uniform3f(back.u.uVeil, 0, 1, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.enable(gl.BLEND);
      if (letters.length) {
        const { u } = letter;
        gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(letter.p); scene(letter); gl.uniform1f(u.uE, E); gl.bindTexture(gl.TEXTURE_2D, abc.tex);
        for (const l of letters) { gl.uniform1f(u.uKind, l.on || 0); gl.uniform4f(u.uInk, ...l.ink); gl.uniform1f(u.uAlpha, l.alpha ?? 1); strip(letter, l, 0.03); }
      }
      if (lens) {
        const { u } = glass, w = canvas.width / vw, { x, y, w: gw, h: gh, r: gr, k, tilt } = lens;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.BLEND);
        gl.useProgram(glass.p); gl.bindTexture(gl.TEXTURE_2D, under.t); gl.uniform2f(u.uPx, 1 / canvas.width, 1 / canvas.height);
        gl.uniform4f(u.uG, x * w, canvas.height - y * w, (gw / 2) * w, (gh / 2) * w); gl.uniform4f(u.uGl, Math.min(gr, gh / 2) * w, k, w, tilt || 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      if (!s) { gl.bindVertexArray(null); return; }

      // stín telefonu na stěně i na slovech: široký a těsný, padá od softboxu doprava dolů
      if (s.shadow > 0.002) {
        const c = Math.abs(Math.cos(s.ry)), n = Math.abs(Math.sin(s.ry));
        const bw = (W / 2) * s.k * c + (D0 / 2) * s.k * n, bh = (H / 2) * s.k * Math.abs(Math.cos(s.rx));
        gl.blendFuncSeparate(gl.ZERO, gl.SRC_COLOR, gl.ZERO, gl.ONE); gl.useProgram(shade.p);
        gl.uniform2f(shade.u.uHalf, ...half); gl.uniform1f(shade.u.uZ, s.rz); gl.uniform1f(shade.u.uRad, 76 * s.k); gl.uniform2f(shade.u.uB, bw * 0.95, bh * 0.96); gl.uniform3f(shade.u.uTone, ...(r.white ? [0.46, 0.60, 0.69] : [0, 0.34, 0.52]));
        for (const [dx, dy, blur, a] of [[0.16, 0.11, 128, 0.52], [0.045, 0.03, 34, 0.40]]) {
          gl.uniform2f(shade.u.uC, s.x + W * (dx * (1 + 2.36 * sun[0]) + 0.62 * low) * s.k, s.y + H * (dy + 0.05 * low) * s.k); gl.uniform1f(shade.u.uBlur, blur * (1 + 0.5 * low) * s.k); gl.uniform1f(shade.u.uA, a * s.shadow * (0.35 + 0.65 * Math.max(r.lit, day)));
          quad();
        }
      }
      // telefon; přes displej se nemíchá, jen se do plátna vyřízne díra s odleskem
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      body(0);
      gl.drawElements(gl.TRIANGLES, mesh.i.length, gl.UNSIGNED_SHORT, 0);
      if (M?.top && M.top[2] > 0.004) { // na mobilu je telefon i za textem: směrem nahoru se ztratí ve tmě, aby text stál na klidné ploše
        const one = canvas.width / vw; gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, dof ? gl.ZERO : gl.ONE, dof ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA); // s objektivem je v průhlednosti hloubka, tu nechat
        gl.useProgram(back.p); gl.bindVertexArray(empty); gl.bindTexture(gl.TEXTURE_2D, mask.t); gl.uniform3f(back.u.uVeil, canvas.height - M.top[0] * one, canvas.height - M.top[1] * one, M.top[2]);
        gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND);
      }
      gl.bindVertexArray(null);
      if (dof) { // kde na obrazovce telefon je, i s okrajem na rozostření; nad závojem je jen pozadí
        const pts = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => project(s, { x: x * (W / 2 + 6), y: y * (H / 2 + 6), z: z * (D0 / 2 + 2) }, vw, vh)))), g = most * 1.4 + 4, ok = pts.every((p) => p[2] > 0);
        const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), top = M.top && M.top[2] > 0.99 ? M.top[1] : 0;
        lensBlur(most, ok ? [Math.min(...xs) - g, Math.max(top, Math.min(...ys) - g), Math.max(...xs) + g, Math.max(...ys) + g] : [0, top, vw, vh]); return;
      }
      if (!fine) return;
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); gl.blitFramebuffer(0, 0, soft.w, soft.h, 0, 0, soft.w, soft.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!soft.ok) { soft.ok = gl.getError() ? -1 : 1; if (soft.ok < 0) this.render(r, letters, s); } // kdyby to prohlížeč neuměl, nakreslí se obraz postaru
    },
  };
}
