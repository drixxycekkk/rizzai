// Konfety v barvách značky (chrom, led, černá). Kreslí se do canvasu přes obrazovku.
import { reduced } from '../core/dom.js';

const COLORS = ['#4FC3F7', '#BFE9FB', '#FFFFFF', '#0B0C0E', '#C7CCD3', '#1B7FA8'];

export function confetti(host, { count = 130, duration = 2600 } = {}) {
  if (!host || reduced()) return;
  const c = document.createElement('canvas');
  const w = host.offsetWidth;
  const h = host.offsetHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = w * dpr;
  c.height = h * dpr;
  c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:80';
  host.append(c);
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  const parts = Array.from({ length: count }, () => ({
    x: w / 2 + (Math.random() - 0.5) * 80,
    y: h * 0.42,
    vx: (Math.random() - 0.5) * 13,
    vy: -Math.random() * 15 - 6,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.4,
    s: 6 + Math.random() * 7,
    c: COLORS[Math.floor(Math.random() * COLORS.length)],
    round: Math.random() < 0.3,
  }));
  const t0 = performance.now();
  const tick = (now) => {
    const t = now - t0;
    ctx.clearRect(0, 0, w, h);
    parts.forEach((p) => {
      p.vy += 0.42;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - Math.max(0, t - duration * 0.6) / (duration * 0.4));
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      if (p.c === '#FFFFFF') { ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 2; }
      if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.s / 2.4, 0, Math.PI * 2); ctx.fill(); }
      else ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      ctx.restore();
    });
    if (t < duration) requestAnimationFrame(tick);
    else c.remove();
  };
  requestAnimationFrame(tick);
}
