// blynkr, úvodní stránka – jak vypadají zprávy v lavině: vytažená bublina z iMessage se sraženou hranou a ocáskem, text na všech čtyřech stranách,
// měkké stíny od stejné lampy jako zbytek studia a zastínění ve spárách hromady. Všechny bubliny kreslí jedno volání grafické karty.
const FAMILY = `-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, sans-serif`;
export const TYPE = 0.453, SIDE = 0.35; // velikost písma a okraj vedle textu v násobcích výšky bubliny, jako v iOS

// ---------- tvar ----------
// Body obrysu se drží rohů (roh, posun od jeho středu v násobcích zaoblení), takže jeden tvar poslouží všem délkám. Dolní rohy umí přejít do ocásku: vlevo přijatá zpráva, vpravo odeslaná.
function buildBubble() {
  const K = 18.75, rad = Math.PI / 180, out = [];
  const bez = (a, b, c, d, t) => [0, 1].map((k) => a[k] * (1 - t) ** 3 + 3 * b[k] * t * (1 - t) ** 2 + 3 * c[k] * t * t * (1 - t) + d[k] * t ** 3);
  const A = [-0.3, 15.5], B = [6.52, 0.775], C = [6.29, 0.015], D = [-2.95, 2.17], E = [-14.7, 0]; // křivka ocásku: [za pravý okraj, nad spodek] v bodech bubliny vysoké 37,5
  const c1 = (t) => bez(A, [-0.155, 8.835], [1.86, 3.1], B, t), c3 = (t) => bez(C, [2.79, -0.155], [-0.466, 0.465], D, t), c4 = (t) => bez(D, [-5.43, 0.54], [-9.31, 0], E, t);
  const tail = [[0, K], c1(0), c1(0.35), c1(0.6), c1(0.82), B, C, c3(0.35), c3(0.7), D, c4(0.3), c4(0.62), E, [-K, 0]].map(([a, c]) => [(K + a) / K, (K - c) / K]);
  const angles = [0, 10, 22, 32, 40, 46, 50, 54, 58, 63, 69, 76, 83, 90], thin = [1, 0.9, 0.5, 0.3, 0.2, 0.12, 0.12, 0.15, 0.25, 0.3, 0.5, 0.75, 1, 1];
  const slope = tail.map((p, i) => { const a = tail[Math.max(0, i - 1)], b = tail[Math.min(tail.length - 1, i + 1)], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y); return [-(-y) / l, -x / l]; });
  slope[0] = [1, 0]; slope[tail.length - 1] = [0, 1];
  const low = angles.map((g, i) => ({ c: [1, 1], o: [Math.cos(g * rad), Math.sin(g * rad)], t: tail[i], m: slope[i], w: thin[i] }));
  const flip = (p) => ({ ...p, c: [-p.c[0], p.c[1]], o: [-p.o[0], p.o[1]], t: [-p.t[0], p.t[1]], m: [-p.m[0], p.m[1]] });
  out.push(...low, ...[...low].reverse().map(flip));
  for (const [sx, from] of [[-1, 180], [1, 270]]) for (let i = 0; i <= 7; i++) { const g = (from + (90 * i) / 7) * rad, o = [Math.cos(g), Math.sin(g)]; out.push({ c: [sx, -1], o, t: o, m: o, w: 1 }); }
  const rings = [];
  for (let j = 0; j <= 4; j++) { const f = (j / 4) * 90 * rad; rings.push([1 - Math.sin(f), 1, Math.cos(f), Math.sin(f), Math.cos(f)]); }
  for (let j = 4; j >= 0; j--) { const f = (j / 4) * 90 * rad; rings.push([1 - Math.sin(f), -1, -Math.cos(f), Math.sin(f), -Math.cos(f)]); }
  const v = [], n = out.length;
  for (const [inset, zs, zq, no, nz] of rings) for (const p of out) v.push(...p.c, ...p.o, ...p.t, ...p.o, ...p.m, inset, zs, zq, p.w, no, nz);
  const mid = [rings.length * n, rings.length * n + 1];
  for (const z of [1, -1]) v.push(0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, z, z, 1, 0, z);
  const skin = (list) => {
    const idx = [];
    for (let r = 0; r + 1 < list.length; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = list[r] * n, b = list[r + 1] * n; idx.push(a + i, b + i, a + j, a + j, b + i, b + j); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(mid[0], i, j, mid[1], (rings.length - 1) * n + j, (rings.length - 1) * n + i); }
    return idx;
  };
  const full = skin(rings.map((_, i) => i)), plain = skin([0, 4, 5, 9]); // pro stíny stačí hrubší tvar
  return { v: new Float32Array(v), i: new Uint16Array([...full, ...plain]), full: full.length, plain: plain.length };
}

// ---------- shadery ----------
const SHAPE = `layout(location=0) in vec2 aC; layout(location=1) in vec4 aO; layout(location=2) in vec4 aN; layout(location=3) in vec4 aR; layout(location=4) in vec2 aM;
layout(location=5) in vec4 iA; layout(location=6) in vec4 iQ; layout(location=7) in vec4 iB; layout(location=8) in vec4 iU; layout(location=9) in vec4 iV;
uniform vec3 uShape; // poloviční tloušťka, zaoblení obrysu, sražení hrany
vec3 spin(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 L, K;
vec3 place(){
  float t = aC.y > 0.0 ? (aC.x < 0.0 ? iB.z : iB.w) : 0.0; vec2 n = normalize(mix(aN.xy, aN.zw, t));
  L = vec3(aC * (iB.xy - uShape.y) + mix(aO.xy, aO.zw, t) * uShape.y - n * aR.x * uShape.z * mix(1.0, aR.w, t), (aR.y * (uShape.x - uShape.z) + aR.z * uShape.z) * mix(1.0, 0.22 + 0.78 * aR.w, t));
  K = vec3(n * aM.x, aM.y);
  return spin(iQ, L) + iA.xyz;
}`;
// stín a zastínění, které hromada vrhá na sebe a na studio
const VEIL = `
uniform sampler2D uShz, uTop; uniform highp sampler2DShadow uSh; uniform mat4 uLm, uTm; uniform vec4 uLs; // uLs: body světa → mapa stínů (x, y), rozsah hloubky, rozsah výšky
vec2 ring(int i, float n, float a){ float k = float(i) + 0.5, g = k * 2.39996 + a; return vec2(cos(g), sin(g)) * sqrt(k / n); }
float covered(vec3 p, vec3 n, float reach, int seek, int taps, float turn){ // 1 = úplně ve stínu; čím dál je to, co stíní, tím je okraj měkčí
  vec3 q = (uLm * vec4(p + n * 1.5, 1.0)).xyz; if (any(greaterThan(abs(q.xy - 0.5), vec2(0.5)))) return 0.0;
  // povrch je vůči lampě šikmo: hloubka, se kterou se porovnává, jde s ním, jinak by stínil sám sebe
  vec3 g = vec3(dot(n, vec3(uLm[0][0], uLm[1][0], uLm[2][0])) / uLs.x, dot(n, vec3(uLm[0][1], uLm[1][1], uLm[2][1])) / uLs.y, -dot(n, vec3(uLm[0][2], uLm[1][2], uLm[2][2])) * uLs.z);
  vec2 tilt = g.xy / max(g.z, 0.22) / uLs.z; float z = q.z - 2.2 / uLs.z, b = 0.0, c = 0.0;
  for (int i = 0; i < seek; i++) { vec2 o = ring(i, float(seek), turn) * reach; float d = texture(uShz, q.xy + o * uLs.xy).r; if (d < min(z + dot(o, tilt), 0.9995)) { b += d; c += 1.0; } }
  if (c < 0.5) return 0.0;
  float w = clamp((z - b / c) * uLs.z * 0.26, 2.0, reach), s = 0.0;
  for (int i = 0; i < taps; i++) { vec2 o = ring(i, float(taps), turn) * w; s += texture(uSh, vec3(q.xy + o * uLs.xy, min(z + dot(o, tilt), 0.9995))); }
  return 1.0 - s / float(taps);
}
float buried(vec3 p, float size){ // jak hluboko je místo pod povrchem hromady kolem něj; size = výška bubliny
  vec3 q = (uTm * vec4(p, 1.0)).xyz; vec2 h = texture(uTop, q.xy).rg; float y = 1.0 - q.z;
  return 0.55 * clamp((h.r - y) * uLs.w / (0.9 * size), 0.0, 1.0) + 0.45 * clamp((h.g - y) * uLs.w / (1.5 * size), 0.0, 1.0);
}`;
const VS = (HEAD) => `${HEAD}${SHAPE}
uniform float uF; uniform vec2 uHalf; out vec3 vW, vN, vL, vK; flat out vec3 vB; flat out vec4 vU, vV;
void main(){
  vec3 w = place(); float d = uF - w.z, n = 40.0, f = 12000.0;
  gl_Position = vec4(w.x / uHalf.x, -w.y / uHalf.y, ((f + n) / (f - n) * d - 2.0 * f * n / (f - n)) / uF, d / uF);
  vW = w; vN = spin(iQ, K); vL = L; vK = K; vB = vec3(iB.xy, iA.w); vU = iU; vV = iV;
}`;
const FS = (HEAD, PAINT) => `${HEAD}in vec3 vW, vN, vL, vK; flat in vec3 vB; flat in vec4 vU, vV; out vec4 o;
uniform float uF, uWhite; uniform vec3 uShape; uniform sampler2D uInk; uniform vec4 uHit; uniform vec3 uType; uniform mat3 uPR; uniform vec4 uPt; uniform vec4 uPb;
${PAINT}${VEIL}
vec4 print(vec4 cell, vec2 at, vec2 gx, vec2 gy){ // text je uprostřed strany; políčko v textuře má kolem sebe prázdno
  vec2 s = uType.yz / uType.x, u = cell.xy + cell.zw * 0.5 + at * s;
  return any(greaterThan(abs(at * s), cell.zw * 0.5)) ? vec4(0.0) : textureGrad(uInk, u, gx * s, gy * s);
}
vec3 soften(vec3 c){ vec3 h = max(c - 0.66, 0.0); return min(c, 0.66) + 0.33 * (1.0 - exp(-h / 0.33)); } // nejsvětlejší místa se nepřepálí, zůstane v nich tvar
float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){
  light();
  vec3 n = normalize(vN), v = normalize(vec3(0.0, 0.0, uF) - vW), L = normalize(vec3(-0.4242 - uSun.x, -0.7071, 0.5657 + uSun.y));
  // odepsáno: světlo přes bublinu přejede a za ním je modrá a s odpovědí
  float hit = uHit.z > 0.0 ? 1.0 - smoothstep(uHit.z - uHit.w, uHit.z, distance(gl_FragCoord.xy, uHit.xy)) : 0.0, k = max(vB.z, hit);
  // text leží na přední i zadní straně
  vec3 dx = dFdx(vL), dy = dFdy(vL); float s = vK.z < 0.0 ? -1.0 : 1.0; vec2 at = vec2(vL.x * s, vL.y), gx = vec2(dx.x * s, dx.y), gy = vec2(dy.x * s, dy.y);
  vec4 ink = abs(vK.z) > 0.35 ? mix(print(vU, at, gx, gy), print(vec4(vV.xyz, vU.w), at, gx, gy), k) : vec4(0.0);
  // světlo: softbox vlevo nahoře, modrý odraz studia odevšad, nejvíc zespodu
  float nl = dot(n, L), shade = nl > -0.15 ? covered(vW, n, 0.55 * uShape.y, 8, 12, 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) : 0.0, sky = 1.0 - 0.86 * buried(vW + n * 0.3 * uShape.y, 2.0 * uShape.y), key = clamp((nl + 0.22) / 1.22, 0.0, 1.0);
  if (uPt.w > 0.0) { // stín telefonu
    vec3 a = uPR * (vW - uPt.xyz) / uPt.w, d = uPR * L; float t = -a.z / d.z;
    if (t > 0.0) shade = max(shade, 1.0 - smoothstep(-1.0, 1.0, box(a.xy + d.xy * t, uPb.xy, uPb.z) / (4.0 + 0.24 * t)));
    float gap = max(box(a.xy, uPb.xy, uPb.z), abs(a.z) - uPb.w) * uPt.w; sky *= 1.0 - 0.42 * exp(-max(gap, 0.0) / 34.0);
  }
  key *= 1.0 - shade * smoothstep(-0.12, 0.10, nl);
  float up = 0.5 - 0.5 * n.y; sky = mix(sky * sky, sky, up);
  vec3 bounce = mix(lin(vec3(0.0, 0.60, 0.84)), lin(vec3(0.60, 0.87, 0.97)), up * 0.62 + 0.38 * max(n.z, 0.0)); bounce = mix(bounce, vec3(0.72, 0.78, 0.82), uWhite);
  vec3 lit = bounce * (0.10 + 0.72 * sky) + vec3(1.0, 0.985, 0.96) * 0.86 * key;
  float level = 0.46 + 0.28 * sky + 0.42 * key;
  vec3 r = reflect(-v, n) * vec3(1.0, -1.0, 1.0), h = normalize(L + v); float fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
  float gloss = pow(max(dot(n, h), 0.0), 38.0) * 0.16 * (1.0 - shade);
  vec3 c = mix(soften(lit), paint(level), k);
  c = mix(c, c * mix(0.10, 0.02, k) + ink.rgb / max(ink.a, 1e-3) * step(0.02, dot(ink.rgb, vec3(1.0))) * lit * 0.9, ink.a);
  c += gloss * mix(vec3(1.0), vec3(0.8, 0.95, 1.0), k) + mix(lin(vec3(0.45, 0.86, 1.0)), vec3(1.0), 0.25) * fr * 0.16 * sky;
  // potmě na ni svítí jen displej
  float glow = lamp(vW, n); vec3 night = c * vec3(0.012, 0.028, 0.050) + mix(vec3(0.93), lin(vec3(0.0, 0.76, 0.96)), k) * (1.0 - ink.a * 0.96) * vec3(0.45, 0.62, 0.72) * glow * 0.55;
  c = mix(night, c, Q);
  o = vec4(dither(enc(min(c, 1.0))), 1.0);
}`;
// pohled lampy a pohled shora; shora se zpráva do hromady počítá, až když do ní dopadne (iV.w), a kdo letí vysoko, tomu stín na zemi slábne
const DVS = (HEAD) => `${HEAD}${SHAPE}
uniform mat4 uTo; uniform float uSink; uniform vec2 uHigh; void main(){ vec3 w = place(); w.y += (1.0 - iV.w) * uSink; w = mix(w, iA.xyz, smoothstep(uHigh.x, uHigh.y, -iA.y)); vec4 p = uTo * vec4(w, 1.0); gl_Position = vec4(p.xyz * 2.0 - 1.0, 1.0); }`;
const DFS = (HEAD) => `${HEAD}void main(){}`;
const QVS = (HEAD) => `${HEAD}out vec2 vT; void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vT = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
// průměrná výška hromady v blízkém a širším okolí
const QFS = (HEAD) => `${HEAD}in vec2 vT; out vec4 o; uniform sampler2D uTop; uniform vec4 uR;
void main(){ vec2 h = vec2(0.0); for (int i = 0; i < 24; i++) { float k = float(i) + 0.5, g = k * 2.39996; vec2 d = vec2(cos(g), sin(g)) * sqrt(k / 24.0); h += 1.0 - vec2(texture(uTop, vT + d * uR.xy).r, texture(uTop, vT + d * uR.zw).r); } o = vec4(h / 24.0, 0.0, 1.0); }`;
// stín hromady na stěně a podlaze; kreslí se do masky stínů ke slovům, ta je třetinová, takže na měkký okraj zbyde dost vzorků
const MFS = (HEAD, POINT) => `${HEAD}in vec2 vQ; out vec4 o; uniform float uF, uY, uZw, uRc, uBig;
${VEIL}${POINT}
void main(){
  float up; vec3 p = point(vQ, up); float u = up * up * (3.0 - 2.0 * up); vec3 n = normalize(vec3(0.0, -u, 1.001 - u));
  float c = covered(p, n, uBig * 1.3, 14, 32, 0.0), a = buried(p, uBig);
  o = vec4((1.0 - (1.0 - 0.60 * c) * (1.0 - 0.46 * a)) / 0.70);
}`;

export function createBubbles({ gl, compile, HEAD, PAINT, POINT, RVS }) {
  let main, deep, blur, cast, mesh, vao, inst, sun, top, soft, cmp, raw, even, flat, ink = null, size = [1, 1];
  const STRIDE = 20;
  const map = (w, h) => {
    const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { t, f, w, h };
  };
  const sampler = (...list) => { const s = gl.createSampler(); for (const [k, v] of list) gl.samplerParameteri(s, k, v); return s; };
  const veil = (u) => { // mapy stínů pro program, který používá VEIL
    [[1, sun.t, cmp, u.uSh], [2, sun.t, raw, u.uShz], [3, soft.t, even, u.uTop]].forEach(([unit, t, s, at]) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.bindSampler(unit, s); gl.uniform1i(at, unit); });
    gl.activeTexture(gl.TEXTURE0); gl.uniformMatrix4fv(u.uLm, false, api.Lm); gl.uniformMatrix4fv(u.uTm, false, api.Tm); gl.uniform4f(u.uLs, ...api.Ls);
  };
  const api = {
    list: [], E: 0,
    init(big) {
      main = compile(VS(HEAD), FS(HEAD, PAINT)); deep = compile(DVS(HEAD), DFS(HEAD)); blur = compile(QVS(HEAD), QFS(HEAD)); cast = compile(RVS, MFS(HEAD, POINT)); mesh = mesh || buildBubble(); flat = gl.createVertexArray();
      vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, mesh.v, gl.STATIC_DRAW);
      [[0, 2, 0], [1, 4, 2], [2, 4, 6], [3, 4, 10], [4, 2, 14]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 64, o * 4); });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.i, gl.STATIC_DRAW);
      inst = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      for (let k = 0; k < 5; k++) { gl.enableVertexAttribArray(5 + k); gl.vertexAttribPointer(5 + k, 4, gl.FLOAT, false, STRIDE * 4, k * 16); gl.vertexAttribDivisor(5 + k, 1); }
      gl.bindVertexArray(null);
      sun = map(big ? 1536 : 1024, big ? 1536 : 1024); top = map(512, 256);
      soft = { t: gl.createTexture(), f: gl.createFramebuffer(), w: 256, h: 128 }; gl.bindTexture(gl.TEXTURE_2D, soft.t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGB10_A2, soft.w, soft.h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, soft.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, soft.t, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      even = sampler([gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]);
      cmp = sampler([gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]);
      raw = sampler([gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]);
      ink = null; if (api.list.length) api.texts(api.list, api.E);
    },
    /** Nakreslí všechny texty do jedné textury; vrátí pro každý jeho šířku (v násobcích písma) a políčko. */
    texts(list, E) {
      const c = document.createElement('canvas').getContext('2d'), font = `500 ${E}px ${FAMILY}`, WIDE = 2048, pad = Math.ceil(E * 0.22), high = Math.ceil(E * 1.3) + 2 * pad;
      const track = 'letterSpacing' in c ? 0.018 : 0; // starší Safari prostrkání na plátně neumí
      Object.assign(api, { list, E }); c.font = font;
      let x = 0, y = 0; const cells = list.map((t) => { const m = Math.ceil(c.measureText(t).width - track * E * [...t].length), w = m + 2 * pad; if (x + w > WIDE) { x = 0; y += high; } const at = { t, x, y, w, wide: m / E }; x += w; return at; });
      size = [WIDE, y + high]; c.canvas.width = WIDE; c.canvas.height = size[1]; c.font = font; c.textBaseline = 'alphabetic'; c.fillStyle = '#000'; if (track) c.letterSpacing = `${-track * E}px`;
      for (const p of cells) c.fillText(p.t, p.x + pad, p.y + pad + E * 0.985);
      if (ink) gl.deleteTexture(ink);
      ink = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, ink); gl.texStorage2D(gl.TEXTURE_2D, 5, gl.RGBA8, ...size);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c.canvas); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      const aniso = gl.getExtension('EXT_texture_filter_anisotropic'); if (aniso) gl.texParameteri(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      c.canvas.width = c.canvas.height = 1;
      return cells.map((p) => ({ wide: p.wide, uv: [p.x / size[0], p.y / size[1], p.w / size[0], high / size[1]] }));
    },
    /** Spočítá stíny. h = { data, n, shape: [tloušťka/2, zaoblení, hrana], type: písmo v bodech, box: { x, floor, wall, front, up } } */
    shadows(h, sunAt) {
      const { x: A, floor, wall, front, up } = h.box, l = [0.4242 + sunAt[0], 0.7071, -0.5657 - sunAt[1]], q = Math.hypot(...l), w = l.map((v) => v / q);
      // osy mapy: u jde doprava, v kolmo na něj a na paprsek
      const u0 = [w[2], 0, -w[0]].map((v) => -v), uq = Math.hypot(...u0), u = u0.map((c) => c / uq), v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
      const mid = [0, (floor - up) / 2, (front - wall) / 2], dim = [A, (floor + up) / 2, (front + wall) / 2], half = (d) => Math.abs(d[0]) * dim[0] + Math.abs(d[1]) * dim[1] + Math.abs(d[2]) * dim[2];
      const [hu, hv, hw] = [half(u), half(v), half(w)], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], line = (d, r) => [d[0] / (2 * r), d[1] / (2 * r), d[2] / (2 * r), 0.5 - dot(d, mid) / (2 * r)];
      const col = (...rows) => new Float32Array([0, 1, 2, 3].flatMap((c) => [...rows.map((r) => r[c]), c === 3 ? 1 : 0]));
      api.Lm = col(line(u, hu), line(v, hv), line(w, hw));
      const tall = floor + up; api.Tm = col([1 / (2 * A), 0, 0, 0.5], [0, 0, 1 / (front + wall), wall / (front + wall)], [0, 1 / tall, 0, up / tall]);
      api.Ls = [1 / (2 * hu), 1 / (2 * hv), 2 * hw, tall];
      gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, h.data.subarray(0, h.n * STRIDE), gl.DYNAMIC_DRAW);
      gl.bindVertexArray(vao); gl.useProgram(deep.p); gl.uniform3f(deep.u.uShape, ...h.shape); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
      for (const [m, to] of [[sun, api.Lm], [top, api.Tm]]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, m.f); gl.viewport(0, 0, m.w, m.h); gl.clear(gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(deep.u.uTo, false, to); gl.uniform1f(deep.u.uSink, m === top ? tall : 0); gl.uniform2f(deep.u.uHigh, 4 * h.shape[1] - floor, 13 * h.shape[1] - floor);
        gl.drawElementsInstanced(gl.TRIANGLES, mesh.plain, gl.UNSIGNED_SHORT, mesh.full * 2, h.n);
      }
      gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(flat); gl.useProgram(blur.p); gl.bindFramebuffer(gl.FRAMEBUFFER, soft.f); gl.viewport(0, 0, soft.w, soft.h);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, top.t); gl.bindSampler(3, raw); gl.uniform1i(blur.u.uTop, 3); const big = 2 * h.shape[1]; gl.uniform4f(blur.u.uR, 0.55 * big / (2 * A), 0.55 * big / (front + wall), 1.6 * big / (2 * A), 1.6 * big / (front + wall));
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0);
    },
    /** Přidá stín hromady do masky stínů, která je zrovna nastavená jako cíl. */
    ground(h, scene) {
      gl.useProgram(cast.p); scene(cast); veil(cast.u); gl.uniform1f(cast.u.uBig, 2 * h.shape[1]); gl.bindVertexArray(flat); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
    },
    /** Nakreslí bubliny do obrazu; hloubka je společná s telefonem. scene = společné údaje o studiu, ph = { R, at: [x, y, z, měřítko], box: [šířka/2, výška/2, zaoblení, tloušťka/2] } nebo null. */
    draw(h, scene, ph) {
      const { u, p } = main; gl.useProgram(p); scene(main); veil(u);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, ink); gl.uniform1i(u.uInk, 4); gl.activeTexture(gl.TEXTURE0);
      gl.uniform3f(u.uShape, ...h.shape); gl.uniform3f(u.uType, h.type, api.E / size[0], api.E / size[1]); gl.uniform4f(u.uHit, ...h.hit);
      if (ph) { gl.uniformMatrix3fv(u.uPR, false, ph.R); gl.uniform4f(u.uPt, ...ph.at); gl.uniform4f(u.uPb, ...ph.box); } else gl.uniform4f(u.uPt, 0, 0, 0, 0);
      gl.bindVertexArray(vao); gl.drawElementsInstanced(gl.TRIANGLES, mesh.full, gl.UNSIGNED_SHORT, 0, h.n); gl.bindVertexArray(null);
    },
  };
  return api;
}
