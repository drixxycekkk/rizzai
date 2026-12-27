// 404: potmě se otevřou oči, rozhlédnou se a pak se rozsvítí. Světlo je druhá vrstva se stejným obsahem, odkrývá ji kruh od očí nebo od prstu.
import { ziva } from './ziva.js';

const nic = document.querySelector('.nic'), tma = nic.querySelector('.vrstva'), den = tma.cloneNode(true), koren = document.documentElement;
den.classList.add('den'); den.setAttribute('aria-hidden', 'true'); den.inert = true;
nic.append(den);
const B = ziva(den.querySelector('canvas'), tma.querySelector('canvas'));

if (B) {
  const tv = B.tv, box = tma.querySelector('.nic-b'), h1 = box.querySelector('h1'), klid = () => tv.nalada('klid'), rovne = () => tv.kouka(0, 0);
  let sviti = false, sam = 0, leti = null;
  function mer() {
    const m = innerWidth <= 900, a = box.getBoundingClientRect(), o = m ? 34 : 64, roh = Math.min(m ? 76 : 176, a.height * 0.24);
    koren.style.setProperty('--o', `${o}px`); koren.style.setProperty('--r', `${roh}px`);
    B.rozmer({ sirka: box.offsetWidth, vyska: box.offsetHeight, roh, okraj: o, dpr: Math.min(devicePixelRatio || 1, 3), pod: { x: parseFloat(getComputedStyle(box).paddingLeft), y: h1.getBoundingClientRect().top - a.top }, hned: true });
  }
  /** Rozhlédne se, jestli tu fakt nic není. */
  function rozhled(od = 0) {
    B.potom(od, () => tv.kouka(-1, -0.1)); B.potom(od + 620, () => tv.kouka(1, 0.1)); B.potom(od + 1240, rovne);
  }
  /** Světlo se rozlije z místa x, y, nebo se do něj stáhne. */
  function svetlo(x, y) {
    if (leti) return;
    clearTimeout(sam); sviti = !sviti; B.ukaz(true, true); B.zapomen(); B.vzbud(true); B.zapomen();
    const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y + scrollY, nic.offsetHeight - y - scrollY)) + 6, kruh = (k) => `circle(${k}px at ${x}px ${y + scrollY}px)`;
    leti = den.animate({ clipPath: sviti ? [kruh(0), kruh(r)] : [kruh(r), kruh(0)] }, { duration: sviti ? 950 : 620, easing: sviti ? 'cubic-bezier(0.45, 0, 0.25, 1)' : 'cubic-bezier(0.5, 0, 0.3, 1)', fill: 'forwards' });
    leti.onfinish = () => { den.style.clipPath = sviti ? 'none' : kruh(0); leti.cancel(); leti = null; B.ukaz(sviti, !sviti); koren.classList.toggle('sviti', sviti); document.querySelector('meta[name=theme-color]').content = sviti ? '#ffffff' : '#000000'; };
    if (sviti) { // oslní ho to, pak se rozhlédne a je mu to líto
      tv.nalada('tlak'); rovne(); B.zmackni(0.5);
      B.potom(620, () => { klid(); B.poskoc(0.5); }); rozhled(820);
      B.potom(2300, () => tv.nalada('litost')); B.potom(3900, klid);
    } else { tv.nalada('sok'); B.potom(420, klid); rozhled(900); }
  }
  mer(); document.fonts?.ready.then(mer); addEventListener('resize', mer);
  B.ukaz(false, true); B.bez(true);
  setTimeout(() => { B.vzbud(); rozhled(560); }, 450);
  sam = setTimeout(() => { const r = den.querySelector('canvas').getBoundingClientRect(); svetlo(r.left + r.width / 2, r.top + r.height * 0.36); }, 2750);
  nic.addEventListener('click', (e) => { if (!e.target.closest('a')) svetlo(e.clientX, e.clientY); });
  nic.addEventListener('pointerdown', (e) => { const r = box.getBoundingClientRect(); if (sviti && !leti) B.uder(e.clientX - r.left, e.clientY - r.top, 700, Math.min(r.width, 900) * 0.26); }, { passive: true });
  nic.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') B.kurzor(e.clientX, e.clientY); }, { passive: true });
  nic.addEventListener('touchmove', (e) => B.kurzor(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
}
