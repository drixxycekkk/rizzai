// Maskot na podstránkách: stojí na zemi a na to, co se děje, reaguje pohybem. Obrázek je pořád stejný (img/logo.webp).
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (n) => Math.max(-1, Math.min(1, n));
const MOVES = {
  // čeká na odpověď: kolébá se jako míč, než se něco stane
  premysli: [[{ transform: 'rotate(-5deg)' }, { transform: 'rotate(5deg)' }], { duration: 850, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' }],
  // povedlo se: poskočí a dosedne
  smich: [[
    { transform: 'none', easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' },
    { transform: 'translateY(-15%) rotate(-5deg)', offset: 0.36, easing: 'cubic-bezier(0.6, 0, 0.8, 0.4)' },
    { transform: 'none', offset: 0.68, easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' },
    { transform: 'translateY(-4%) rotate(2deg)', offset: 0.82, easing: 'cubic-bezier(0.6, 0, 0.8, 0.4)' },
    { transform: 'none' },
  ], { duration: 780 }],
  // nepovedlo se: zavrtí hlavou jako heslo na iPhonu
  sok: [[0, -7, 6, -4, 2, 0].map((x) => ({ transform: `translateX(${x}%)` })), { duration: 440, easing: 'ease-in-out' }],
};

export function maskot(box, { start = 'klid' } = {}) {
  const img = box.querySelector('img');
  let now = ''; let run = null; let back = 0;
  const mood = (name) => {
    if (name === now) return;
    now = name;
    run?.cancel();
    run = MOVES[name] && !calm.matches && img.animate ? img.animate(...MOVES[name]) : null;
    // stín při poskočení zeslábne, jako když se míč zvedne ze země
    if (run && name === 'smich') box.animate([{ opacity: 1 }, { opacity: 0.35, transform: 'scale(0.8)', offset: 0.36 }, { opacity: 1, transform: 'none', offset: 0.68 }, { opacity: 1 }], { duration: 780, pseudoElement: '::before' });
  };
  // nakloní se za prstem nebo k tomu, co zrovna čte
  const look = (x, y, ms = 1200) => {
    if (calm.matches) return;
    box.style.transform = `translate(${clamp(x) * 5}px, ${clamp(y) * 4}px) rotate(${clamp(x) * 6}deg)`;
    clearTimeout(back);
    back = setTimeout(() => { box.style.transform = ''; }, ms);
  };
  const lookAt = (px, py, ms) => {
    const r = box.getBoundingClientRect();
    look((px - r.left - r.width / 2) / (innerWidth / 2), (py - r.top - r.height / 2) / (innerHeight / 2), ms);
  };
  mood(start);
  return { mood, look, lookAt };
}
