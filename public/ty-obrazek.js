// Obrázek do storky ke hře „Ty, nebo blynkr?“: jedna ze zpráv a obě odpovědi pod ní. Kreslí ho telefon sám na plátno 1080 × 1920.
// Nahoře a dole je volno: tam má Instagram svoje věci a dole se lepí nálepka s odkazem.
const W = 402, H = 714.67, Q = 1080 / W;
const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const cisty = (t) => String(t).replace(/[&<>"']/g, (z) => `&#${z.codePointAt(0)};`);

// Široké písmo Safari na plátno neumí, do obrázku SVG ano. Měří se proto na stránce (třída metr v ty.css) a kreslí se přes SVG.
let metr = null;
function sirka(t, px) {
  if (!metr) { metr = document.createElement('span'); metr.className = 'metr'; metr.setAttribute('aria-hidden', 'true'); document.body.append(metr); }
  metr.style.fontSize = `${px}px`; metr.textContent = t; return metr.getBoundingClientRect().width;
}
async function siroke(g, texty) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 ${W} ${H}"><g font-family="${cisty(FONT)}" font-weight="800" font-stretch="expanded">${texty.map((t) => `<text x="${t.x}" y="${t.y.toFixed(2)}" font-size="${t.px}" letter-spacing="${(-0.04 * t.px).toFixed(2)}" fill="${t.barva}" style="font-stretch:125%">${cisty(t.t)}</text>`).join('')}</g></svg>`;
  const im = new Image(); im.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; await im.decode();
  g.drawImage(im, 0, 0, W, H);
}
const radky = (text, max, mer) => { const out = ['']; for (const w of String(text).split(' ')) { const t = out.at(-1) ? `${out.at(-1)} ${w}` : w; if (mer(t) <= max) out[out.length - 1] = t; else out.push(w); } return out; };

/** z = zpráva { kdo, cas, text }, dve = obě odpovědi v pořadí, jak je uvidí kamarádi. */
export async function storka({ jmeno, z, dve, logo }) {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
  const g = c.getContext('2d'); g.scale(Q, Q); g.fillStyle = '#00C2F5'; g.fillRect(0, 0, W, H);
  const pismo = (vaha, px, prostrk = -0.022) => { g.font = `${vaha} ${px}px ${FONT}`; if ('letterSpacing' in g) g.letterSpacing = `${(px * prostrk).toFixed(2)}px`; };
  const bublina = (x, y, w, h, r, barva, stin) => { g.save(); g.shadowColor = stin; g.shadowBlur = 44 * Q; g.shadowOffsetY = 20 * Q; g.fillStyle = barva; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); g.restore(); };
  /** Text co největší, aby se vešel do šířky i výšky. */
  const vejdi = (t, w, h, nej, vaha = 700) => { let px = nej + 1; let r; do { px -= 1; pismo(vaha, px); r = radky(t, w, (x) => g.measureText(x).width); } while (px > 14 && (r.length * px * 1.12 > h || r.some((x) => g.measureText(x).width > w)));
    const mer = (x) => g.measureText(x).width; let m = w; while (m > 80 && radky(t, m - 6, mer).length === r.length) m -= 6; // řádky zhruba stejně dlouhé, ať na konci nezůstane jedno slovo
    return { px, r: radky(t, m, mer) }; };

  const velke = [];
  let px = 47; let nadpis;
  do { px -= 1; nadpis = [`${jmeno},`, 'nebo blynkr?']; } while (px > 24 && nadpis.some((t) => sirka(t, px) > W - 44));
  nadpis.forEach((t, i) => velke.push({ t, px, x: 22, y: 112 + px * 0.78 + i * px * 0.98, barva: '#000' }));
  let y = 112 + px * 1.98 + 20;

  const q = vejdi(z.text, W - 116, 72, 27); const qw = Math.max(120, ...q.r.map((t) => g.measureText(t).width)); const qh = 44 + q.r.length * q.px * 1.12 + 12;
  bublina(18, y, qw + 46, qh, [30, 30, 30, 10], '#fff', 'rgba(0,58,84,0.34)');
  g.fillStyle = '#55606A'; pismo(400, 14, -0.01); g.fillText(`${z.kdo}, ${z.cas}`, 41, y + 29);
  g.fillStyle = '#000'; pismo(700, q.px); q.r.forEach((t, i) => g.fillText(t, 41, y + 42 + q.px * 0.86 + i * q.px * 1.12));
  y += qh + 12;

  const dole = 584, h = (dole - y - 9) / 2;
  dve.forEach((t, i) => {
    const top = y + i * (h + 9); bublina(18, top, W - 36, h, [38, 38, 12, 38], '#000', 'rgba(0,45,66,0.42)');
    g.fillStyle = '#00C2F5'; pismo(700, 19); g.fillText(i ? 'B' : 'A', 42, top + 33);
    const a = vejdi(t, W - 92, h - 62, 38); g.fillStyle = '#fff'; pismo(700, a.px); a.r.forEach((r, k) => g.fillText(r, 42, top + h - 22 - (a.r.length - 1 - k) * a.px * 1.12));
  });
  g.fillStyle = '#000'; pismo(600, 19, -0.02); g.fillText('Kdo z nich je člověk?', 22, dole + 34);
  if (logo) g.drawImage(logo, W - 118, dole + 12, 31, 31);
  pismo(700, 18, -0.03); g.fillText('blynkr', W - 81, dole + 34);
  await siroke(g, velke);
  const blob = await new Promise((ok, no) => { c.toBlob((x) => (x ? ok(x) : no(new Error('obrázek'))), 'image/jpeg', 0.93); });
  return new File([blob], 'blynkr-kdo-je-clovek.jpg', { type: 'image/jpeg' });
}
