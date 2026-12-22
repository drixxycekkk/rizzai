// Porovnání obrazovek bez AI (lib/screen.mjs): stejný chat se pozná i přes jinou kompresi, hodiny nebo oznámení,
// jiný chat, nová zpráva nebo posun se nikdy nesmí splést se stejným.
import jpeg from 'jpeg-js';
import { fingerprint, sameScreen } from '../lib/screen.mjs';

let bad = 0;
const ok = (label, cond) => { if (!cond) bad += 1; console.log(cond ? 'ok   ' : 'CHYBA', label); };

const W = 400, H = 860;
// jednoduchý „chat“: bílé pozadí, bubliny vlevo a vpravo s řádky textu
function screen(bubbles, extra = () => {}) {
  const d = Buffer.alloc(W * H * 4, 255);
  const rect = (x0, y0, x1, y1, v) => { for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) { const i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; } };
  for (const [side, y, words] of bubbles) {
    const x0 = side === 'L' ? 20 : 400 - 20 - words * 28;
    rect(x0, y, x0 + words * 28, y + 44, side === 'L' ? 228 : 90);
    for (let k = 0; k < words; k += 1) rect(x0 + 8 + k * 28, y + 18, x0 + 8 + k * 28 + 20, y + 26, side === 'L' ? 30 : 250);
  }
  extra(rect);
  return d;
}
const enc = (d, q = 80) => jpeg.encode({ width: W, height: H, data: d }, q).data;
const fp = (d, q) => fingerprint(enc(d, q), 'image/jpeg');

const chatA = [['L', 150, 5], ['R', 220, 3], ['L', 290, 6], ['R', 360, 4], ['L', 430, 2]];
const base = fp(screen(chatA));
ok('otisk jde udělat z JPEG', base && base.grid.length > 100);
ok('PNG a jiné formáty se neporovnávají (null)', fingerprint(Buffer.from('x'), 'image/png') === null);
ok('stejný chat, jiná komprese → stejný', sameScreen(base, fp(screen(chatA), 55)));
ok('jiné hodiny ve stavové liště → stejný', sameScreen(base, fp(screen(chatA, (r) => r(10, 8, 90, 30, 0)))));
ok('oznámení přes horní lištu → stejný', sameScreen(base, fp(screen(chatA, (r) => r(8, 0, 392, 70, 80)))));
ok('dvě oznámení pod sebou, skoro pětina obrazovky (i blynkr z minulého podržení) → stejný', sameScreen(base, fp(screen(chatA, (r) => r(8, 0, 392, 160, 80)))));
ok('vložený text v poli pro psaní → stejný', sameScreen(base, fp(screen(chatA, (r) => r(30, 760, 330, 790, 20)))));
ok('jiný chat se stejným rozložením → jiný', !sameScreen(base, fp(screen([['L', 150, 3], ['R', 220, 5], ['L', 290, 4], ['R', 360, 6], ['L', 430, 2]]))));
ok('přibyla nová zpráva → jiný', !sameScreen(base, fp(screen([...chatA, ['R', 500, 3]]))));
ok('jedno slovo v bublině navíc → jiný', !sameScreen(base, fp(screen(chatA.map((b, i) => (i === 2 ? ['L', 290, 7] : b))))));
ok('chat posunutý o kus výš → jiný', !sameScreen(base, fp(screen(chatA.map(([s, y, w]) => [s, y - 30, w])))));
ok('jiná velikost obrazovky → jiný', !sameScreen(base, { ...base, w: base.w + 1 }));
ok('chybějící otisk → jiný (radši znovu přečíst)', !sameScreen(base, null) && !sameScreen(null, base));

console.log(bad ? `\n${bad} CHYB` : '\nObrazovky v pořádku');
process.exit(bad ? 1 : 0);
