// blynkr, úvodní stránka – lavina neodepsaných zpráv: tuhá tělesa ve 3D, bez knihoven.
// Bublina je vytažený zaoblený obdélník se sraženou hranou. Padá, odráží se, vrší se a opírá se o telefon. Odepsaná zpráva nic neváží, a tak odletí nahoru.
// Výpočet: jednou za snímek se najdou dotyky (body na hranách jedné bubliny proti přesné vzdálenosti od druhé), pak se v malých krocích řeší rázy a tření.
// Osy a jednotky jako ve studiu: x doprava, y dolů, z k divákovi, body obrazovky v rovině z = 0.

const MAXC = 7000, KIN = 8, SMP = 72; // nejvíc dotyků; pevná tělesa (telefon, kurzor, písmena, svět); bodů na jedné bublině
const TBL = 1 << 14;                   // paměť rázů z minulého snímku, díky ní hromada stojí a netřese se

export function createHeap(max) {
  const N = max + KIN, WORLD = max + KIN - 1, PHONE = max, HAND = max + 1;
  const X = new Float64Array(N * 3), Q = new Float64Array(N * 4), V = new Float64Array(N * 3), W = new Float64Array(N * 3), M = new Float64Array(N * 9), I = new Float64Array(N * 9);
  const S = new Float64Array(N * 5), im = new Float64Array(N), ii = new Float64Array(N * 3), ext = new Float64Array(N * 3), dX = new Float64Array(N * 3), dA = new Float64Array(N * 3); // S: hx, hy, hz, rc, e
  const P = new Float64Array(max * SMP * 3), pn = new Int32Array(max), calm = new Float64Array(max), asleep = new Uint8Array(N), alive = new Uint8Array(N), light = new Float64Array(max), ghost = new Uint8Array(max), age = new Float64Array(max), hits = new Uint8Array(max);
  const C = new Float64Array(MAXC * 58), cA = new Int16Array(MAXC), cB = new Int16Array(MAXC), cK = new Int32Array(MAXC);
  const tk = new Int32Array(TBL), tj = new Float64Array(TBL * 3);
  const info = Array.from({ length: max }, () => null);
  const env = { f: 2000, floor: 480, wall: 900, cove: 420, hw: 800, hh: 490, front: 260, g: 4200, side: 90 };
  let nc = 0, count = 0;
  const heap = { max, X, Q, V, W, M, S, alive, asleep, light, ghost, age, hits, info, env, PHONE, HAND, busy: false, get n() { return count; } };

  // ---------- tělesa ----------
  function samples(i) { // body, kterými se bublina dotýká okolí: střed sražené hrany po celém obrysu
    const k = i * 5, hx = S[k], hy = S[k + 1], hz = S[k + 2], rc = S[k + 3], e = S[k + 4], o = i * SMP * 3, z = hz - e, y = hy - e, d = (rc - e) * 0.7071;
    let n = 0;
    const add = (a, b) => { if (n + 2 > SMP) return; for (const c of [z, -z]) { const q = o + n * 3; P[q] = a; P[q + 1] = b; P[q + 2] = c; n++; } };
    const len = 2 * (hx - rc), parts = Math.max(1, Math.ceil(len / (hz * 1.7)));
    for (const s of [-1, 1]) { add(s * (hx - rc + d), hy - rc + d); add(s * (hx - rc + d), -(hy - rc + d)); add(s * (hx - e), 0); }
    for (let j = 0; j <= parts; j++) { const x = -(hx - rc) + (len * j) / parts; add(x, y); add(x, -y); }
    pn[i] = n;
  }
  function shape(i, hx, hy, hz, rc, e) {
    S.set([hx, hy, hz, rc, e], i * 5);
    if (i < max) {
      const m = hx * hy * hz * 8e-5; im[i] = 1 / m;
      ii[i * 3] = 3 / (m * (hy * hy + hz * hz)); ii[i * 3 + 1] = 3 / (m * (hx * hx + hz * hz)); ii[i * 3 + 2] = 3 / (m * (hx * hx + hy * hy));
      samples(i);
    }
  }
  function matrix(i) {
    const q = i * 4, x = Q[q], y = Q[q + 1], z = Q[q + 2], w = Q[q + 3], m = i * 9;
    M[m] = 1 - 2 * (y * y + z * z); M[m + 1] = 2 * (x * y - z * w); M[m + 2] = 2 * (x * z + y * w);
    M[m + 3] = 2 * (x * y + z * w); M[m + 4] = 1 - 2 * (x * x + z * z); M[m + 5] = 2 * (y * z - x * w);
    M[m + 6] = 2 * (x * z - y * w); M[m + 7] = 2 * (y * z + x * w); M[m + 8] = 1 - 2 * (x * x + y * y);
  }
  function box(i, more) { // obal tělesa v osách světa
    const m = i * 9, k = i * 5, a = i * 3;
    for (let r = 0; r < 3; r++) ext[a + r] = Math.abs(M[m + r * 3]) * S[k] + Math.abs(M[m + r * 3 + 1]) * S[k + 1] + Math.abs(M[m + r * 3 + 2]) * S[k + 2] + more;
  }
  function inertia(i) { // převrácený moment setrvačnosti v osách světa
    const m = i * 9, a = i * 3, d0 = asleep[i] ? 0 : ii[a], d1 = asleep[i] ? 0 : ii[a + 1], d2 = asleep[i] ? 0 : ii[a + 2];
    for (let r = 0; r < 3; r++) for (let c = r; c < 3; c++) I[m + r * 3 + c] = I[m + c * 3 + r] = M[m + r * 3] * d0 * M[m + c * 3] + M[m + r * 3 + 1] * d1 * M[m + c * 3 + 1] + M[m + r * 3 + 2] * d2 * M[m + c * 3 + 2];
  }
  const euler = (i, rx, ry, rz) => { // natočení stejně jako u telefonu: kolem svislé osy, náklon, v ploše
    const a = Math.sin(rx / 2), b = Math.cos(rx / 2), c = Math.sin(ry / 2), d = Math.cos(ry / 2), e = Math.sin(rz / 2), f = Math.cos(rz / 2), q = i * 4;
    const x = a * d, y = b * c, z = a * c, w = b * d; // rx * ry
    Q[q] = f * x - e * y; Q[q + 1] = f * y + e * x; Q[q + 2] = f * z + e * w; Q[q + 3] = f * w - e * z;
  };

  /** Přidá bublinu; o = { hx, hy, hz, rc, e, x, y, z, rx, ry, rz, v: [x, y, z], w: [x, y, z], info }. */
  heap.add = (o) => {
    let i = 0; while (i < max && alive[i]) i++;
    if (i === max) return -1;
    alive[i] = 1; asleep[i] = 0; calm[i] = 0; light[i] = 0; ghost[i] = 0; age[i] = 0; hits[i] = 0; info[i] = o.info;
    X.set([o.x, o.y, o.z], i * 3); V.set(o.v || [0, 0, 0], i * 3); W.set(o.w || [0, 0, 0], i * 3);
    euler(i, o.rx || 0, o.ry || 0, o.rz || 0); shape(i, o.hx, o.hy, o.hz, o.rc, o.e); matrix(i);
    count = Math.max(count, i + 1); heap.busy = true;
    return i;
  };
  heap.reshape = (i, hx) => { const k = i * 5; shape(i, hx, S[k + 1], S[k + 2], S[k + 3], S[k + 4]); };
  heap.clear = () => { alive.fill(0, 0, max); info.fill(null); count = 0; tk.fill(0); heap.busy = false; };
  heap.wake = () => { asleep.fill(0, 0, max); calm.fill(0); };
  heap.wakeOne = (i) => { asleep[i] = 0; calm[i] = 0; heap.busy = true; };
  /** Těleso, kterým hýbe stránka (telefon, ruka): poloha, matice natočení po řádcích a rozměry. Rychlost si spočítá z posunu. */
  heap.solid = (id, on, x, y, z, R, dim, dt) => {
    const a = id * 3, m = id * 9;
    if (!on) { alive[id] = 0; return 0; }
    let speed = 0;
    if (alive[id] && dt > 0) {
      const k = 1 / dt, lim = 5200, v = [(x - X[a]) * k, (y - X[a + 1]) * k, (z - X[a + 2]) * k], l = Math.hypot(...v), c = l > lim ? lim / l : 1;
      for (let r = 0; r < 3; r++) V[a + r] = v[r] * c;
      // úhlová rychlost z rozdílu matic: osa a sinus úhlu
      const d = (r, c2) => R[r * 3] * M[m + c2 * 3] + R[r * 3 + 1] * M[m + c2 * 3 + 1] + R[r * 3 + 2] * M[m + c2 * 3 + 2];
      W[a] = (d(2, 1) - d(1, 2)) * 0.5 * k; W[a + 1] = (d(0, 2) - d(2, 0)) * 0.5 * k; W[a + 2] = (d(1, 0) - d(0, 1)) * 0.5 * k;
      speed = l * c + Math.hypot(W[a], W[a + 1], W[a + 2]) * Math.max(dim[0], dim[1]) * 0.6;
    } else { V.fill(0, a, a + 3); W.fill(0, a, a + 3); }
    alive[id] = 1; X[a] = x; X[a + 1] = y; X[a + 2] = z; for (let r = 0; r < 9; r++) M[m + r] = R[r];
    S.set(dim, id * 5); box(id, 0);
    return speed;
  };

  // ---------- dotyky ----------
  const G = new Float64Array(4); // směr od povrchu a vzdálenost
  function sdf(k, x, y, z) { // vzdálenost bodu od vytaženého zaobleného obdélníku
    const hx = S[k], hy = S[k + 1], hz = S[k + 2], rc = S[k + 3], e = S[k + 4];
    const sx = x < 0 ? -1 : 1, sy = y < 0 ? -1 : 1, sz = z < 0 ? -1 : 1, qx = x * sx - hx + rc, qy = y * sy - hy + rc;
    let gx, gy, d;
    if (qx > 0 && qy > 0) { const l = Math.sqrt(qx * qx + qy * qy); d = l - rc; gx = (sx * qx) / l; gy = (sy * qy) / l; }
    else if (qx > qy) { d = qx - rc; gx = sx; gy = 0; } else { d = qy - rc; gx = 0; gy = sy; }
    const wx = d + e, wz = z * sz - hz + e;
    if (wx > 0 && wz > 0) { const l = Math.sqrt(wx * wx + wz * wz); G[0] = (gx * wx) / l; G[1] = (gy * wx) / l; G[2] = (sz * wz) / l; G[3] = l - e; }
    else if (wx > wz) { G[0] = gx; G[1] = gy; G[2] = 0; G[3] = wx - e; } else { G[0] = 0; G[1] = 0; G[2] = sz; G[3] = wz - e; }
    return G[3];
  }
  /** Dotyk: těleso a se opírá o b, n míří od b k a, sep = mezera (záporná = zaboření), (x, y, z) = místo. */
  function contact(a, b, key, nx, ny, nz, sep, x, y, z, mu) {
    if (nc >= MAXC) return;
    const o = nc * 58, A = a * 3, B = b * 3;
    cA[nc] = a; cB[nc] = b; cK[nc] = key; nc++;
    const ax = x - X[A], ay = y - X[A + 1], az = z - X[A + 2], bx = b === WORLD ? 0 : x - X[B], by = b === WORLD ? 0 : y - X[B + 1], bz = b === WORLD ? 0 : z - X[B + 2];
    // dva směry tření kolmé na n
    let tx, ty, tz; if (Math.abs(nx) < 0.6) { const l = Math.sqrt(ny * ny + nz * nz); tx = 0; ty = nz / l; tz = -ny / l; } else { const l = Math.sqrt(nx * nx + nz * nz); tx = -nz / l; ty = 0; tz = nx / l; }
    const ux = ny * tz - nz * ty, uy = nz * tx - nx * tz, uz = nx * ty - ny * tx;
    row(o, a, b, nx, ny, nz, ax, ay, az, bx, by, bz); row(o + 16, a, b, tx, ty, tz, ax, ay, az, bx, by, bz); row(o + 32, a, b, ux, uy, uz, ax, ay, az, bx, by, bz);
    C[o + 48] = sep; C[o + 49] = C[o + 50] = C[o + 51] = 0; C[o + 52] = mu; C[o + 54] = 0;
    // rychlost, se kterou na sebe narazí
    C[o + 53] = nx * (V[A] - V[B]) + ny * (V[A + 1] - V[B + 1]) + nz * (V[A + 2] - V[B + 2]) + C[o + 3] * W[A] + C[o + 4] * W[A + 1] + C[o + 5] * W[A + 2] - C[o + 6] * W[B] - C[o + 7] * W[B + 1] - C[o + 8] * W[B + 2];
    let h = (Math.imul(key, 0x9E3779B1) >>> 18) & (TBL - 1); // ráz z minulého snímku
    while (tk[h]) { if (tk[h] === key) { C[o + 49] = tj[h * 3]; C[o + 50] = tj[h * 3 + 1]; C[o + 51] = tj[h * 3 + 2]; break; } h = (h + 1) & (TBL - 1); }
  }
  function row(o, a, b, x, y, z, ax, ay, az, bx, by, bz) { // směr, páky, odezva obou těles a převrácená hmotnost v tom směru
    const m = a * 9, n = b * 9, ux = ay * z - az * y, uy = az * x - ax * z, uz = ax * y - ay * x, wx = by * z - bz * y, wy = bz * x - bx * z, wz = bx * y - by * x;
    const px = I[m] * ux + I[m + 1] * uy + I[m + 2] * uz, py = I[m + 3] * ux + I[m + 4] * uy + I[m + 5] * uz, pz = I[m + 6] * ux + I[m + 7] * uy + I[m + 8] * uz;
    const qx = I[n] * wx + I[n + 1] * wy + I[n + 2] * wz, qy = I[n + 3] * wx + I[n + 4] * wy + I[n + 5] * wz, qz = I[n + 6] * wx + I[n + 7] * wy + I[n + 8] * wz;
    C[o] = x; C[o + 1] = y; C[o + 2] = z; C[o + 3] = ux; C[o + 4] = uy; C[o + 5] = uz; C[o + 6] = wx; C[o + 7] = wy; C[o + 8] = wz;
    C[o + 9] = px; C[o + 10] = py; C[o + 11] = pz; C[o + 12] = qx; C[o + 13] = qy; C[o + 14] = qz;
    const k = mass(a) + mass(b) + ux * px + uy * py + uz * pz + wx * qx + wy * qy + wz * qz; C[o + 15] = k > 0 ? 1 / k : 0;
  }
  const mass = (i) => (i < max && !asleep[i] ? im[i] : 0);
  function around(i, reach) { // podlaha, oblouk ke stěně, okraje záběru a přední hrana
    const a = i * 3, m = i * 9, o = i * SMP * 3, e = S[i * 5 + 4], { f, floor, wall, cove, hw, hh, front, side } = env;
    const cy = floor - cove, cz = cove - wall, z0 = f * (1 - floor / hh), rl = Math.hypot(hh, f), rn = f / rl, rz = hh / rl, sl = Math.hypot(hw, f), sn = f / sl, sz = hw / sl; // z0: tady podlaha mizí pod spodní hranou okna, dál k divákovi stoupá s ní
    for (let j = 0; j < pn[i]; j++) {
      const q = o + j * 3, sx = P[q], sy = P[q + 1], s2 = P[q + 2];
      const x = X[a] + M[m] * sx + M[m + 1] * sy + M[m + 2] * s2, y = X[a + 1] + M[m + 3] * sx + M[m + 4] * sy + M[m + 5] * s2, z = X[a + 2] + M[m + 6] * sx + M[m + 7] * sy + M[m + 8] * s2, key = (i << 16) | (j << 9) | 256;
      let d = floor - y - e; // podlaha
      if (z > z0) { d = (hh - y) * rn - z * rz - e; if (d < reach) contact(i, WORLD, key, 0, -rn, -rz, d, x, y + rn * e, z + rz * e, 0.06); }
      else if (z < cz && y > cy) { const dy = y - cy, dz = z - cz, l = Math.sqrt(dy * dy + dz * dz); d = cove - l - e; if (d < reach) contact(i, WORLD, key, 0, -dy / l, -dz / l, d, x, y + (dy / l) * e, z + (dz / l) * e, 0.35); }
      else if (d < reach) contact(i, WORLD, key, 0, -1, 0, d, x, y + e, z, 0.5);
      if (y <= cy) { d = z + wall - e; if (d < reach) contact(i, WORLD, key | 1, 0, 0, 1, d, x, y, z - e, 0.2); }
      d = front - z - e; if (d < reach) contact(i, WORLD, key | 2, 0, 0, -1, d, x, y, z + e, 0.1);
      // boční stěny leží kousek za okrajem okna a rozšiřují se s hloubkou jako záběr
      const w = (Math.abs(x) - hw) * sn + z * sz - side; if (-w - e < reach) contact(i, WORLD, key | 3, x > 0 ? -sn : sn, 0, -sz, -w - e, x + (x > 0 ? sn : -sn) * e, y, z + sz * e, 0.1);
    }
  }
  function touch(i, b, reach, mu) { // body bubliny i proti povrchu tělesa b
    const a = i * 3, m = i * 9, c = b * 3, n = b * 9, k = b * 5, o = i * SMP * 3, e = S[i * 5 + 4];
    const tx = X[a] - X[c], ty = X[a + 1] - X[c + 1], tz = X[a + 2] - X[c + 2];
    const lx = M[n] * tx + M[n + 3] * ty + M[n + 6] * tz, ly = M[n + 1] * tx + M[n + 4] * ty + M[n + 7] * tz, lz = M[n + 2] * tx + M[n + 5] * ty + M[n + 8] * tz;
    const r0 = M[n] * M[m] + M[n + 3] * M[m + 3] + M[n + 6] * M[m + 6], r1 = M[n] * M[m + 1] + M[n + 3] * M[m + 4] + M[n + 6] * M[m + 7], r2 = M[n] * M[m + 2] + M[n + 3] * M[m + 5] + M[n + 6] * M[m + 8];
    const r3 = M[n + 1] * M[m] + M[n + 4] * M[m + 3] + M[n + 7] * M[m + 6], r4 = M[n + 1] * M[m + 1] + M[n + 4] * M[m + 4] + M[n + 7] * M[m + 7], r5 = M[n + 1] * M[m + 2] + M[n + 4] * M[m + 5] + M[n + 7] * M[m + 8];
    const r6 = M[n + 2] * M[m] + M[n + 5] * M[m + 3] + M[n + 8] * M[m + 6], r7 = M[n + 2] * M[m + 1] + M[n + 5] * M[m + 4] + M[n + 8] * M[m + 7], r8 = M[n + 2] * M[m + 2] + M[n + 5] * M[m + 5] + M[n + 8] * M[m + 8];
    const far = e + reach, hx = S[k] + far, hy = S[k + 1] + far, hz = S[k + 2] + far;
    for (let j = 0; j < pn[i]; j++) {
      const q = o + j * 3, sx = P[q], sy = P[q + 1], sz = P[q + 2], x = lx + r0 * sx + r1 * sy + r2 * sz; if (x > hx || x < -hx) continue;
      const y = ly + r3 * sx + r4 * sy + r5 * sz; if (y > hy || y < -hy) continue;
      const z = lz + r6 * sx + r7 * sy + r8 * sz; if (z > hz || z < -hz) continue;
      const d = sdf(k, x, y, z) - e; if (d > reach) continue;
      const gx = G[0], gy = G[1], gz = G[2], nx = M[n] * gx + M[n + 1] * gy + M[n + 2] * gz, ny = M[n + 3] * gx + M[n + 4] * gy + M[n + 5] * gz, nz = M[n + 6] * gx + M[n + 7] * gy + M[n + 8] * gz, w = e + d * 0.5;
      contact(i, b, (i << 16) | (j << 9) | b + 1, nx, ny, nz, d, X[a] + M[m] * sx + M[m + 1] * sy + M[m + 2] * sz - nx * w, X[a + 1] + M[m + 3] * sx + M[m + 4] * sy + M[m + 5] * sz - ny * w, X[a + 2] + M[m + 6] * sx + M[m + 7] * sy + M[m + 8] * sz - nz * w, mu);
    }
  }

  // ---------- krok ----------
  function solve(h, soft) {
    const inv = 1 / h, om = 2 * Math.PI * Math.min(30, 0.22 * inv), a1 = 20 + h * om, a2 = h * om * a1, a3 = 1 / (1 + a2), rate = om / a1, push = 900;
    for (let c = 0; c < nc; c++) {
      const o = c * 58, A = cA[c] * 3, B = cB[c] * 3, ma = mass(cA[c]), mb = mass(cB[c]);
      let vx = V[A] - V[B], vy = V[A + 1] - V[B + 1], vz = V[A + 2] - V[B + 2];
      // tření
      const lim = C[o + 52] * C[o + 49];
      for (let r = 16; r < 48; r += 16) {
        const p = o + r, vt = C[p] * vx + C[p + 1] * vy + C[p + 2] * vz + C[p + 3] * W[A] + C[p + 4] * W[A + 1] + C[p + 5] * W[A + 2] - C[p + 6] * W[B] - C[p + 7] * W[B + 1] - C[p + 8] * W[B + 2], s = o + 49 + (r >> 4), was = C[s];
        let j = was - C[p + 15] * vt; j = j > lim ? lim : j < -lim ? -lim : j; C[s] = j; j -= was;
        hit(p, A, B, ma * j, mb * j, j); vx = V[A] - V[B]; vy = V[A + 1] - V[B + 1]; vz = V[A + 2] - V[B + 2];
      }
      // náraz a podpora
      const ax = dX[A] - dX[B], ay = dX[A + 1] - dX[B + 1], az = dX[A + 2] - dX[B + 2];
      const sep = C[o + 48] + C[o] * ax + C[o + 1] * ay + C[o + 2] * az + C[o + 3] * dA[A] + C[o + 4] * dA[A + 1] + C[o + 5] * dA[A + 2] - C[o + 6] * dA[B] - C[o + 7] * dA[B + 1] - C[o + 8] * dA[B + 2];
      let bias = 0, ms = 1, is = 0;
      if (sep > 0) bias = sep * inv; else if (soft) { bias = Math.max(rate * sep, -push); ms = a2 * a3; is = a3; }
      const vn = C[o] * vx + C[o + 1] * vy + C[o + 2] * vz + C[o + 3] * W[A] + C[o + 4] * W[A + 1] + C[o + 5] * W[A + 2] - C[o + 6] * W[B] - C[o + 7] * W[B + 1] - C[o + 8] * W[B + 2];
      const was = C[o + 49], j = Math.max(0, was - C[o + 15] * ms * (vn + bias) - is * was), d = j - was; C[o + 49] = j; if (j > C[o + 54]) C[o + 54] = j;
      hit(o, A, B, ma * d, mb * d, d);
    }
  }
  function hit(p, A, B, ja, jb, j) {
    V[A] += C[p] * ja; V[A + 1] += C[p + 1] * ja; V[A + 2] += C[p + 2] * ja; W[A] += C[p + 9] * j; W[A + 1] += C[p + 10] * j; W[A + 2] += C[p + 11] * j;
    if (jb) { V[B] -= C[p] * jb; V[B + 1] -= C[p + 1] * jb; V[B + 2] -= C[p + 2] * jb; W[B] -= C[p + 12] * j; W[B + 1] -= C[p + 13] * j; W[B + 2] -= C[p + 14] * j; }
  }
  /** Posune svět o dt vteřin. */
  heap.step = (dt) => {
    if (!count) { heap.busy = false; return; }
    const subs = Math.max(2, Math.min(8, Math.round(dt * 240))), h = dt / subs, { g } = env;
    nc = 0; I.fill(0, max * 9); dX.fill(0); dA.fill(0);
    let solids = []; for (const id of [PHONE, HAND]) if (alive[id]) solids.push(id);
    for (let i = 0; i < count; i++) if (alive[i]) { inertia(i); box(i, 3); }
    for (let i = 0; i < count; i++) {
      if (!alive[i] || ghost[i]) continue;
      const a = i * 3, fast = Math.sqrt(V[a] ** 2 + V[a + 1] ** 2 + V[a + 2] ** 2);
      if (!asleep[i]) around(i, Math.min(46, 3 + fast * dt));
      for (const b of solids) { // telefon a kurzor
        const c = b * 3; if (Math.abs(X[a] - X[c]) > ext[a] + ext[c] + 30 || Math.abs(X[a + 1] - X[c + 1]) > ext[a + 1] + ext[c + 1] + 30 || Math.abs(X[a + 2] - X[c + 2]) > ext[a + 2] + ext[c + 2] + 30) continue;
        const move = Math.abs(V[c]) + Math.abs(V[c + 1]) + Math.abs(V[c + 2]) + (Math.abs(W[c]) + Math.abs(W[c + 1]) + Math.abs(W[c + 2])) * 300;
        if (asleep[i]) { if (move < 30) continue; const was = nc; touch(i, b, 4, 0.25); if (nc > was) { nc = was; asleep[i] = 0; calm[i] = 0; inertia(i); around(i, 3); } else continue; }
        touch(i, b, Math.min(60, 3 + (fast + move) * dt), 0.25);
      }
      for (let j = i + 1; j < count; j++) {
        if (!alive[j] || ghost[j] || (asleep[i] && asleep[j])) continue;
        const b = j * 3; if (Math.abs(X[a] - X[b]) > ext[a] + ext[b] || Math.abs(X[a + 1] - X[b + 1]) > ext[a + 1] + ext[b + 1] || Math.abs(X[a + 2] - X[b + 2]) > ext[a + 2] + ext[b + 2]) continue;
        const vx = V[a] - V[b], vy = V[a + 1] - V[b + 1], vz = V[a + 2] - V[b + 2], rel = Math.sqrt(vx * vx + vy * vy + vz * vz), from = nc, reach = Math.min(30, 3 + rel * dt);
        touch(i, j, reach, 0.42); touch(j, i, reach, 0.42);
        if (nc > from && rel > 60) { // do spící zprávy něco vrazilo
          for (const q of [i, j]) if (asleep[q]) { asleep[q] = 0; calm[q] = 0; nc = from; inertia(q); if (q > i) touch(i, j, reach, 0.42), touch(j, i, reach, 0.42); else { around(q, 3); touch(i, j, reach, 0.42); touch(j, i, reach, 0.42); } }
        }
      }
    }
    // rázy z minula rovnou na začátek
    for (let k = 0; k < subs; k++) {
      for (let i = 0; i < count; i++) {
        if (!alive[i] || asleep[i]) continue;
        const a = i * 3, L = light[i], lin = Math.exp(-h * (0.12 + 1.5 * L)), ang = Math.exp(-h * (0.9 + 0.5 * L));
        V[a + 1] += g * (1 - 1.62 * L) * h; V[a] *= lin; V[a + 1] *= lin; V[a + 2] *= lin; W[a] *= ang; W[a + 1] *= ang; W[a + 2] *= ang;
      }
      for (let c = 0; c < nc; c++) { const o = c * 58, A = cA[c] * 3, B = cB[c] * 3, ma = mass(cA[c]), mb = mass(cB[c]); hit(o, A, B, ma * C[o + 49], mb * C[o + 49], C[o + 49]); hit(o + 16, A, B, ma * C[o + 50], mb * C[o + 50], C[o + 50]); hit(o + 32, A, B, ma * C[o + 51], mb * C[o + 51], C[o + 51]); }
      solve(h, true);
      for (let i = 0; i < N; i++) {
        if (!alive[i] || asleep[i]) continue;
        const a = i * 3, q = i * 4;
        for (let r = 0; r < 3; r++) { dX[a + r] += V[a + r] * h; dA[a + r] += W[a + r] * h; }
        if (i >= max) continue;
        X[a] += V[a] * h; X[a + 1] += V[a + 1] * h; X[a + 2] += V[a + 2] * h;
        const x = Q[q], y = Q[q + 1], z = Q[q + 2], w = Q[q + 3], ox = W[a] * h * 0.5, oy = W[a + 1] * h * 0.5, oz = W[a + 2] * h * 0.5;
        const nx = x + ox * w + oy * z - oz * y, ny = y + oy * w + oz * x - ox * z, nz = z + oz * w + ox * y - oy * x, nw = w - ox * x - oy * y - oz * z, l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw);
        Q[q] = nx * l; Q[q + 1] = ny * l; Q[q + 2] = nz * l; Q[q + 3] = nw * l;
      }
      solve(h, false);
    }
    heap.knock = 0;
    for (let c = 0; c < nc; c++) { // odraz
      const o = c * 58, was = C[o + 53]; if (was > -170 || !C[o + 54]) continue;
      if (-was > heap.knock) heap.knock = -was;
      const A = cA[c] * 3, B = cB[c] * 3, vn = C[o] * (V[A] - V[B]) + C[o + 1] * (V[A + 1] - V[B + 1]) + C[o + 2] * (V[A + 2] - V[B + 2]) + C[o + 3] * W[A] + C[o + 4] * W[A + 1] + C[o + 5] * W[A + 2] - C[o + 6] * W[B] - C[o + 7] * W[B + 1] - C[o + 8] * W[B + 2];
      const j = Math.max(0, C[o + 49] - C[o + 15] * (vn + 0.24 * was)), d = j - C[o + 49]; C[o + 49] = j; hit(o, A, B, mass(cA[c]) * d, mass(cB[c]) * d, d);
    }
    tk.fill(0);
    for (let c = 0; c < nc; c++) { const o = c * 58; if (C[o + 49] <= 0) continue; let h2 = (Math.imul(cK[c], 0x9E3779B1) >>> 18) & (TBL - 1); while (tk[h2]) h2 = (h2 + 1) & (TBL - 1); tk[h2] = cK[c]; tj[h2 * 3] = C[o + 49]; tj[h2 * 3 + 1] = C[o + 50]; tj[h2 * 3 + 2] = C[o + 51]; }
    for (let c = 0; c < nc; c++) if (C[c * 58 + 49] > 0) { hits[cA[c]] = 1; if (cB[c] < max) hits[cB[c]] = 1; }
    // kdo se půl vteřiny nepohne, usne; kdo odletěl, uvolní místo
    let busy = false, top = 0;
    for (let i = 0; i < count; i++) {
      if (!alive[i]) continue;
      const a = i * 3; age[i] += dt; matrix(i);
      const up = (env.hh * (env.f - X[a + 2])) / env.f;
      if ((light[i] > 0.5 && X[a + 1] < -up - S[i * 5] - 40) || X[a + 2] > env.f * 0.9 || X[a + 1] > env.floor * 3) { alive[i] = 0; info[i] = null; continue; }
      top = i + 1;
      if (asleep[i]) continue;
      const slow = V[a] ** 2 + V[a + 1] ** 2 + V[a + 2] ** 2 < 130 && W[a] ** 2 + W[a + 1] ** 2 + W[a + 2] ** 2 < 0.02;
      calm[i] = slow ? calm[i] + dt : 0;
      if (calm[i] > 0.45 && !light[i]) { asleep[i] = 1; V.fill(0, a, a + 3); W.fill(0, a, a + 3); } else busy = true;
    }
    count = top; heap.busy = busy; heap.contacts = nc;
  };
  alive[WORLD] = 0;
  return heap;
}

// ---------- zprávy ----------
// Vlevo co ti kdo píše, vpravo co odejde za tebe. Všechno vymyšlené.
const TALK = [
  ['žiješ?', 'žiju xd'], ['halo?', 'tady'], ['???', 'už píšu'], ['kde jsi', 'za pět minut tam'], ['Volej mámě!', 'volám jí hned'], ['odepíšeš?', 'vždyť píšu 😄'], ['přijdeš?', 'přijdu'], ['😡', '❤️'],
  ['Stihneš to do pátku?', 'Stihnu to do čtvrtka.'], ['jdeme na pivo?', 'v sedm na místě'], ['proč neodepisuješ', 'už odepisuju'], ['haló, Země volá', 'příjem 😄'], ['máš čas?', 'po šesté jo'], ['vidím, že jsi online', 'no jo, už píšu'],
  ['Kdy přijedeš? Babička', 'V neděli. Bude řízek?'], ['tak nic', 'tak jo!'], ['co děláš?', 'čekám na tebe'], ['🙄', '😘'], ['Pošleš tu fakturu?', 'Už letí.'], ['večer kino?', 'jo, vyber film'], ['spíš?', 'už ne'], ['seš tam?', 'jsem tu'],
  ['chybíš mi', 'ty mně taky'], ['Dorazíš na poradu?', 'Dorazím, beru kafe.'], ['co bude k večeři', 'to, co uvaříš 😇'], ['vrátíš mi tu bundu?', 'zítra ji máš'], ['ozvi se', 'večer volám'], ['rande v pátek?', 'jasně, kde?'], ['mlčíš', 'už ne'], ['dáš vědět?', 'dávám vědět'],
  ['Kolik vás přijde?', 'Čtyři a pes.'], ['mám ti volat?', 'radši piš'], ['no?', 'no jasně'], ['kdy už', 'teď'], ['👀', '😂'], ['potřebuju radu', 'povídej'], ['jíš doma?', 'jím, dvě porce'], ['haloooo', 'jsem tuuu'], ['tak co?', 'jdu do toho'], ['?', '!'],
];

const FIRST = [0.62, 0.46, 0.34, 0.24, 0.15]; // mezery mezi prvními zprávami ve vteřinách
/** Hromada na úvodní stránce: sype zprávy, nechá je odepsat vlnou světla a připraví data pro kreslení. */
export function createPile(studio, type, side) {
  const heap = createHeap(190), D = new Float32Array(heap.max * 20), G = { hy: 30, m: false, vw: 1, vh: 1, f: 2000, U: 1, sx: 1 }, bag = [];
  const it = Array.from({ length: heap.max }, () => ({ q: 0, a: 0, k: 0, v: 0, on: 0, hue: 0 })), order = [];
  let cells = null, due = 0, clock = 0, ramp = 0;
  const pile = { heap, data: D, n: 0, shape: [1, 1, 1], type: 10, box: null, hit: [0, 0, 0, 1], busy: false, rate: 0, want: 0, left: 0, haste: 0, sent: 0, knock: 0 }; // sent a knock: kolik zpráv v posledním kroku odešlo a jak silně něco dopadlo
  const rnd = (a = 0, b = 1) => a + (b - a) * Math.random();
  pile.fit = ({ vw, vh, sh, m, U, f, floor }) => {
    const hy = (m ? 23 : 36) * U, same = cells && G.vw === vw && G.vh === vh && G.m === m;
    if (same) return;
    Object.assign(G, { vw, vh, sh, m, U, f, hy });
    if (!cells) { const E = Math.min(72, Math.ceil(2 * hy * type * Math.min(devicePixelRatio || 1, m ? 3 : 2) / 4) * 4), list = TALK.slice(0, m ? 34 : 99); cells = studio.texts([...list.map((t) => t[0]), ...list.map((t) => t[1])], E); G.half = list.length; }
    Object.assign(heap.env, { f, floor, wall: (m ? 135 : 250) * U, cove: 1, hw: vw / 2, hh: sh - vh / 2 + hy * 0.55, front: (m ? 145 : 300) * U, g: (m ? 2900 : 4300) * U, side: hy * 2.4 });
    pile.shape = [hy * 0.48, hy, hy * 0.40]; pile.type = 2 * hy * type;
    pile.box = { x: vw / 2 * 1.35, floor: floor + 4, wall: (m ? 175 : 300) * U, front: (m ? 185 : 340) * U, up: vh * 0.62 };
    heap.clear(); pile.n = 0; pile.busy = false;
  };
  const wide = (c) => Math.max(G.hy, G.hy * (type * c.wide + 2 * side)); // poloviční šířka bubliny podle textu
  function text() { if (!bag.length) { for (let i = 0; i < G.half; i++) bag.push(i); for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(rnd(0, i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } } return bag.pop(); }
  /** Jedna zpráva; bez místa spadne shora. */
  pile.drop = (at = {}) => {
    const { hy, vw, m, f, U } = G, far = !m && at.x === undefined && rnd() < 0.3, t = at.t ?? text(), hx = wide(cells[t]), z = at.z ?? (m ? rnd() < 0.6 ? rnd(60, 125) : rnd(-110, -60) : rnd(-190, 150)) * U, x = at.x ?? (m ? rnd(-0.44, 0.46) : far ? rnd(0.03, 0.22) : rnd(0, 0.5)) * vw;
    const i = heap.add({ hx, hy, hz: pile.shape[0], rc: hy, e: pile.shape[2], x, z, y: at.y ?? -heap.env.hh * (f - z) / f - hx - hy, rx: rnd(-0.4, 0.4), ry: rnd(-0.5, 0.5), rz: rnd(-0.7, 0.7), v: at.v || [far ? -rnd(500, 1500) * U : rnd(-60, 60), (rnd(200, 700) + pile.haste) * U, 0], // far: pod text vlevo přiletí obloukem, ať nepadá přes nadpis
      w: at.w || [rnd(-2, 2), rnd(-1.5, 1.5), rnd(-2.4, 2.4)] });
    if (i >= 0) Object.assign(it[i], { q: t, a: t + G.half, k: 0, v: 0, on: 0, hue: 0, in: 0, hit: 0 });
    return i;
  };
  /** Hotová hromada n zpráv: narovná je nad zem a nechá je sesypat dřív, než se cokoliv ukáže. */
  pile.fill = (n, seconds, phone) => {
    const { hy, vw, U } = G, rows = G.m ? [-95, 95] : [-170, -20, 120]; let y = heap.env.floor - hy * 1.3, x = -vw * 0.5, r = 0;
    for (let i = 0; i < n; i++) {
      const t = text(), hx = wide(cells[t]);
      if (x + 2 * hx > vw * 0.52) { x = -vw * 0.5 + rnd(0, 60); if (++r === rows.length) { r = 0; y -= hy * 2.3; } }
      pile.drop({ t, x: x + hx, y: y + rnd(-6, 6), z: rows[r] * U + rnd(-14, 14), v: [0, 0, 0], w: [0, 0, 0] }); x += 2 * hx + rnd(6, 40);
    }
    for (let t = 0; t < seconds; t += 1 / 60) { if (phone) solid(phone, 1 / 60); heap.step(1 / 60); }
  };
  const solid = (p, dt) => heap.solid(heap.PHONE, true, p.x, p.y, p.z || 0, p.R, [210.5 * p.k, 446.5 * p.k, 22.5 * p.k, 90 * p.k, 6.5 * p.k], dt);
  /** Ruka: kurzor nebo prst sahá do hromady jako tyč. */
  pile.hand = (x, y) => { if (!pile.at) grip = 0; pile.at = x === null ? null : [x - G.vw / 2, y - G.vh / 2]; };
  const ROD = [1, 0, 0, 0, 1, 0, 0, 0, 1]; let grip = 0; // prst se do hromady zaboří postupně, ne naráz
  /** Která zpráva je pod bodem obrazovky (ta nejblíž k divákovi), nebo -1. */
  pile.under = (sx, sy) => {
    const { f, vw, vh } = G, { X, M, S } = heap, d = [sx - vw / 2, sy - vh / 2, -f]; let best = -1, at = Infinity;
    for (let i = 0; i < heap.n; i++) {
      if (!heap.alive[i] || it[i].on) continue;
      const a = i * 3, m = i * 9, k = i * 5, o = [-X[a], -X[a + 1], f - X[a + 2]], half = [S[k], S[k + 1], S[k + 2]], lo = [], ld = []; let t0 = 0, t1 = 9;
      for (let r = 0; r < 3; r++) {
        lo[r] = M[m + r] * o[0] + M[m + 3 + r] * o[1] + M[m + 6 + r] * o[2]; ld[r] = M[m + r] * d[0] + M[m + 3 + r] * d[1] + M[m + 6 + r] * d[2];
        const q = 1 / (ld[r] || 1e-9), u = (-half[r] - lo[r]) * q, w = (half[r] - lo[r]) * q; t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w));
      }
      if (t0 > t1 || t0 >= at) continue;
      const t = (t0 + t1) / 2, x = Math.max(0, Math.abs(lo[0] + ld[0] * t) - half[0] + half[1]), y = lo[1] + ld[1] * t;
      if (x * x + y * y < half[1] * half[1]) { best = i; at = t0; }
    }
    return best;
  };
  /** Ťuknutí odepíše jednu zprávu. */
  pile.tap = (sx, sy) => {
    const i = pile.under(sx, sy); if (i < 0) return false;
    const a = i * 3, { V, W } = heap, { U } = G; it[i].on = 1; pile.sent++; heap.wakeOne(i);
    V[a] += rnd(-160, 160) * U; V[a + 1] = -rnd(900, 1200) * U; V[a + 2] += rnd(0, 200) * U; W[a] += rnd(-3, 3); W[a + 1] += rnd(-3, 3); W[a + 2] += rnd(-2, 2);
    return true;
  };
  function answered(i, x, y) { // odepsáno: vlna ji odhodí, přestane cokoliv vážit a letí pryč
    const o = it[i], a = i * 3, { X, V, W } = heap, { hy, U } = G; o.on = 1; pile.sent++;
    const dx = X[a] - x, dy = X[a + 1] - y, l = Math.hypot(dx, dy) || 1, push = (G.m ? 460 : 1050) * U * rnd(0.6, 1.25);
    heap.wakeOne(i); V[a] += (dx / l) * push; V[a + 1] += (dy / l) * push * 0.3 - (G.m ? 620 : 1150) * U * rnd(0.7, 1.2); V[a + 2] += rnd(-0.2, 0.5) * push;
    W[a] += rnd(-3, 3); W[a + 1] += rnd(-3, 3); W[a + 2] += rnd(-2.4, 2.4);
  }
  pile.blow = () => { for (let i = 0; i < heap.n; i++) if (heap.alive[i] && !it[i].on) answered(i, 0, G.vh); };
  /** Posune hromadu o dt vteřin. phone = poloha telefonu s maticí R, hit = vlna světla [x, y, poloměr, okraj] v bodech obrazovky nebo null. */
  pile.step = (dt, phone, hit) => {
    const { f, vw, vh, hy } = G; clock += dt; pile.sent = pile.knock = 0;
    if (dt > 0) {
      while (pile.left > 0 && pile.rate > 0 && heap.n < pile.want && clock >= due) { pile.drop(); pile.left--; ramp++; due = clock + (FIRST[ramp - 1] || rnd(0.5, 1.5) / pile.rate); } // první přijdou po jedné, pak se to utrhne
      const moved = solid(phone, dt);
      if (pile.at) { grip += (1 - grip) * Math.min(1, dt * 7); const w = hy * (0.12 + 0.68 * grip); heap.solid(heap.HAND, true, pile.at[0], pile.at[1], 0, ROD, [w, w, 900, w, 1], dt); } else heap.solid(heap.HAND, false);
      if (hit) for (let i = 0; i < heap.n; i++) if (heap.alive[i] && !it[i].on) {
        const a = i * 3, p = f / (f - heap.X[a + 2]);
        if (heap.X[a + 1] * p < -vh / 2 - hy) { heap.alive[i] = 0; continue; } // co ještě nespadlo do záběru, už nepřijde
        if (Math.hypot(vw / 2 + heap.X[a] * p - hit[0], vh / 2 + heap.X[a + 1] * p - hit[1]) < hit[2] - hit[3] * 0.3) answered(i, (hit[0] - vw / 2) / p, (hit[1] - vh / 2) / p);
      }
      for (let i = 0; i < heap.n; i++) if (heap.alive[i]) { const o = it[i]; o.in += ((heap.hits[i] && !o.on ? 1 : 0) - o.in) * Math.min(1, dt * 9); } // do hromady patří, co už na něco dopadlo
      for (let i = 0; i < heap.n; i++) if (heap.alive[i] && it[i].on) {
        const o = it[i]; o.hit += dt; if (o.hit > 0.8) heap.ghost[i] = 1; // co se mezitím někde zaklínilo, projde skrz
        heap.light[i] = Math.min(1, heap.light[i] + dt * 3.2); o.hue = Math.min(1, o.hue + dt * 4);
        o.v += ((1 - o.k) * 260 - o.v * 22) * dt; o.k += o.v * dt; if (Math.abs(1 - o.k) + Math.abs(o.v) > 0.002) heap.reshape(i, wide(cells[o.q]) + (wide(cells[o.a]) - wide(cells[o.q])) * o.k);
      }
      if (heap.n) heap.step(dt);
      pile.knock = heap.knock;
    }
    // data pro grafickou kartu, nejbližší první
    order.length = 0; for (let i = 0; i < heap.n; i++) if (heap.alive[i]) order.push(i);
    order.sort((a, b) => heap.X[b * 3 + 2] - heap.X[a * 3 + 2]);
    order.forEach((i, j) => {
      const o = it[i], d = j * 20, a = i * 3, q = i * 4, t = Math.min(1, Math.max(0, o.k));
      D[d] = heap.X[a]; D[d + 1] = heap.X[a + 1]; D[d + 2] = heap.X[a + 2]; D[d + 3] = o.hue; D.set(heap.Q.subarray(q, q + 4), d + 4);
      D[d + 8] = heap.S[i * 5]; D[d + 9] = heap.S[i * 5 + 1]; D[d + 10] = 1 - t; D[d + 11] = t; D.set(cells[o.q].uv, d + 12); D.set(cells[o.a].uv, d + 16); D[d + 19] = o.in;
    });
    pile.n = order.length; pile.hit = hit || [0, 0, 0, 1]; pile.busy = heap.busy || (pile.left > 0 && pile.rate > 0 && heap.n < pile.want);
  };
  /** Začne se sypat n zpráv, nejrychleji `rate` za vteřinu; at = kolikátou se začíná (první chodí po jedné), haste = o kolik rychleji padají. */
  pile.rain = (n, rate, at = 0, haste = 0) => { Object.assign(pile, { left: n, rate, haste, want: heap.max - 4 }); ramp = at; due = clock; pile.busy = true; };
  pile.clear = () => { heap.clear(); pile.n = 0; pile.busy = false; pile.left = 0; };
  return pile;
}
