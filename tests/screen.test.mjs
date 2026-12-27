// Porovnání obrazovek bez AI (lib/screen.mjs): stejný chat se pozná i přes jinou kompresi, hodiny nebo oznámení,
// jiný chat, nová zpráva nebo posun se nikdy nesmí splést se stejným.
import jpeg from 'jpeg-js';
import sharp from 'sharp';
import { fingerprint, sameScreen, sameChat, screenOf, continues, typedOwn } from '../lib/screen.mjs';
import { jpegHeader, prepare, shrink, smaller } from '../lib/image.mjs';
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
  // text v poli pro psaní, když je klávesnice schovaná: náš vložený návrh = chce jiný, vlastní slovo („7“) = chce říct tohle
  const field = (letters, v = 20) => (put) => { for (let n = 0; n < letters; n += 1) for (let y = 790; y < 804; y += 1) for (let x = 0; x < 6; x += 1) put(40 + n * 8 + x, y, v); };
  const OURS = ['jeste nevim, v kolik jdete?']; // 23 písmen bez mezer
  const typed = await shot(hi, { extra: field(1) });
  ok('jedno číslo napsané do pole: obrazovka je stejná, ale je v ní vlastní text', sameScreen(one, typed) && typedOwn(one, typed, OURS));
  ok('…i delší vlastní text', typedOwn(one, await shot(hi, { extra: field(8) }), OURS));
  ok('…vložený náš návrh vlastní text není', !typedOwn(one, await shot(hi, { extra: field(23) }), OURS) && !typedOwn(one, await shot(hi, { extra: field(20) }), OURS));
  ok('…prázdné pole, stejný text v obou snímcích a smazaný text taky ne', !typedOwn(one, one, OURS) && !typedOwn(typed, typed, OURS) && !typedOwn(typed, one, OURS));
  ok('…šedý zástupný text se nepočítá a bez otisku se nic netvrdí', !typedOwn(one, await shot(hi, { extra: field(14, 145) }), OURS) && !typedOwn(null, typed, OURS) && !typedOwn(one, { ...typed, w: 1 }, OURS));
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

// Jedno dekódování JPEG ze zkratky (lib/image.mjs: jpegHeader + prepare): otisk naprosto stejný, pixely nejvýš o 2.
{
  const shot800 = chatScreen(['cau co vecer delas', '>asi nic moc zatim', 'my jedem na chatu', '>jo a kdo vsechno', 'marek petr a ja', '>to zni dobre'], { w: 400, h: 869 });
  const h = jpegHeader(shot800);
  ok('jpegHeader přečte rozměry běžného JPEG z hlavičky v paměti', h?.width === 800 && h?.height === 1738, h);
  const oldSmall = await shrink(shot800, 'image/jpeg');
  const [oldFp, oldLighter] = await Promise.all([screenOf(oldSmall.data, oldSmall.type), smaller(oldSmall.data, oldSmall.type)]);
  const fast = await prepare(shot800, 'image/jpeg');
  const sameArr = (a, b) => Boolean(a && b) && a.length === b.length && a.every((v, i) => v === b[i]);
  const fpExact = fast.fp && oldFp && fast.fp.w === oldFp.w && fast.fp.h === oldFp.h && fast.fp.flat === oldFp.flat
    && sameArr(fast.fp.grid, oldFp.grid) && sameArr(fast.fp.ink, oldFp.ink) && sameArr(fast.fp.head, oldFp.head)
    && sameArr(fast.fp.over, oldFp.over) && sameArr(fast.fp.under, oldFp.under);
  ok('prepare: otisk obrazovky je naprosto stejný a shrink se přeskočil', fpExact && fast.small.data === shot800 && Boolean(fast.lighter?.data));
  const [aRaw, bRaw] = await Promise.all([
    sharp(oldLighter.data).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true }),
    sharp(fast.lighter.data).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true }),
  ]);
  let maxDiff = 0;
  for (let i = 0; i < aRaw.data.length; i += 1) { const d = Math.abs(aRaw.data[i] - bRaw.data[i]); if (d > maxDiff) maxDiff = d; }
  ok(`prepare: zmenšený snímek má stejné pixely (největší rozdíl ${maxDiff} z 255)`, aRaw.info.width === bRaw.info.width && aRaw.info.height === bRaw.info.height && maxDiff <= 2);

  // EXIF otočení, CMYK, poškozený a příliš velký snímek → jpegHeader vrátí null a jede dnešní cesta
  const withExif = (ori, le = true) => {
    const tiff = Buffer.alloc(26);
    tiff.write(le ? 'II' : 'MM', 0, 'ascii');
    const w16 = (o, v) => (le ? tiff.writeUInt16LE(v, o) : tiff.writeUInt16BE(v, o));
    const w32 = (o, v) => (le ? tiff.writeUInt32LE(v, o) : tiff.writeUInt32BE(v, o));
    w16(2, 42); w32(4, 8); w16(8, 1); w16(10, 0x0112); w16(12, 3); w32(14, 1); w16(18, ori);
    const payload = Buffer.concat([Buffer.from('Exif\0\0', 'ascii'), tiff]);
    const seg = Buffer.alloc(4); seg[0] = 0xff; seg[1] = 0xe1; seg.writeUInt16BE(payload.length + 2, 2);
    return Buffer.concat([shot800.subarray(0, 2), seg, payload, shot800.subarray(2)]);
  };
  ok('EXIF orientace 1 (bez otočení) projde rychlou cestou', jpegHeader(withExif(1, true))?.width === 800 && jpegHeader(withExif(1, false))?.width === 800);
  ok('EXIF otočení (orientace 6, II i MM) jde dnešní cestou', jpegHeader(withExif(6, true)) === null && jpegHeader(withExif(6, false)) === null);
  const rotated = await sharp({ create: { width: 800, height: 1738, channels: 3, background: '#e0e0e0' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  const rotPrep = await prepare(rotated, 'image/jpeg');
  const rotOld = await smaller(rotated, 'image/jpeg');
  const [rotMeta, rotOldMeta] = await Promise.all([sharp(rotPrep.lighter.data).metadata(), sharp(rotOld.data).metadata()]);
  ok('…otočený snímek se otočí stejně jako dnes', jpegHeader(rotated) === null && rotMeta.width === rotOldMeta.width && rotMeta.height === rotOldMeta.height && rotMeta.width > rotMeta.height);

  const cmyk = await sharp({ create: { width: 800, height: 1200, channels: 4, background: { r: 100, g: 120, b: 140, alpha: 1 } } }).toColourspace('cmyk').jpeg().toBuffer();
  const cmykPrep = await prepare(cmyk, 'image/jpeg');
  ok('CMYK JPEG jde dnešní cestou a nespadne', jpegHeader(cmyk) === null && Boolean(cmykPrep.fp) && Boolean(cmykPrep.lighter));

  const corrupt = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x01, 0x02]);
  const corruptPrep = await prepare(corrupt, 'image/jpeg');
  ok('poškozený JPEG jde dnešní cestou a nespadne', jpegHeader(corrupt) === null && corruptPrep.fp === null && corruptPrep.lighter === null);

  // hlavička s víc než 40 Mpx (např. 8000 × 6000) se odmítne jako příliš velká
  const huge = await sharp({ create: { width: 7000, height: 6000, channels: 3, background: '#ffffff' } }).jpeg().toBuffer();
  const hugePrep = await prepare(huge, 'image/jpeg');
  ok('příliš velký JPEG (přes 40 Mpx) jde přes shrink a vrátí tooBig', jpegHeader(huge) === null && hugePrep.small.tooBig === true);

  // snímek širší než 880 px na výšku (1206 × 2622, JPEG kvalita 30 ze zkratky): jedno dekódování na 800 px,
  // otisk i flat stejné jako u verze 800 px, stejný chat a pokračování se poznají, jiný ne.
  const firstLines = ['cau co vecer delas', '>asi nic moc zatim', 'my jedem na chatu', '>jo a kdo vsechno', 'marek petr a ja', '>to zni dobre', 'jedem v patek odpo', '>prijedu az v sobotu'];
  const laterLines = [...firstLines.slice(1), 'dobre tak v sobotu', '>vezmu neco k jidlu', 'jj super'];
  const otherLines = ['mas ten klic od sklepa', '>nemam dala jsem ho tobe', 'aha tak hledam', '>zkus bundu', 'tam neni', '>a kuchyn', 'ted koukam', '>ozvi se az ho najdes'];
  const native1206 = (lines, opts = {}) => sharp(chatScreen(lines, { w: 400, h: 869, ...opts })).resize({ width: 1206, height: 2622, fit: 'fill' }).png().toBuffer();
  const [srcFirst, srcLater, srcOther] = await Promise.all([native1206(firstLines), native1206(laterLines), native1206(otherLines)]);
  const [jFull, jOld800, jLater, jOther] = await Promise.all([
    sharp(srcFirst).jpeg({ quality: 30 }).toBuffer(),
    sharp(srcFirst).resize({ width: 800 }).jpeg({ quality: 90 }).toBuffer(),
    sharp(srcLater).jpeg({ quality: 30 }).toBuffer(),
    sharp(srcOther).jpeg({ quality: 30 }).toBuffer(),
  ]);
  const [pFull, pOld800, pLater, pOther] = await Promise.all([prepare(jFull, 'image/jpeg'), prepare(jOld800, 'image/jpeg'), prepare(jLater, 'image/jpeg'), prepare(jOther, 'image/jpeg')]);
  const [smMeta, ltMeta] = await Promise.all([sharp(pFull.small.data).metadata(), sharp(pFull.lighter.data).metadata()]);
  ok('1206 × 2622 JPEG (q=30): small má 800 px, lighter 448 px a flat sedí s 800 px', smMeta.width === 800 && ltMeta.width === 448 && pFull.fp?.flat === true && pOld800.fp?.flat === true);
  ok('…stejná obrazovka i chat se poznají mezi 1206 px (q=30) a 800 px', sameScreen(pFull.fp, pOld800.fp) && sameChat(pFull.fp, pOld800.fp));
  ok('…pokračování chatu se pozná v 1206 px (q=30) a jiný chat ne', continues(pFull.fp, pLater.fp) && !continues(pFull.fp, pOther.fp) && !sameScreen(pFull.fp, pLater.fp) && !sameScreen(pFull.fp, pOther.fp));

  // fotka displeje v 1206 × 2622 (q=30): flat je false, lighter se nedělá a small má 800 px
  const photoRaw = Buffer.alloc(1206 * 2622 * 3);
  let rndState = 13;
  const nextRnd = () => { rndState = (rndState * 16807) % 2147483647; return rndState / 2147483647 - 0.5; };
  for (let y = 0; y < 2622; y += 1) for (let x = 0; x < 1206; x += 1) {
    const baseV = (y % 220 < 140 && x > 60 && x < 700) ? 210 : 120;
    const v = Math.max(0, Math.min(255, Math.round(baseV * (0.92 - 0.28 * ((x - 600) / 1206) ** 2 - 0.22 * ((y - 1300) / 2622) ** 2) + nextRnd() * 24)));
    const i = (y * 1206 + x) * 3; photoRaw[i] = photoRaw[i + 1] = photoRaw[i + 2] = v;
  }
  const photo1206 = await sharp(photoRaw, { raw: { width: 1206, height: 2622, channels: 3 } }).jpeg({ quality: 30 }).toBuffer();
  const photo800 = await sharp(photoRaw, { raw: { width: 1206, height: 2622, channels: 3 } }).resize({ width: 800 }).jpeg({ quality: 90 }).toBuffer();
  const [pPhoto, pPhoto800] = await Promise.all([prepare(photo1206, 'image/jpeg'), prepare(photo800, 'image/jpeg')]);
  const pPhotoMeta = await sharp(pPhoto.small.data).metadata();
  ok('fotka displeje 1206 × 2622 (q=30): flat je false jako u 800 px, lighter chybí a small má 800 px', pPhoto.fp?.flat === false && pPhoto800.fp?.flat === false && pPhoto.lighter === null && pPhotoMeta.width === 800);

  // okrajové případy musí jít dnešní cestou: šířka do 880, na šířku, wide
  const mid850 = await sharp({ create: { width: 850, height: 1700, channels: 3, background: '#e0e0e0' } }).jpeg({ quality: 80 }).toBuffer();
  const midPrep = await prepare(mid850, 'image/jpeg');
  ok('JPEG šířky 850 px (do 880) jde dnešní cestou a shrink ho nechá beze změny', midPrep.small.data === mid850 && midPrep.fp?.w === 850);
  const land1200 = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#e0e0e0' } }).jpeg({ quality: 80 }).toBuffer();
  const landPrep = await prepare(land1200, 'image/jpeg');
  ok('JPEG na šířku (1200 × 800) jde dnešní cestou', landPrep.small.data === land1200 && landPrep.lighter === null);
  const widePrep = await prepare(jFull, 'image/jpeg', { wide: true });
  ok('wide: true jde dnešní cestou bez otisku a lighter', widePrep.fp === null && widePrep.lighter === null);
}

console.log(bad ? `\n${bad} CHYB` : '\nObrazovky v pořádku');
process.exit(bad ? 1 : 0);
