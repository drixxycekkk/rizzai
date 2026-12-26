// Zvuky tlačítek a kláves, kreslí je prohlížeč sám. Předem jsou vypnuté; kdo je chce, zapne je v patičce úvodní stránky.

let ctx = null;
let noiseBuf = null;
let mutedState = true;
try { mutedState = localStorage.getItem('blynkr_snd') !== '1'; } catch { /* soukromé okno */ }

function ensure() {
  if (mutedState || navigator.userActivation?.hasBeenActive === false) return null; // před prvním kliknutím prohlížeč zvuk stejně nepustí
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch { return null; }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  if (ctx && !noiseBuf) {
    const len = Math.max(1, Math.floor(ctx.sampleRate * 0.05));
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }
  return ctx;
}

function burst(c, freq, q, dur, peak, when = c.currentTime) {
  if (!noiseBuf) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(freq, when);
  bp.Q.setValueAtTime(q, when);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.linearRampToValueAtTime(peak, when + 0.0012);
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  src.connect(bp); bp.connect(g); g.connect(c.destination);
  src.start(when); src.stop(when + dur + 0.01);
}

function ping(c, freq, endFreq, dur, peak, when = c.currentTime, type = 'sine') {
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, when);
  if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(endFreq, when + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.linearRampToValueAtTime(peak, when + 0.0015);
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  osc.connect(g); g.connect(c.destination);
  osc.start(when); osc.stop(when + dur + 0.015);
}

export const sfx = {
  muted: () => mutedState,
  toggle() {
    mutedState = !mutedState;
    try { localStorage.setItem('blynkr_snd', mutedState ? '0' : '1'); } catch { /* soukromé okno */ }
    if (!mutedState) { const c = ensure(); if (c) burst(c, 2600, 3.2, 0.006, 0.055); }
    return mutedState;
  },
  // Akční tlačítko: pevný titanový klik (dolů hlubší, nahoru lehce vyšší)
  click(down = true) {
    const c = ensure(); if (!c) return;
    const t = c.currentTime;
    burst(c, down ? 2200 : 3000, 2.4, 0.009, down ? 0.08 : 0.05, t);
    ping(c, down ? 185 : 240, down ? 72 : 110, 0.032, down ? 0.09 : 0.05, t);
  },
  // Digital Crown / Picker Wheel tick
  tick() {
    const c = ensure(); if (!c) return;
    burst(c, 2400, 4.5, 0.0045, 0.042);
  },
  // Měkké ťuknutí klávesnice iOS
  key() {
    const c = ensure(); if (!c) return;
    burst(c, 1800, 2.8, 0.0038, 0.038);
  },
  // Tichý zvuk závěrky při snímku chatu
  shutter() {
    const c = ensure(); if (!c) return;
    const t = c.currentTime;
    burst(c, 4200, 1.4, 0.014, 0.055, t);
    burst(c, 1300, 2.2, 0.012, 0.04, t + 0.022);
  },
  // Jemný dvoutónový skleněný chime po vygenerování odpovědi (C6 → G6)
  chime() {
    const c = ensure(); if (!c) return;
    const t = c.currentTime;
    ping(c, 1046.5, 1046.5, 0.16, 0.055, t);
    ping(c, 1568, 1568, 0.22, 0.045, t + 0.068);
  },
  // Zpráva dopadla na hromadu: měkké plastové ťuknutí
  thud(strength = 1) {
    const c = ensure(); if (!c) return;
    const s = Math.max(0.1, Math.min(1, strength)), f = 170 + Math.random() * 90;
    ping(c, f * 1.5, f, 0.045, 0.05 * s); burst(c, 900 + Math.random() * 500, 1.6, 0.012, 0.03 * s);
  },
  // Zpráva odešla: krátké bublinkové „blop“, u celé hromady jich za sebou vyběhne pár
  sent(n = 1) {
    const c = ensure(); if (!c) return;
    for (let i = 0; i < Math.min(5, n); i++) { const f = 420 + Math.random() * 260; ping(c, f, f * 1.9, 0.07, 0.035, c.currentTime + i * 0.016 + Math.random() * 0.01); }
  },
  // Cinknutí 3D háčku o podlahu
  clink(strength = 1) {
    const c = ensure(); if (!c) return;
    const s = Math.max(0.35, Math.min(1.2, strength));
    const f = 3100 + Math.random() * 700;
    ping(c, f, f * 0.92, 0.055, 0.045 * s);
  },
};
