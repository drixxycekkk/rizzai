// blynkr, úvodní stránka – obraz displeje pro 3D studio.
// Zblízka by HTML pod plátnem nestačilo: neumí hloubku ostrosti ani odraz ve skle. Chat se proto jednou namaluje do obrázku.
// Kde co leží, se změří na skutečném HTML, takže když kamera odjede a displej zase převezme stránka, nic necukne.

export const SIZE = { w: 402, h: 874 };
const TAIL = 'M24.6 0C24.8 8.6 27.4 16 33.4 19C34 19.4 33.8 19.97 33.1 19.98C28.6 20.2 24.4 19.4 21.2 17.2C18 19.3 13 20 6 20H0V0Z'; // stejný ocásek jako ve stylech
const cut = (text) => (Intl.Segmenter ? [...new Intl.Segmenter('cs', { granularity: 'grapheme' }).segment(text)].map((s) => s.segment) : [...text]);
const picture = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const vector = (svg) => { const c = svg.cloneNode(true); c.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); return picture(`data:image/svg+xml,${encodeURIComponent(c.outerHTML)}`); };
const round = (g, x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, Math.min(r, h / 2, w / 2)); else g.rect(x, y, w, h); };

/** Změří displej a vrátí funkci, která kteroukoliv jeho část namaluje v jakékoliv velikosti. Na fotku se dlouho nečeká, `late` se zavolá, když dorazí později. */
export async function measure(screen, late) {
  const c = screen.cloneNode(true);
  c.querySelectorAll('.shot, .flash, .paste, .squish, .island').forEach((n) => n.remove());
  [c, ...c.querySelectorAll('[id]')].forEach((n) => n.removeAttribute('id'));
  c.querySelector('.thr').className = 'thr'; c.querySelector('.app').className = 'app'; c.querySelector('.app').removeAttribute('style');
  c.style.cssText = 'transform:none;visibility:hidden;position:absolute;left:0;top:0'; c.setAttribute('aria-hidden', 'true');
  screen.after(c);
  const o = c.getBoundingClientRect(), box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }; };
  const words = (el) => { // každý znak přesně tam, kde ho má stránka (i s proklady, které plátno v Safari neumí)
    const out = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), r = document.createRange();
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const st = getComputedStyle(n.parentElement), font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`; let at = 0;
      for (const ch of cut(n.nodeValue)) {
        r.setStart(n, at); r.setEnd(n, at += ch.length);
        const b = r.getBoundingClientRect();
        if (ch.trim() && b.width) out.push({ ch, x: b.left - o.left, y: b.top - o.top, font, ink: st.color });
      }
    }
    return out;
  };
  const $ = (q) => c.querySelector(q), list = [...c.querySelectorAll('.m')].map((el) => {
    const me = el.classList.contains('me'), pic = el.querySelector('img');
    return { ...box(el), me, tail: el.classList.contains('last'), fill: getComputedStyle(el).backgroundColor, text: words(el), src: pic && (pic.currentSrc || pic.src) };
  });
  const got = {
    day: [...c.querySelectorAll('.day')].flatMap(words), who: words($('.who-n')), whoI: words($('.wa')), st: words($('.st')), field: words($('.field')),
    wa: box($('.wa')), name: box($('.who-n')), back: box($('.back')), vid: box($('.vid')), plus: box($('.plus')), fieldB: box($('.field')), bar: box($('.bar')), home: box($('.homebar')),
    svg: [...c.querySelectorAll('svg')].map((el) => [el, box(el)]),
  };
  const photos = [], soon = list.map(async (m, k) => { if (m.src) photos[k] = await picture(m.src); }), every = Promise.all(soon);
  let waited = false;
  const [icons] = await Promise.all([Promise.all(got.svg.map(async ([el, b]) => [await vector(el), b])), Promise.race([every, new Promise((ok) => setTimeout(() => { waited = true; ok(); }, 400))])]);
  if (waited && late) every.then(late);
  c.remove();

  const glass = (g, b, r, fill) => { // tmavé sklo ovládacích prvků s tenkou světlou hranou
    round(g, b.x, b.y, b.w, b.h, r); g.fillStyle = fill; g.fill();
    g.save(); g.clip(); g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,0.12)'; g.stroke();
    for (const [dx, dy, a] of [[0.9, 1.1, 0.42], [-0.9, -1.1, 0.2]]) { g.beginPath(); g.rect(b.x - 4, b.y - 4, b.w + 8, b.h + 8); if (g.roundRect) g.roundRect(b.x + dx, b.y + dy, b.w, b.h, Math.min(r, b.h / 2)); g.fillStyle = `rgba(255,255,255,${a})`; g.fill('evenodd'); }
    g.restore();
  };
  const up = new Map(), letters = (g, l) => { // účaří podle písma
    for (const t of l) {
      g.font = t.font; g.fillStyle = t.ink;
      if (!up.has(t.font)) up.set(t.font, g.measureText('M').fontBoundingBoxAscent);
      g.fillText(t.ch, t.x, t.y + up.get(t.font));
    }
  };
  function bubble(g, m, k) {
    g.fillStyle = m.fill; round(g, m.x, m.y, m.w, m.h, 19); g.fill();
    if (m.tail) { g.save(); g.translate(m.me ? m.x + m.w + 7 - 26.4 : m.x - 7 + 26.4, m.y + m.h - 15.5); g.scale((m.me ? 1 : -1) * 26.4 / 34, 15.5 / 20); g.fill(new Path2D(TAIL)); g.restore(); }
    const p = photos[k];
    if (p) { g.save(); round(g, m.x, m.y, m.w, m.h, 19); g.clip(); const z = Math.max(m.w / p.width, m.h / p.height); g.drawImage(p, m.x + (m.w - p.width * z) / 2, m.y + (m.h - p.height * z) / 2, p.width * z, p.height * z); g.restore(); }
    letters(g, m.text);
  }
  /** Namaluje výřez displeje (v bodech iOS) v měřítku `k`; bez `only` všechno kromě zpráv v `skip`, s `only` jen jednu zprávu na průhledno. */
  function paint(area, k, { skip = -1, only = -1 } = {}) {
    const cv = document.createElement('canvas'), g = cv.getContext('2d');
    cv.width = Math.round(area.w * k); cv.height = Math.round(area.h * k);
    g.scale(k, k); g.translate(-area.x, -area.y); g.textBaseline = 'alphabetic';
    if (only >= 0) { bubble(g, list[only], only); return cv; }
    g.fillStyle = '#000'; g.fillRect(area.x, area.y, area.w, area.h);
    letters(g, got.day); list.forEach((m, n) => { if (n !== skip) bubble(g, m, n); });
    let f = g.createLinearGradient(0, 0, 0, 168); [[0, 1], [0.38, 1], [0.62, 0.8], [0.82, 0.36], [1, 0]].forEach(([t, a]) => f.addColorStop(t, `rgba(0,0,0,${a})`)); g.fillStyle = f; g.fillRect(0, 0, SIZE.w, 168);
    f = g.createLinearGradient(0, got.wa.y, 0, got.wa.y + got.wa.h); f.addColorStop(0, '#A2A8B4'); f.addColorStop(1, '#6D7380'); round(g, got.wa.x, got.wa.y, got.wa.w, got.wa.h, 27); g.fillStyle = f; g.fill(); letters(g, got.whoI);
    glass(g, got.name, 13, '#35363C'); letters(g, got.who);
    g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1.6; g.beginPath(); { const x = got.name.x + got.name.w - 11.6, y = got.name.y + 13; g.moveTo(x - 2.4, y - 3.6); g.lineTo(x + 1.2, y); g.lineTo(x - 2.4, y + 3.6); } g.stroke();
    glass(g, got.back, 22, '#26272C'); glass(g, got.vid, 22, '#26272C');
    g.strokeStyle = '#fff'; g.lineWidth = 2.6; g.lineJoin = 'round'; g.beginPath(); { const x = got.back.x + 17, y = got.back.y + 22; g.moveTo(x + 7.6, y - 8.4); g.lineTo(x - 0.8, y); g.lineTo(x + 7.6, y + 8.4); } g.stroke();
    const t0 = got.bar.y - 26, t1 = got.bar.y + got.bar.h; f = g.createLinearGradient(0, t0, 0, t1); [[0, 0], [0.34, 0.72], [0.66, 1], [1, 1]].forEach(([t, a]) => f.addColorStop(t, `rgba(0,0,0,${a})`)); g.fillStyle = f; g.fillRect(0, t0, SIZE.w, t1 - t0);
    glass(g, got.plus, 21, '#26272C'); g.fillStyle = '#fff'; g.fillRect(got.plus.x + 12.5, got.plus.y + 20, 17, 2.2); g.fillRect(got.plus.x + 19.9, got.plus.y + 12.6, 2.2, 17);
    glass(g, got.fieldB, 21, '#26272C'); letters(g, got.field);
    icons.forEach(([i, b]) => { if (i) g.drawImage(i, b.x, b.y, b.w, b.h); });
    g.fillStyle = '#000'; round(g, 139, 13, 124, 36, 18); g.fill();
    letters(g, got.st); g.fillStyle = '#fff'; round(g, got.home.x, got.home.y, got.home.w, got.home.h, 2.5); g.fill();
    return cv;
  }
  return { list, paint };
}
