// Velké oči na obyčejném plátně. Stejné tváře jako v rozbor-oci.js, ale zblízka: víčka mají oblé rohy a tvary do sebe přecházejí, nepřeskakují.
import { NALADY } from './rozbor-oci.js';

NALADY.uprimne = [0, 0, 0, 0, 0, 0, 1.26, 1.1]; // nic neskrývá

const mez = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const E = [], F = [], G = [];

/** g je v bodech, x, y = střed tváře, hh = půlka výšky oka. barva může být i přechod se středem v oku. */
export function velkeOci(g, tv, x, y, hh, barva, vzdy = false) {
  tv.oci(x, y, hh, E, F, G, 0, vzdy);
  g.fillStyle = barva; g.strokeStyle = barva; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const o of [0, 4]) {
    const cx = E[o], cy = E[o + 1], w = E[o + 2], h = E[o + 3], top = F[o], sklon = F[o + 1], low = F[o + 2], a = G[o], tl = G[o + 1], s = o ? 1 : -1, za = Math.abs(a);
    g.save(); g.translate(cx, cy); g.beginPath();
    if (za > 0.5) { // oblouk: ze zploštělé čárky se prohne
      const k = 0.16 + 0.84 * mez(za * 2 - 1), z = Math.sign(a), od = z > 0 ? 1.12 : 0.12;
      g.lineWidth = w * 0.72; g.ellipse(0, z * h * 0.42 * k, h * 0.8, h * 0.8 * k, 0, Math.PI * od, Math.PI * (od + 0.76)); g.stroke();
    } else if (tl > 0.5) { // „> <“
      const k = 0.2 + 0.8 * mez(tl * 2 - 1);
      g.lineWidth = w * 0.7; g.moveTo(s * h * 0.36, -h * 0.5 * k); g.lineTo(-s * h * 0.36, 0); g.lineTo(s * h * 0.36, h * 0.5 * k); g.stroke();
    } else { // pilulka oříznutá víčky, zmenšená o oblý roh a zase obtažená
      const v = h * (1 - 1.36 * Math.max(za, tl)), r = Math.min(w, v) * 0.34, a1 = w - r, b1 = v - r, q = Math.max(0, b1 - a1), n = 13;
      const shora = (i) => (top + Math.abs(sklon) < 0.012 ? -1e4 : v * (2 * top - 1) + r - s * sklon * i), zdola = (i) => (low < 0.012 ? 1e4 : v * (1 - 2 * low) - r + low * v * 0.3 * (i * i) / (a1 * a1 + 0.01) - low * v * 0.15);
      for (let i = 0; i <= 2 * n + 1; i += 1) {
        const dole = i > n, t = ((dole ? i - n - 1 : i) / n) * Math.PI, u = dole ? Math.cos(t) : -Math.cos(t), px = u * a1, py = (dole ? 1 : -1) * (q + Math.sin(t) * Math.min(a1, b1)), h0 = shora(px), h1 = Math.max(h0, zdola(px));
        g.lineTo(px, mez(py, h0, h1));
      }
      g.closePath(); g.lineWidth = r * 2; g.fill(); g.stroke();
    }
    g.restore();
  }
}
