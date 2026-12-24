// Porovnání obrazovek bez AI (lib/screen.mjs): stejný chat se pozná i přes jinou kompresi, hodiny nebo oznámení,
// jiný chat, nová zpráva nebo posun se nikdy nesmí splést se stejným.
import jpeg from 'jpeg-js';
import { fingerprint, sameScreen, sameChat, screenOf, continues } from '../lib/screen.mjs';
import { chatScreen } from './obrazovka.mjs';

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

// screenshot chatu se pro odpověď zmenší, fotka displeje jiného telefonu ne (flat)
{
  const many = Array.from({ length: 11 }, (_, k) => [k % 2 ? 'R' : 'L', 60 + k * 66, 3 + (k * 5) % 7]);
  // změní každý bod podle místa a stejných „náhodných“ čísel
  const paint = (d, f) => { let r = 7; const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647 - 0.5; }; for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) { const i = (y * W + x) * 4; const v = f(d[i], x, y, rnd); d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, v)); } return d; };
  const dark = (v) => (v === 255 ? 0 : v === 228 ? 38 : v);
  ok('světlý i tmavý chat je screenshot', fp(screen(many)).flat && fp(paint(screen(many), dark)).flat);
  ok('…i s barevným přechodem v pozadí', fp(paint(screen(many), (v, x, y) => (v === 255 ? 120 + y / 20 : v))).flat);
  ok('fotka displeje (nerovné světlo a šum) screenshot není', !fp(paint(screen(many), (v, x, y, rnd) => v * (0.92 - 0.25 * ((x - 180) / W) ** 2 - 0.2 * ((y - 400) / H) ** 2) + rnd() * 14)).flat);
  ok('…ani přepálená fotka tmavého displeje', !fp(paint(screen(many), (v, x, y, rnd) => (dark(v) - 6) * (1.1 - 0.3 * ((x - 180) / W) ** 2) + rnd() * 14)).flat);
}
{
  const shot = enc(screen(chatA)); const fast = await screenOf(shot, 'image/jpeg');
  const off = Math.max(...fast.grid.map((v, i) => Math.abs(v - base.grid[i])));
  ok(`rychlé rozbalení mimo hlavní vlákno dá stejný otisk (největší rozdíl ${off.toFixed(2)})`, off < 1 && fast.flat === base.flat && sameScreen(base, fast) && sameScreen(fast, base));
  ok('…a poškozený obrázek server neshodí', await screenOf(Buffer.from('nic'), 'image/jpeg') === null && await screenOf(shot, 'image/png') === null);
}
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

// pokračování stejného chatu: starší bubliny odjely nahoru, dole přibyly nové
{
  const first = ['cau co vecer delas', '>asi nic moc zatim', 'my jedem na chatu', '>jo a kdo vsechno', 'marek petr a ja', '>to zni dobre', 'jedem v patek odpo', '>prijedu az v sobotu'];
  const later = [...first.slice(1), 'dobre tak v sobotu', '>vezmu neco k jidlu', 'jj super'];
  const other = ['mas ten klic od sklepa', '>nemam dala jsem ho tobe', 'aha tak hledam', '>zkus bundu', 'tam neni', '>a kuchyn', 'ted koukam', '>ozvi se az ho najdes'];
  const shot = (l, o) => screenOf(chatScreen(l, o), 'image/jpeg');
  const a = await shot(first);
  ok('pokračování chatu se pozná, i když se posunul a přibyly zprávy', continues(a, await shot(later)));
  ok('…i když se barva bublin mění podle výšky', continues(await shot(first, { tint: 1 }), await shot(later, { tint: 1 })));
  ok('…jiný chat ne', !continues(a, await shot(other)) && !continues(a, await shot([...other, 'jj super'])));
  ok('…ani jiný chat se stejně dlouhými zprávami na stejných místech', !continues(a, await shot(first.map((t) => (t[0] === '>' ? '>' : '') + [...t.replace('>', '')].reverse().join('')))));
  const photo = (top) => (put) => { let r = 7; for (let y = 0; y < 190; y += 1) for (let x = 20; x < 220; x += 1) { r = (r * 16807) % 2147483647; put(x, top + y, r % 256); } };
  ok('…ani stejná fotka poslaná dvěma lidem', !continues(await shot(first.slice(0, 2), { extra: photo(420) }), await shot(other.slice(0, 2), { extra: photo(180) })));
  const keys = (put) => { for (let row = 0; row < 5; row += 1) for (let k = 0; k < 10; k += 1) for (let y = 0; y < 34; y += 1) { put(12 + k * 38 + row * 5, 540 + row * 46 + y, 40); put(13 + k * 38 + row * 5, 540 + row * 46 + y, 40); } };
  ok('…ani stejná klávesnice pod dvěma chaty', !continues(await shot(first.slice(0, 3), { extra: keys }), await shot(other.slice(0, 3), { extra: keys })));
  ok('…ani stejné zkopírované zprávy poslané někomu jinému (jiné jméno v hlavičce)', !continues(a, await shot(later, { name: 'petra z' })) && !continues(a, await shot(first, { name: 'petra z' })));
  ok('…ani když mají pod jménem oba stejný řádek', !continues(await shot(first, { sub: 'dnes vecer' }), await shot(later, { name: 'petra z', sub: 'dnes vecer' })));
  ok('…když se pod jménem změní jen „aktivní“, je to pořád stejný chat', continues(await shot(first, { sub: 'aktivni pred hodinou' }), await shot(later, { sub: 'prave pise' })));
  ok('…a bez otisku se nic nespojí', !continues(null, a) && !continues(a, null));
}

// Krátký chat má prostředek obrazovky prázdný. Kdo to je a co je nového, se pozná jen nahoře a dole, a splést si dva lidi by
// znamenalo poslat jednomu odpověď pro druhého.
{
  const shot = (l, o) => screenOf(chatScreen(l, o), 'image/jpeg');
  const hi = ['ahoj jak se mas'];
  const one = await shot(hi);
  ok('krátký chat: stejný i s jinou kompresí → stejný', sameScreen(one, await shot(hi, { q: 60 })) && sameScreen(await shot([]), await shot([], { q: 60 })));
  ok('…totéž od někoho jiného → jiný', !sameScreen(one, await shot(hi, { name: 'petra z' })));
  ok('…i když se jména liší jediným písmenem', !sameScreen(await shot(hi, { name: 'marek m' }), await shot(hi, { name: 'marek n' })) && !sameScreen(await shot(hi, { name: 'jana' }), await shot(hi, { name: 'hana' })));
  ok('…jiná zpráva od stejného člověka → jiný', !sameScreen(one, await shot(['ahoj co delas dnes'])));
  ok('…dva prázdné chaty s jinými lidmi → jiné', !sameScreen(await shot([]), await shot([], { name: 'petra z' })));
  const bubble = (from, dark = 228) => (put) => { for (let y = from; y < from + 30; y += 1) for (let x = 20; x < 90; x += 1) put(x, y, y > from + 10 && y < from + 20 && x % 8 < 4 && x > 28 && x < 82 ? 20 : dark); };
  const both = (...f) => (put) => f.forEach((g) => g(put));
  const talk = both(bubble(260), bubble(330), bubble(400));
  const quiet = await shot([], { extra: talk });
  ok('nová krátká zpráva těsně nad polem pro psaní → jiný', !sameScreen(quiet, await shot([], { extra: both(talk, bubble(700)) })) && !sameScreen(quiet, await shot([], { extra: both(talk, bubble(722)) })));
  ok('nová zpráva hned pod jménem (chat, který začíná nahoře) → jiný', !sameScreen(await shot([]), await shot([], { extra: bubble(120) })) && !sameScreen(await shot([], { extra: bubble(110) }), await shot([], { extra: both(bubble(110), bubble(150)) })));
  // oznámení blynkru z minulého podržení překryje jméno
  const banner = (put) => { for (let y = 40; y < 118; y += 1) for (let x = 8; x < 392; x += 1) put(x, y, 70); };
  const long = ['hele mam dotaz', '>povidej', 'pujcis mi stan', '>jasne v garazi je', 'cau co vecer delas', '>asi nic moc zatim', 'my jedem na chatu', '>jo a kdo vsechno', 'marek petr a ja', '>to zni dobre', 'jedem v patek odpo', '>prijedu az v sobotu'];
  ok('oznámení přes jméno, pod ním rozepsaný chat → stejný', sameScreen(await shot(long), await shot(long, { extra: banner })));
  ok('…s jinou poslední zprávou → jiný', !sameScreen(await shot(long), await shot([...long.slice(0, -1), '>prijedu uz v patek'], { extra: banner })));
  ok('…s jinou zprávou uprostřed → jiný', !sameScreen(await shot(long), await shot(long.map((t, i) => (i === 5 ? '>asi nic moc vecer' : t)), { extra: banner })));
  ok('…jiné jméno v hlavičce bez oznámení → jiný', !sameScreen(await shot(long), await shot(long, { name: 'petra z' })) && !sameScreen(await shot(long, { name: 'marek novak z prace' }), await shot(long, { name: 'petra kralova ze skoly' })));
  ok('…oznámení přes jméno, ale pod ním nová zpráva nahoře → jiný', !sameScreen(await shot(long), await shot(long, { extra: both(banner, bubble(150)) })));
  ok('oznámení přes jméno v krátkém chatu → radši znovu přečíst', !sameScreen(one, await shot(hi, { extra: banner })));
  // sameChat: hlavička rozhoduje, jestli se smí porovnávat zprávy proti minulému podržení
  ok('sameChat: stejné jméno i při změně stavu pod ním nebo oznámení přes hlavičku → stejný chat', sameChat(one, await shot(hi, { sub: 'aktivni pred 5 min' })) && sameChat(one, await shot(hi, { extra: banner })));
  ok('sameChat: jiné jméno v hlavičce → jiný chat', !sameChat(one, await shot(hi, { name: 'petra z' })) && !sameChat(one, null) && !sameChat(one, { ...one, w: one.w + 1 }));
}

console.log(bad ? `\n${bad} CHYB` : '\nObrazovky v pořádku');
process.exit(bad ? 1 : 0);
