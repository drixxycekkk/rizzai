// Nakreslená obrazovka chatu: každá zpráva má „písmo“ (svislé tahy podle svých písmen) a poslední je vždycky dole.
import jpeg from 'jpeg-js';

/** lines = zprávy odshora dolů, „>“ na začátku = uživatel (vpravo). tint = barva bublin se mění podle výšky jako na Instagramu. */
export function chatScreen(lines, { w = 400, h = 860, gap = 50, tint = 0, q = 80, name = 'marek n', sub = '', extra } = {}) {
  const d = Buffer.alloc(w * h * 4, 255);
  const put = (x, y, v) => { if (x < 0 || x >= w || y < 0 || y >= h) return; const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; };
  const write = (text, x0, y0, v) => [...text].forEach((ch, c) => {
    const code = ch.charCodeAt(0);
    for (let s = 0; s < 3; s += 1) if ((code >> s) & 1) for (let y = y0 + ((code >> 3) % 3) * 2; y < y0 + 22; y += 1) { put(x0 + c * 10 + s * 3, y, v); put(x0 + c * 10 + s * 3 + 1, y, v); }
  });
  write(name, 120, 58, 20); write(sub, 120, 90, 120); // hlavička: jméno a pod ním „aktivní…“
  lines.forEach((line, k) => {
    const mine = line.startsWith('>'); const text = line.replace('>', '');
    const y0 = Math.round(h * 0.88) - (lines.length - k) * gap;
    const x0 = mine ? w - 20 - text.length * 10 : 20;
    for (let y = y0; y < y0 + 36; y += 1) for (let x = x0 - 6; x < x0 + text.length * 10 + 6; x += 1) put(x, y, mine ? Math.round(80 + tint * (y / h) * 60) : 228);
    write(text, x0, y0 + 7, mine ? 255 : 20);
  });
  extra?.(put);
  // dvakrát větší, ať má písmo tloušťku jako na skutečném snímku (800 bodů na šířku)
  const big = Buffer.alloc(w * h * 16, 255);
  for (let y = 0; y < h * 2; y += 1) for (let x = 0; x < w * 2; x += 1) { const v = d[((y >> 1) * w + (x >> 1)) * 4]; const i = (y * w * 2 + x) * 4; big[i] = big[i + 1] = big[i + 2] = v; }
  return jpeg.encode({ width: w * 2, height: h * 2, data: big }, q).data;
}
