// QR kód s odkazem na průvodce a na pozvánku. Bez knihovny a bez cizí služby.
// Umí jen to, co potřebujeme: text v bajtech, oprava chyb M, verze 1 až 6 (do 106 znaků).

const EC = [10, 16, 26, 18, 24, 16]; // opravné bajty na blok
const BLOCKS = [1, 1, 1, 2, 2, 4];
const DATA = [16, 28, 44, 32, 43, 27]; // datové bajty na blok

// násobení v GF(256)
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i += 1) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255];
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function correction(data, size) {
  let gen = [1];
  for (let i = 0; i < size; i += 1) {
    const next = new Array(gen.length + 1).fill(0);
    gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]); });
    gen = next;
  }
  const rest = [...data, ...new Array(size).fill(0)];
  for (let i = 0; i < data.length; i += 1) {
    const f = rest[i];
    if (f) gen.forEach((g, j) => { rest[i + j] ^= mul(g, f); });
  }
  return rest.slice(data.length);
}

const MASKS = [
  (x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2, (x, y) => ((x * y) % 2) + ((x * y) % 3),
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2,
];

/** Jak moc by kód mátl čtečku (podle normy). Vybírá se maska s nejnižším číslem. */
function penalty(m) {
  const n = m.length;
  let p = 0;
  let dark = 0;
  for (const at of [(i, j) => m[i][j], (i, j) => m[j][i]]) {
    for (let i = 0; i < n; i += 1) {
      let line = '';
      for (let j = 0; j < n; j += 1) line += at(i, j) ? '1' : '0';
      for (const run of line.match(/0{5,}|1{5,}/g) || []) p += run.length - 2;
      for (let j = 0; j + 11 <= n; j += 1) if (/^(10111010000|00001011101)$/.test(line.slice(j, j + 11))) p += 40;
    }
  }
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      dark += m[y][x];
      if (x < n - 1 && y < n - 1 && m[y][x] + m[y][x + 1] + m[y + 1][x] + m[y + 1][x + 1] === 4 * m[y][x]) p += 3;
    }
  }
  return p + Math.floor(Math.abs((dark * 20) / (n * n) - 10)) * 10;
}

/** Text → matice nul a jedniček. */
export function qrMatrix(text) {
  const bytes = [...Buffer.from(text, 'utf8')];
  const v = DATA.findIndex((d, i) => d * BLOCKS[i] - 2 >= bytes.length);
  if (v < 0) throw new Error('QR: text je moc dlouhý');
  const total = DATA[v] * BLOCKS[v];

  let bits = `0100${bytes.length.toString(2).padStart(8, '0')}${bytes.map((b) => b.toString(2).padStart(8, '0')).join('')}`;
  bits += '0'.repeat(Math.min(4, total * 8 - bits.length));
  bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0');
  const data = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
  for (let i = 0; data.length < total; i += 1) data.push(i % 2 ? 17 : 236);

  const parts = Array.from({ length: BLOCKS[v] }, (_, i) => data.slice(i * DATA[v], (i + 1) * DATA[v]));
  const fixes = parts.map((p) => correction(p, EC[v]));
  const out = [];
  for (let i = 0; i < DATA[v]; i += 1) for (const p of parts) out.push(p[i]);
  for (let i = 0; i < EC[v]; i += 1) for (const f of fixes) out.push(f[i]);
  const stream = out.map((b) => b.toString(2).padStart(8, '0')).join('');

  const n = 21 + v * 4;
  const m = Array.from({ length: n }, () => new Array(n).fill(0));
  const fixed = Array.from({ length: n }, () => new Array(n).fill(false));
  const set = (x, y, on) => { if (x >= 0 && y >= 0 && x < n && y < n) { m[y][x] = on ? 1 : 0; fixed[y][x] = true; } };
  for (let i = 0; i < n; i += 1) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
    for (let y = -4; y <= 4; y += 1) for (let x = -4; x <= 4; x += 1) { const r = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, r !== 2 && r !== 4); }
  }
  if (v) for (let y = -2; y <= 2; y += 1) for (let x = -2; x <= 2; x += 1) set(n - 7 + x, n - 7 + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);

  const format = (mask) => {
    let rem = mask; // oprava chyb M má kód 00
    for (let i = 0; i < 10; i += 1) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    const f = ((mask << 10) | rem) ^ 0x5412;
    const bit = (i) => (f >> i) & 1;
    for (let i = 0; i <= 5; i += 1) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i += 1) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i += 1) set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i += 1) set(8, n - 15 + i, bit(i));
    set(8, n - 8, 1);
  };
  format(0); // zabere místo, skutečná maska se zapíše níž

  let i = 0;
  for (let right = n - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < n; step += 1) {
      for (const x of [right, right - 1]) {
        const y = ((right + 1) & 2) === 0 ? n - 1 - step : step;
        if (!fixed[y][x]) { m[y][x] = stream[i] === '1' ? 1 : 0; i += 1; }
      }
    }
  }

  const flip = (mask) => { for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) if (!fixed[y][x] && MASKS[mask](x, y) === 0) m[y][x] ^= 1; };
  let best = 0;
  let least = Infinity;
  for (let k = 0; k < 8; k += 1) {
    flip(k); format(k);
    const p = penalty(m);
    if (p < least) { least = p; best = k; }
    flip(k);
  }
  flip(best); format(best);
  return m;
}

/** Text → SVG s tichou zónou kolem: kulaté tečky, zaoblené rohy a uprostřed místo pro Chromíka (logo = data: adresa obrázku). */
export function qrSvg(text, { margin = 3, logo = '' } = {}) {
  const m = qrMatrix(text);
  const n = m.length;
  const size = n + margin * 2;
  const mid = (n - 1) / 2;
  const hole = logo ? n * 0.115 : 0; // zakryje asi 4 % kódu, oprava chyb M jich zvládne 15
  const corner = (x, y) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
  let d = '';
  const dot = (x, y, w) => { d += `M${x + margin + 0.46} ${y + margin + 0.04}h${w - 0.92}a.46 .46 0 0 1 0 .92h-${w - 0.92}a.46 .46 0 0 1 0-.92z`; };
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const on = (i) => i < n && m[y][i] && !corner(i, y) && Math.hypot(i - mid, y - mid) > hole;
      if (!on(x)) continue;
      let w = 1;
      while (on(x + w)) w += 1;
      dot(x, y, w);
      x += w;
    }
  }
  const eyes = [[0, 0], [n - 7, 0], [0, n - 7]].map(([x, y]) => `<rect x="${x + margin + 0.5}" y="${y + margin + 0.5}" width="6" height="6" rx="2" fill="none" stroke="#0A2F86"/><rect x="${x + margin + 2}" y="${y + margin + 2}" width="3" height="3" rx="1.1" fill="#1552BD"/>`).join('');
  const r = hole - 0.1;
  const c = size / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="800" height="800"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#0A2F86"/><stop offset="1" stop-color="#1552BD"/></linearGradient></defs><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path fill="url(#g)" d="${d}"/>${eyes}${logo ? `<image href="${logo}" x="${c - r}" y="${c - r}" width="${r * 2}" height="${r * 2}"/>` : ''}</svg>`;
}
