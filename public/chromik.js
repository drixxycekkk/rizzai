// Živý Chromík. Koule se počítá na grafické kartě v každém snímku: odráží vykreslené okolí (img/okoli.webp) a obličej po ní
// klouže tam, kam Chromík kouká. Když prohlížeč WebGL 2 neumí, nebo si člověk přeje míň pohybu, zůstane obrázek z HTML.
//
//   <span class="chromik" id="x"><img src="img/klid.webp" alt=""></span>
//   const c = chromik($('x'));  c.mood('smich');  c.lookAt(x, y);  c.look(0.3, -0.1);  c.glow(1);

const VERT = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 R;          // velikost v bodech
uniform vec2 L;          // natočení obličeje
uniform vec2 V;          // natočení okolí, které se v kouli odráží
uniform vec4 W;          // podíl výrazů: klid, smích, úžas, přemýšlení
uniform float B, G;      // otevřené oči, světlo od telefonu zdola
uniform sampler2D T;
out vec4 color;

vec3 around(vec3 d, float lod) {
  float c = cos(V.x), s = sin(V.x);
  d.xz = vec2(c * d.x - s * d.z, s * d.x + c * d.z);
  c = cos(V.y); s = sin(V.y);
  d.yz = vec2(c * d.y - s * d.z, s * d.y + c * d.z);
  vec3 e = pow(textureLod(T, vec2(atan(d.x, d.z) * 0.15915494 + 0.5, 0.5 - asin(clamp(d.y, -1.0, 1.0)) * 0.31830989), lod).rgb, vec3(2.2));
  e /= 1.002 - e;        // obrázek má jas uložený jako x / (1 + x)
  return e + G * vec3(0.30, 0.62, 1.35) * smoothstep(0.25, 1.0, dot(d, vec3(0.0, -0.72, 0.69)));
}

float pill(vec2 p, vec2 c, vec2 b) { float r = min(b.x, b.y); vec2 q = abs(p - c) - b + r; return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r; }
float bow(vec2 p, vec2 c, float r, float w, float a) { p -= c; float t = clamp(atan(p.x, -p.y), -a, a); return length(p - r * vec2(sin(t), -cos(t))) - w; }

// obličej: záporné číslo = uvnitř očí nebo pusy
float face(vec2 p) {
  float f = 0.0;
  if (W.x > 0.0) {
    vec2 e = vec2(0.088, 0.19 * B);
    f += W.x * min(min(pill(p, vec2(-0.23, 0.1), e), pill(p, vec2(0.23, 0.1), e)), bow(p, vec2(0.0, 0.02), 0.36, 0.034, 0.5));
  }
  if (W.y > 0.0) {
    vec2 u = vec2(p.x, -p.y);
    float e = min(bow(u, vec2(-0.25, -0.02), 0.135, 0.038, 1.15), bow(u, vec2(0.25, -0.02), 0.135, 0.038, 1.15));
    f += W.y * min(e, max(length((p - vec2(0.0, -0.2)) * vec2(1.0, 0.95)) - 0.25, p.y + 0.2));
  }
  if (W.z > 0.0) {
    vec2 e = vec2(0.12, 0.12 * B);
    f += W.z * min(min(pill(p, vec2(-0.24, 0.1), e), pill(p, vec2(0.24, 0.1), e)), length((p - vec2(0.0, -0.33)) * vec2(1.25, 1.0)) - 0.11);
  }
  if (W.w > 0.0) {
    vec2 e = vec2(0.085, 0.155 * B);
    f += W.w * min(min(pill(p, vec2(-0.14, 0.2), e), pill(p, vec2(0.28, 0.23), e)), pill(p, vec2(0.04, -0.28), vec2(0.14, 0.034)));
  }
  return f;
}

void main() {
  vec3 eye = vec3(0.0, 0.15, 5.2), f = normalize(-eye), r = normalize(cross(f, vec3(0.0, 1.0, 0.0))), u = cross(r, f);
  vec2 s = (2.0 * gl_FragCoord.xy - R) / R.y;
  vec3 rd = normalize(f + 0.2 * (s.x * r + s.y * u));
  float px = 2.08 / R.y, b = dot(eye, rd), away = sqrt(dot(eye, eye) - b * b);
  float alpha = smoothstep(1.0 + px, 1.0 - px, away);
  if (alpha <= 0.0) { color = vec4(0.0); return; }

  vec3 n = normalize(eye + rd * (-b - sqrt(max(1.0 - away * away, 0.0))));
  float nv = max(dot(-rd, n), 0.0), edge = pow(1.0 - nv, 5.0);
  float lod = clamp(log2(px * 326.0 / max(nv, 0.04)), 0.0, 4.0);
  vec3 c = around(reflect(rd, n), lod) * mix(vec3(0.86, 0.93, 0.98), vec3(1.0), edge);

  // obličej je do koule zapuštěný: tmavé sklo se zaoblenou hranou a úzká spára kolem
  float cy = cos(L.x), sy = sin(L.x), cx = cos(L.y), sx = sin(L.y);
  mat3 m = mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx) * mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);
  vec3 q = m * n;
  float d = q.z > 0.0 ? face(q.xy) : 1.0;
  float w = clamp(fwidth(d) * 0.75, px * 0.7, px * 3.0);
  if (d < 0.04) {
    vec2 h = vec2(0.003, 0.0);
    vec3 g = vec3(face(q.xy + h.xy) - d, face(q.xy + h.yx) - d, 0.0) / h.x * m;
    g -= n * dot(n, g);
    vec3 side = min(around(reflect(rd, normalize(n * 0.5 - g)), 2.0), vec3(0.95)) * 0.7;
    vec3 nb = normalize(n + g * 1.1 * smoothstep(-0.024, 0.004, d));
    float shine = 0.042 + 0.958 * pow(1.0 - max(dot(-rd, nb), 0.0), 5.0);
    vec3 glass = around(reflect(rd, nb), 2.6) * shine + vec3(0.004, 0.005, 0.009);
    c = mix(c, side, smoothstep(w, -w, d - 0.0125));
    c = mix(c, glass, smoothstep(w, -w, d - 0.006));
  }

  c = min(c, vec3(12.0)) * 0.8;
  c = clamp(c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  c = mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0; // ať modrá plocha nedělá pruhy
  color = vec4(c * alpha, alpha);
}`;

const MOODS = ['klid', 'smich', 'sok', 'premysli'];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const still = matchMedia('(prefers-reduced-motion: reduce)');

// okolí se načte jednou pro všechny: denní obloha, nebo večerní
const DAY = 'img/okoli.webp';
const NIGHT = 'img/okoli-noc.webp';
const skies = new Map();
function loadSky(src) {
  if (!skies.has(src)) {
    skies.set(src, new Promise((ok, no) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = no;
      img.src = new URL(src, import.meta.url).href;
    }));
  }
  return skies.get(src);
}

function program(gl) {
  const p = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, text);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'shader');
  return p;
}

/**
 * Oživí Chromíka v prvku box, ve kterém je jeho obrázek.
 * idle = mrká a rozhlíží se sám, start = výraz, se kterým začne, night = odráží večerní oblohu,
 * low = jak hluboko smí kouknout dolů (nahoře na úvodu by jinak schoval oči za telefon).
 */
export function chromik(box, { idle = true, start = 'klid', night = false, low = -0.6 } = {}) {
  const img = box.querySelector('img');
  const now = { x: 0, y: 0, vx: 0, vy: 0, b: 1, g: 0, rx: 0, ry: 0, w: MOODS.map((m) => (m === start ? 1 : 0)) };
  const want = { x: 0, y: 0, g: 0, rx: 0, ry: 0, mood: start };
  let gl = null;
  let uni = null;
  let canvas = null;
  let frame = 0;
  let before = 0;
  let blinkAt = 0;
  let seen = true;
  let nextIdle = 0;
  let busyUntil = 0; // dokud ho něco řídí, sám se nerozhlíží

  const api = {
    get mode() { return gl ? 'živý' : 'obrázek'; },
    /** Výraz: klid, smich, sok, premysli. */
    mood(name) {
      if (!MOODS.includes(name) || name === want.mood) return;
      want.mood = name;
      if (img) img.src = `img/${name}.webp`;
      wake();
    },
    /** Kam kouká: x doprava, y nahoru, zhruba -0.8 až 0.8. */
    look(x, y, hold = 1500) {
      want.x = clamp(x, -0.85, 0.85);
      want.y = clamp(y, low, 0.6);
      busyUntil = performance.now() + hold;
      wake();
    },
    /** Podívá se na místo na obrazovce. */
    lookAt(px, py, hold) {
      const r = box.getBoundingClientRect();
      if (!r.width) return;
      const reach = r.width * 1.1;
      api.look(Math.atan((px - r.left - r.width / 2) / reach), -Math.atan((py - r.top - r.height / 2) / reach) * 0.8, hold);
    },
    blink() { if (!blinkAt) { blinkAt = performance.now(); wake(); } },
    /** Světlo od telefonu, 0 až 1. */
    glow(v) { want.g = v; wake(); },
    /** Posune to, co se v kouli odráží (při posouvání stránky). */
    turn(x, y = 0) { want.rx = x; want.ry = y; wake(); },
  };

  function draw() {
    const size = Math.round(box.clientWidth * Math.min(devicePixelRatio || 1, 2.5));
    if (!size) return;
    if (canvas.width !== size) { canvas.width = size; canvas.height = size; gl.viewport(0, 0, size, size); }
    gl.uniform2f(uni.R, size, size);
    gl.uniform2f(uni.L, -now.x, now.y);
    gl.uniform2f(uni.V, now.rx, now.ry);
    gl.uniform4fv(uni.W, now.w);
    gl.uniform1f(uni.B, now.b);
    gl.uniform1f(uni.G, now.g);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Jeden krok pohybu. Vrací true, dokud se něco hýbe. */
  function step(t) {
    const dt = clamp((t - before) / 1000, 0.001, 0.034);
    before = t;
    let moving = false;
    for (const [p, v] of [['x', 'vx'], ['y', 'vy']]) {
      now[v] += ((want[p] - now[p]) * 130 - now[v] * 17) * dt;
      now[p] += now[v] * dt;
      if (Math.abs(want[p] - now[p]) > 0.0008 || Math.abs(now[v]) > 0.004) moving = true; else { now[p] = want[p]; now[v] = 0; }
    }
    for (const p of ['g', 'rx', 'ry']) {
      now[p] += (want[p] - now[p]) * (1 - Math.exp(-7 * dt));
      if (Math.abs(want[p] - now[p]) > 0.002) moving = true; else now[p] = want[p];
    }
    const k = 1 - Math.exp(-15 * dt);
    let sum = 0;
    MOODS.forEach((m, i) => {
      const to = m === want.mood ? 1 : 0;
      now.w[i] += (to - now.w[i]) * k;
      if (Math.abs(to - now.w[i]) < 0.004) now.w[i] = to; else moving = true;
      sum += now.w[i];
    });
    now.w = now.w.map((w) => w / sum);
    if (blinkAt) {
      const a = (t - blinkAt) / 190; // celé mrknutí trvá 190 ms
      now.b = a >= 1 ? 1 : Math.max(0.1, Math.abs(a - 0.45) / 0.55);
      if (a >= 1) blinkAt = 0;
      moving = true;
    }
    return moving;
  }

  function wander(t) {
    if (t < nextIdle) return;
    nextIdle = t + 1400 + Math.random() * 2600;
    if (Math.random() < 0.6) blinkAt ||= t;
    if (t > busyUntil) {
      const home = Math.random() < 0.45;
      want.x = home ? 0 : (Math.random() - 0.5) * 0.5;
      want.y = home ? 0 : (Math.random() - 0.5) * 0.24;
    }
  }

  function loop(t) {
    frame = 0;
    if (!gl || !seen) return;
    if (idle && !still.matches) wander(t);
    const moving = step(t);
    draw();
    if (moving) wake(); else if (idle && !still.matches) setTimeout(wake, 180);
  }
  function wake() {
    if (!gl || frame || !seen) return;
    if (still.matches) { // méně pohybu: rovnou výsledek bez přechodu
      Object.assign(now, { x: want.x, y: want.y, vx: 0, vy: 0, g: want.g, rx: want.rx, ry: want.ry, b: 1, w: MOODS.map((m) => (m === want.mood ? 1 : 0)) });
      draw();
      return;
    }
    frame = requestAnimationFrame(loop);
  }

  async function setUp() {
    canvas = document.createElement('canvas');
    const g = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
    if (!g) return;
    const picture = await loadSky(night ? NIGHT : DAY);
    const p = program(g);
    g.useProgram(p);
    uni = Object.fromEntries(['R', 'L', 'V', 'W', 'B', 'G', 'T'].map((n) => [n, g.getUniformLocation(p, n)]));
    g.bindTexture(g.TEXTURE_2D, g.createTexture());
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, picture);
    g.generateMipmap(g.TEXTURE_2D);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    g.uniform1i(uni.T, 0);
    gl = g;
    before = performance.now();
    nextIdle = before + 1200;
    draw();
    box.append(canvas);
    box.classList.add('live');
    // Prohlížeč může grafiku kdykoli odebrat (iPhone třeba po přepnutí do jiné appky): vrátí se obrázek a hned se zkusí nová.
    const mine = canvas;
    mine.addEventListener('webglcontextlost', () => {
      if (canvas !== mine) return;
      gl = null;
      box.classList.remove('live');
      mine.remove();
      setTimeout(revive, 300);
    });
    wake();
  }
  let building = false;
  let tries = 0;
  async function build() {
    if (building || gl || tries >= 6) return;
    building = true;
    tries += 1;
    try { await setUp(); } catch { /* zůstane obrázek */ }
    building = false;
  }
  /** Znovu rozhýbe Chromíka: po návratu na stránku, po ztrátě grafiky, nebo když se snímek zasekl. */
  function revive() {
    if (document.hidden) return;
    if (!gl) { build(); return; }
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    before = performance.now();
    wake();
  }
  // když se stránka rychle posouvá, přijde víc hlášení najednou: platí poslední
  new IntersectionObserver((list) => { seen = list.at(-1).isIntersecting; if (seen) revive(); }).observe(box);
  new ResizeObserver(() => { if (gl) draw(); }).observe(box);
  document.addEventListener('visibilitychange', () => { tries = 0; revive(); });
  addEventListener('pageshow', revive);
  build();
  return api;
}
