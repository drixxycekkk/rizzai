// Rozbor chatu (/rozbor): čtení kusů, kontrola důkazů, rozbor po částech, stropy, a že z chatu nikde nic nezůstane.
// Claude je napodobenina, všechny věty jsou vymyšlené.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { radkyZ, srovnejStrany, dukazZ, cast, hotove, chatZ, cislaZ, rozborRequest, createRuns, ROZBOR, verdiktZ, otazkaZ, otazkaRequest, jenRozbor, otisk } from '../lib/rozbor.mjs';
import { OTAZKY } from '../public/rozbor-otazky.js';
import { textZ, exportZ, konecZ, cisla } from '../public/rozbor-wa.js';

const APP = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CLAUDE = 4281; const PORT = 4282; const OFF = 4283; const CAP = 4284;
let bad = 0;
const ok = (name, good, got) => { if (!good) bad += 1; console.log(good ? 'ok   ' : 'CHYBA', name, good ? '' : JSON.stringify(got)?.slice(0, 700)); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

// ---------- přepis ----------
ok('přepis: strany a časy se převedou, prázdné a neznámé řádky zmizí', same(radkyZ([{ kde: 'vlevo', text: ' ahoj ' }, { kde: 'cas', text: 'dnes 9:12' }, { kde: 'vpravo', text: 'čau\nvole' }, { kde: 'vpravo', text: ' ' }, { kde: 'nahoře', text: 'x' }]), [['L', 'ahoj'], ['T', 'dnes 9:12'], ['P', 'čau vole']]));
ok('přepis: čas uvnitř bublin ve WhatsAppu zmizí', same(radkyZ([{ kde: 'vlevo', text: 'ahoj 17:51' }, { kde: 'vpravo', text: 'čau 17:52 ✓✓' }, { kde: 'vpravo', text: 'jdeš?' }]).map((r) => r[1]), ['ahoj', 'čau', 'jdeš?']));
ok('přepis: „sejdem se v 18:30“ zůstane celé', radkyZ([{ kde: 'vlevo', text: 'sejdem se v 18:30' }, { kde: 'vpravo', text: 'ok' }, { kde: 'vpravo', text: 'těším se' }])[0][1] === 'sejdem se v 18:30');
ok('přepis: nesmysl místo seznamu nespadne', same(radkyZ(null), []) && same(radkyZ('x'), []) && same(radkyZ([null, 1]), []));
const rada = [['P', 'a'], ['P', 'b'], ['L', 'c'], ['T', 'dnes'], ['P', 'd'], ['L', 'e']];
ok('strany: celý prohozený kus se vrátí zpátky', srovnejStrany(rada, 'LLPLP').map((r) => r[0]).join('') === 'LLPTLP');
ok('strany: když AI čte dobře, nic se nemění (ani při odhadu o kousek vedle)', same(srovnejStrany(rada, 'PPLPL'), rada) && same(srovnejStrany(rada, 'PPLPLL'), rada) && same(srovnejStrany(rada, ''), rada) && same(srovnejStrany(rada, undefined), rada));

// ---------- důkazy a části ----------
const chat = [['T', 'po 9:00'], ['L', 'dorazíš zítra?'], ['P', 'jo jasně'], ['P', 'hele dneska to nestihnu, mám toho fakt hodně'], ['L', 'aha'], ['L', 'v pohodě']];
ok('důkaz: najde se doslovná zpráva i kus delší', same(dukazZ('L: dorazíš zítra?\n- „hele dneska to nestihnu“', chat).map((x) => x.t), ['dorazíš zítra?', 'hele dneska to nestihnu, mám toho fakt hodně']));
ok('důkaz: vymyšlená věta a krátký útržek se neukážou', same(dukazZ('nikdy nemáš čas\nto', chat), []));
ok('část: tvrzení bez zprávy z chatu zmizí', cast('ty', { co: 'Pořád odkládáš.', dukaz: 'zase nic', jinak: 'x', druh: 'cin' }, chat) === null);
const dobra = cast('ty', { co: 'Rušíš na poslední chvíli.', dukaz: 'hele dneska to nestihnu', jinak: '„napiš to dřív“', druh: 'zprava' }, chat);
ok('část: hotová zpráva je bez uvozovek a pozná se od rady', dobra.zprava === true && dobra.jinak === 'napiš to dřív' && dobra.dukaz[0].k === 'P', dobra);
ok('část: telefon na pomoc doplní kód, ne AI', cast('vazne', 'nasili', chat).linky[0].cislo === '116 006' && cast('vazne', 'nic', chat) === null && cast('vazne', 'constructor', chat) === null);
ok('část: seznam toho, co jde, má nejvýš tři věci', same(cast('funguje', '- jedna\n\n• dvě\ntři\nčtyři', chat), ['jedna', 'dvě', 'tři']) && cast('funguje', '', chat) === null);
ok('otázky: všech deset v pořadí ze zadání', same(OTAZKY.map((o) => o.text), ['Kdo je víc toxic?', 'Kdo je víc loyal?', 'Kdo má častěji pravdu?', 'Kdo je lepší partner?', 'Kdo víc miluje?', 'Kdo víc manipuluje?', 'Kdo je víc drama queen?', 'Kdo je emočně vyspělejší?', 'Kdo víc ghostuje?', 'Kdo má víc redflagů?']));
const pole = Object.keys(ROZBOR.schema.properties.rozbor.items.properties);
ok('rozbor: vážné věci hlásí AI úplně první a deset otázek v něm není', same(Object.keys(ROZBOR.schema.properties), ['otazka', 'rozbor']) && pole[0] === 'vazne' && !OTAZKY.some((o) => pole.includes(o.id)) && pole.includes('ty'), pole);
const duel = (kdo, more = {}) => ({ vazne: 'nic', dukaz: 'hele dneska to nestihnu\naha\nv pohodě', proc: 'Rušíš na poslední chvíli.', kdo, odpoved: '', o_kolik: 'hodne', ...more });
ok('otázka: verdikt má vítěze, důvod a nejvýš dvě zprávy z chatu', same(verdiktZ('toxic', duel('uzivatel'), chat), { kdo: 'P', hodne: true, proc: 'Rušíš na poslední chvíli.', dukaz: [{ k: 'P', t: 'hele dneska to nestihnu, mám toho fakt hodně' }, { k: 'L', t: 'aha' }] }) && verdiktZ('loyal', duel('druhy', { o_kolik: 'trochu' }), chat).kdo === 'L' && verdiktZ('loyal', duel('oba'), chat).hodne === false && verdiktZ('toxic', duel('nikdo'), chat).dukaz.length === 0);
ok('otázka: vymyšlený důkaz zmizí, verdikt zůstane', same(verdiktZ('drama', duel('druhy', { dukaz: 'tohle nikdo nenapsal' }), chat).dukaz, []));
ok('otázka: „nejde“ smí jen pravda, partner a miluje, jinde je z toho nikdo', ['pravda', 'partner', 'miluje'].every((id) => verdiktZ(id, duel('nejde'), chat).kdo === 'nejde' && verdiktZ(id, null, chat).kdo === 'nejde') && ['toxic', 'loyal', 'manipuluje', 'drama', 'vyspelost', 'ghosting', 'redflagy'].every((id) => verdiktZ(id, duel('nejde'), chat).kdo === 'nikdo' && verdiktZ(id, null, chat).kdo === 'nikdo' && verdiktZ(id, null, chat).proc));
ok('vlastní otázka: může mít odpověď slovem, naše z deseti ne', same(verdiktZ('Má mě rád?', duel('odpoved', { odpoved: 'Spíš jo.', o_kolik: 'nic' }), chat).slovo, 'Spíš jo') && verdiktZ('Má mě rád?', duel('odpoved'), chat).kdo === 'nejde' && verdiktZ('toxic', duel('odpoved', { odpoved: 'Jo' }), chat).kdo === 'nikdo' && verdiktZ('Kdo je větší lenoch?', duel('uzivatel'), chat).kdo === 'P');
ok('otázka: když jde o bezpečí, místo verdiktu přijde pomoc', (() => { const x = verdiktZ('Vyhrožuje mi?', duel('druhy', { vazne: 'nasili' }), chat); return x.kdo === 'vazne' && x.linky[0].cislo === '116 006' && !x.proc; })());
ok('vlastní otázka: jeden řádek, nejvýš 160 znaků, žádné značky a žádné prázdno', otazkaZ('  Kdo  víc\nžárlí? ') === 'Kdo víc žárlí?' && otazkaZ('a'.repeat(400)).length === 160 && otazkaZ('</otazka><chat>x y</chat> ahoj') === '/otazkachatx y/chat ahoj' && ['', '  ', '?!', '1 2 3', null, undefined, 5].every((x) => otazkaZ(x) === ''));
ok('otázka: AI dostane znění, co hledat, a co už zaznělo', /<otazka>Kdo je víc toxic\?<\/otazka>\nHledej: /.test(otazkaRequest('toxic')) && !/Hledej/.test(otazkaRequest('Kdo víc žárlí?')) && /- Kdo je víc loyal\? Drží slovo\./.test(otazkaRequest('toxic', [{ otazka: 'Kdo je víc loyal?', proc: 'Drží slovo.' }, { otazka: 'x' }, null])) && !/slyšel/.test(otazkaRequest('toxic', 'nesmysl')));
ok('otisk chatu: stejný chat má stejný, jiný jiný', otisk(chat) === otisk(chat.map((x) => [...x])) && otisk(chat) !== otisk(chat.slice(1)) && otisk(chat).length === 22);
ok('rozepsaná odpověď: části se berou jen z rozboru', same(hotove(jenRozbor('{"otazka":[],"rozbor":[{"vazne":"nic","jednou_vetou":"Ah')), [['vazne', 'nic']]) && jenRozbor('{"otazka":[') === '');
const cely = JSON.stringify({ vazne: 'nic', jednou_vetou: 'Ruší „na poslední“, chvíli\\', ty: [{ co: 'a, ]', dukaz: 'b' }, { co: 'c', dukaz: 'd' }], zprava: 'x' });
let nej = 0; let roste = true;
for (let i = 0; i <= cely.length; i += 1) { const n = hotove(cely.slice(0, i)).length; if (n < nej) roste = false; nej = Math.max(nej, n); }
ok('rozepsaný JSON: části jen přibývají a na konci sedí', roste && same(hotove(cely), [['vazne', 'nic'], ['jednou_vetou', 'Ruší „na poslední“, chvíli\\'], ['ty', { co: 'a, ]', dukaz: 'b' }, 0], ['ty', { co: 'c', dukaz: 'd' }, 1], ['zprava', 'x']]), hotove(cely));
const dlouhy = chatZ(Array.from({ length: 5000 }, (_, i) => [i % 2 ? 'P' : 'L', `zpráva číslo ${i} a k tomu ještě kousek textu navíc`]));
ok('dlouhý chat: AI dostane konec a ví se, kolik se nevešlo', dlouhy.left > 0 && dlouhy.rows.at(-1)[1].includes('4999') && dlouhy.me + dlouhy.them + dlouhy.left === 5000, [dlouhy.left, dlouhy.me]);
ok('zadání: zprávy jdou jako P a L, jméno na začátku', /Druhá strana je v chatu jako: Bára/.test(rozborRequest({ ...chatZ(chat), jmeno: 'Bára' })) && /\nL: dorazíš zítra\?\nP: jo jasně/.test(rozborRequest(chatZ(chat))));

// ---------- export z WhatsAppu ----------
const Z = '\u200e'; // neviditelná značka, kterou iPhone píše před vlastní hlášky
const iphone = [
  `[03.11.2026 08:12:00] Bára: ${Z}Zprávy a hovory jsou koncově šifrované.`, '[03.11.2026 08:12:05] Bára: ahoj, jdeš dneska?', `${Z}[03.11.2026 08:13:00] Petr: ${Z}obrázek vynechán`,
  '[03.11.2026 08:14:10] Petr: jo', 'a vezmu i bráchu', `[03.11.2026 08:15:00] Bára: super ${Z}<Tato zpráva byla upravena>`, `[03.11.2026 08:16:00] Bára: ${Z}Tato zpráva byla smazána.`,
  `[03.11.2026 08:17:00] Petr: ${Z}Hlasový hovor, ${Z}3 min`, '[03.11.2026 08:18:00] Petr: koukni https://example.com/a?b=1 na to', `[03.11.2026 08:19:00] Petr: ${Z}<přiloženo: 00000012-STICKER-2026-11-03-08-19-00.webp>`,
  `[03.11.2026 08:20:00] Bára: hezký ${Z}<přiloženo: 00000013-VIDEO-2026-11-03-08-20-00.mp4>`, '[03.11.2026 08:21:00] Bára: sejdem se v 18:30: před kinem', `[03.11.2026 08:22:00] Bára: ${Z}Bára změnila číslo.`,
].join('\r\n');
const ios = exportZ(iphone, 'WhatsApp Chat - Bára.zip');
ok('export z iPhonu: zprávy, přílohy, hovory a úpravy se poznají, hlášky appky zmizí', same(ios.zpravy.map(([w, , t]) => [ios.jmena[w], t]), [['Bára', 'ahoj, jdeš dneska?'], ['Petr', '[fotka]'], ['Petr', 'jo a vezmu i bráchu'], ['Bára', 'super'], ['Bára', '[smazaná zpráva]'], ['Petr', '[hovor]'], ['Petr', 'koukni [odkaz] na to'], ['Petr', '[nálepka]'], ['Bára', 'hezký [video]'], ['Bára', 'sejdem se v 18:30: před kinem']]), ios.zpravy);
ok('export: druhá strana se pozná z názvu souboru, jinak se stránka zeptá', ios.jmena[ios.druhy] === 'Bára' && exportZ(iphone, 'chat.zip').druhy === -1 && exportZ(iphone, '').druhy === -1);
ok('export: „Jan“ se neplete s „Jana“', (() => { const x = exportZ(iphone.replaceAll('Bára:', 'Jana:').replaceAll('Petr:', 'Jan:'), 'WhatsApp Chat with Jana.txt'); return x.jmena[x.druhy] === 'Jana'; })());
const android = exportZ(['3.11.2026 8:12 - Zprávy a hovory jsou koncově šifrované. Klepnutím zobrazíte další informace.', '3.11.2026 8:12 - Bára: ahoj', '3.11.2026 8:13 - Petr: <Média vynechána>', '3.11.2026 8:14 - Petr: IMG-20261103-WA0001.jpg (soubor byl přiložen)', 'to jsme my', '3.11.2026 8:15 - Bára: null', '3.11.2026 8:16 - Bára: Tato zpráva byla odstraněna'].join('\n'));
ok('export z Androidu: hlášky bez jména zmizí, příloha i s popiskem zůstane', same(android.zpravy.map((x) => x[2]), ['ahoj', '[příloha]', '[fotka] to jsme my', '[smazaná zpráva]']), android.zpravy);
const kdy = (...lines) => exportZ(lines.join('\n')).zpravy.map((x) => new Date(x[1]).toISOString().slice(0, 16));
ok('export: datum česky, americky i odzadu', same(kdy('12/27/26, 2:03\u202fPM - A B: hi', '1/3/27, 12:10 AM - C D: hi'), ['2026-12-27T14:03', '2027-01-03T00:10']) && same(kdy('[11/3/26, 2:03:22 PM] A B: hi', '[11/4/26, 9:00:00 AM] C D: hi'), ['2026-11-03T14:03', '2026-11-04T09:00']) && same(kdy('[2026-12-27, 14:03:22] A B: hi'), ['2026-12-27T14:03']) && same(kdy('03/11/2026, 08:12 - A B: hi', '04/11/2026, 08:12 - C D: hi'), ['2026-11-03T08:12', '2026-11-04T08:12']) && same(kdy('27. 12. 2026 14:03 - A B: hi'), ['2026-12-27T14:03']));
ok('export: skupina se pozná, náhodná hláška s dvojtečkou ji neudělá', exportZ(Array.from({ length: 30 }, (_, i) => `3.11.2026 8:${10 + i} - ${['Bára', 'Petr', 'Ivan'][i % 3]}: ahoj`).join('\n')).skupina === true && exportZ([...Array.from({ length: 30 }, (_, i) => `3.11.2026 8:${10 + i} - ${['Bára', 'Petr'][i % 2]}: ahoj`), '3.11.2026 9:00 - Nastavení chatu: změněno'].join('\n')).skupina === false);
const spadne = async (f) => { try { await f(); return ''; } catch (e) { return e.code; } };
ok('export: cizí soubor se odmítne', await spadne(async () => exportZ('nákup\nmléko: 2 litry')) === 'export' && await spadne(() => textZ(new Blob([Buffer.from('PK\x03\x04 tohle není zip, jen tak začíná')]))) === 'export');
const zip = (name, text, how) => { const n = Buffer.from(name); const raw = Buffer.from(text); const d = how ? zlib.deflateRawSync(raw) : raw; const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(how, 8); l.writeUInt16LE(n.length, 26); const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(how, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 10); e.writeUInt32LE(46 + n.length, 12); e.writeUInt32LE(30 + n.length + d.length, 16); return new Blob([l, n, d, c, n, e]); };
ok('export: ze ZIPu se vytáhne text, zabalený i ne', await textZ(zip('_chat.txt', iphone, 8)) === iphone && await textZ(zip('WhatsApp Chat with Bára.txt', iphone, 0)) === iphone && await textZ(new Blob([iphone])) === iphone && await spadne(() => textZ(zip('foto.jpg', 'x', 0))) === 'export');
const H = 3600e3; const dlouha = Array.from({ length: 40 }, (_, i) => [[0, i * 24 * H, `ráno ${i}`], [1, i * 24 * H + 30 * 60e3, 'odpověď'], [0, i * 24 * H + 32 * 60e3, 'jasně']]).flat();
const c = cisla(dlouha, 1);
ok('čísla: kdo se ozve první a za jak dlouho kdo odepisuje', c.ja === 40 && c.oni === 80 && same(c.prvni, [0, 40]) && same(c.odpoved, [30, 2]), c);
ok('čísla: z pár zpráv se nedělají', cisla(dlouha.slice(0, 9), 1).prvni === null);
const kus1 = konecZ(dlouha, 1, 900);
ok('konec chatu: vejde se do limitu, čas je jen po pauze a ví se, kolik zbylo', kus1.left > 0 && kus1.radky.at(-1)[1] === 'jasně' && kus1.radky.filter((x) => x[0] !== 'T').length + kus1.left === dlouha.length && kus1.radky.reduce((n, x) => n + x[1].length, 0) <= 900 && konecZ(dlouha, 1).left === 0 && konecZ(dlouha, 1).radky[0][0] === 'T', kus1.left);
ok('čísla: server pustí dál jen rozumná čísla', same(cislaZ({ ...c, od: 'x', do: -5, prvni: ['<b>', 3], odpoved: [1, 2, 3] }), { ja: 40, oni: 80, od: null, do: null, prvni: null, odpoved: null }) && cislaZ(null) === null && cislaZ('x') === null && cislaZ({ ja: 1e12, oni: 3 }) === null);

// ---------- lístky ----------
let cas = 0; let den = '2026-12-27';
const runs = createRuns({ perIp: 2, daily: 3, pieces: 9, today: () => den, now: () => cas });
const a = runs.start('1.1.1.1'); runs.start('1.1.1.1');
ok('lístky: strop z jedné sítě i celkem', runs.start('1.1.1.1').code === 'dnes_dost' && Boolean(runs.start('2.2.2.2').id) && runs.start('3.3.3.3').code === 'dnes_dost');
const r = runs.get(a.id);
ok('lístky: víc než osm kusů najednou ne, po dočtení ano, celkem jen kolik smí', Array.from({ length: 9 }, () => runs.take(r)).at(-1) === 'pomalu' && (r.busy = 0, runs.take(r)) === null && runs.take(r) === 'moc_kusu');
runs.giveBack(r); runs.giveBack(r);
ok('lístky: nepovedený rozbor se do dne nepočítá, a to jen jednou', Boolean(runs.start('3.3.3.3').id) && runs.start('3.3.3.3').code === 'dnes_dost');
cas = 31 * 60 * 1000;
ok('lístky: po půl hodině neplatí', runs.get(a.id) === null && runs.get('nic') === null && runs.get(undefined) === null);
den = '2026-12-28';
ok('lístky: další den se počítá znovu a staré zmizí', Boolean(runs.start('1.1.1.1').id) && runs.size === 1);

cas = 100 * 60 * 1000;
const otazky = createRuns({ perIp: 0, daily: 0, pieces: 9, questions: 3, asked: 4, today: () => den, now: () => cas });
const l1 = otazky.start('1.1.1.1').id; const l2 = otazky.start('1.1.1.1').id;
otazky.get(l1).state = 'hotovo';
const o1 = otazky.ask(l1, 'A');
ok('otázky: ptát se jde i po hotovém rozboru, ale jen jedna otázka naráz a k tomu samému chatu', Boolean(o1.run) && otazky.ask(l1, 'A').code === 'uz_bezi' && (otazky.answered(o1.run, true), otazky.ask(l1, 'B').code) === 'jiny_chat' && otazky.ask('nic', 'A').code === 'stary_listek');
cas += 25 * 60 * 1000; const o2 = otazky.ask(l1, 'A'); otazky.answered(o2.run, true);
cas += 25 * 60 * 1000; const o3 = otazky.ask(l1, 'A'); otazky.answered(o3.run, false);
ok('otázky: lístek platí půl hodiny od poslední a nepovedená se nepočítá', Boolean(o2.run && o3.run) && o1.run.asked === 2);
otazky.answered(otazky.ask(l1, 'A').run, true);
ok('otázky: strop na jeden chat i na celý den', otazky.ask(l1, 'A').code === 'dost_otazek');
const l3 = otazky.start('1.1.1.1').id; otazky.answered(otazky.ask(l3, 'C').run, true);
ok('otázky: po dnešním stropu už ne, u vážných věcí taky ne', otazky.ask(l3, 'C').code === 'dnes_dost' && (otazky.get(l3).vazne = true, otazky.ask(l3, 'C').code) === 'vazne' && l2 !== l3);

// ---------- napodobenina Claude ----------
const seen = []; let fail = null; let pomalu = 0;
const vysledek = {
  vazne: 'nic', jednou_vetou: 'Slibuješ rychle a rušíš na poslední chvíli.', vzorec: 'Kývneš, pak to zrušíš a Bára napíše v pohodě.',
  ty: [{ co: 'Rušíš na poslední chvíli.', dukaz: 'hele dneska to nestihnu', jinak: 'dneska to nestíhám, dáme čtvrtek v sedm?', druh: 'zprava' }, { co: 'Tohle v chatu není.', dukaz: 'vymyšlená věta', jinak: 'x', druh: 'cin' }],
  druhy: [{ co: 'Píše v pohodě, i když není.', dukaz: 'v pohodě', jinak: 'Zeptej se jí rovnou.', druh: 'cin' }],
  funguje: 'Smějete se stejným věcem', udelej: 'Navrhni nový termín.', zprava: 'promiň za včerejšek, dáme čtvrtek?', nevim: 'Jestli to řešíte i naživo.',
};
const odpoved = { vazne: 'nic', dukaz: 'hele dneska to nestihnu\ntohle nikdo nenapsal', proc: 'Rušíš na poslední chvíli.', kdo: 'uzivatel', odpoved: '', o_kolik: 'hodne' };
const claude = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => { b += c; });
  req.on('end', async () => {
    const body = JSON.parse(b);
    const props = body.output_config?.format?.schema?.properties || {};
    const cte = Boolean(props.radky);
    const first = body.messages.at(-1).content;
    seen.push({ cte, model: body.model, effort: body.output_config?.effort, thinking: body.thinking?.type, max: body.max_tokens, system: JSON.stringify(body.system), schema: JSON.stringify(body.output_config?.format?.schema), casti: Array.isArray(first) ? first : [], said: Array.isArray(first) ? first.filter((p) => p.type === 'text').map((p) => p.text).join('\n') : String(first), image: Array.isArray(first) && first.some((p) => p.type === 'image') });
    if (fail) { res.writeHead(fail, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: fail === 529 ? 'overloaded_error' : 'api_error', message: 'nejde' } })); }
    const text = JSON.stringify(cte ? { chat: true, jmeno: 'Bára', skupina: false, radky: [{ kde: 'vlevo', text: 'dorazíš zítra?' }, { kde: 'vpravo', text: 'jo jasně' }, { kde: 'vlevo', text: 'aha' }] } : /Úkol: OTÁZKA/.test(JSON.stringify(first)) ? { otazka: [odpoved], rozbor: [] } : { otazka: [], rozbor: [vysledek] });
    const message = { id: 'm', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 1 } };
    const usage = { input_tokens: 1000, output_tokens: 500 };
    if (!body.stream) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ...message, content: [{ type: 'text', text }], stop_reason: 'end_turn', usage })); }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const ev = (type, x) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...x })}\n\n`);
    ev('message_start', { message });
    ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    for (let i = 0; i < text.length; i += 40) { ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: text.slice(i, i + 40) } }); if (pomalu) await wait(pomalu); }
    ev('content_block_stop', { index: 0 });
    ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage });
    ev('message_stop', {});
    res.end();
  });
}).listen(CLAUDE);

const logs = {}; const servers = []; const dirs = [];
async function start(port, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rozbor-')); dirs.push(dir);
  const srv = spawn(process.execPath, ['server.mjs'], { cwd: APP, env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port), CODEPSAT_DATA_DIR: dir, ANTHROPIC_API_KEY: 'sk-test-nic', ANTHROPIC_BASE_URL: `http://127.0.0.1:${CLAUDE}`, CODEPSAT_WARM: '0', CODEPSAT_API_PER_IP: '0', CODEPSAT_MODEL: 'claude-sonnet-5-6', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  logs[port] = ''; servers.push(srv);
  srv.stdout.on('data', (c) => { logs[port] += c; }); srv.stderr.on('data', (c) => { logs[port] += c; });
  for (let i = 0; i < 80; i += 1) { try { await fetch(`http://127.0.0.1:${port}/api/status`); return dir; } catch { await wait(80); } }
  throw new Error(`server ${port} nenaběhl: ${logs[port].slice(-600)}`);
}
const end = (code) => { for (const s of servers) s.kill(); claude.close(); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); process.exit(code); };
process.on('uncaughtException', (e) => { console.log('PÁD TESTU', e.message, JSON.stringify(logs).slice(-900)); end(1); });

const [dir] = await Promise.all([start(PORT, { CODEPSAT_ROZBOR_PER_IP: '0', CODEPSAT_ROZBOR_DAILY: '0', CODEPSAT_ROZBOR_KUSU: '6' }), start(OFF, { CODEPSAT_ROZBOR: '0' }), start(CAP, { CODEPSAT_ROZBOR_PER_IP: '1' })]);
const url = (p, port = PORT) => `http://127.0.0.1:${port}${p}`;
const zacni = async (port = PORT) => { const x = await fetch(url('/api/rozbor/zacatek', port), { method: 'POST' }); return { status: x.status, ...(await x.json()) }; };
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]), Buffer.from('JFIF'), Buffer.alloc(400, 7)]);
const kus = async (id, body = jpeg, strany = '') => { const x = await fetch(url('/api/rozbor/kus'), { method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-rozbor': id, 'x-strany': strany }, body }); return { status: x.status, ...(await x.json()) }; };
const rozeber = async (id, radky, jmeno = 'Bára', more = {}) => { const x = await fetch(url('/api/rozbor/vysledek'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, radky, jmeno, ...more }) }); const t = await x.text(); return { status: x.status, type: x.headers.get('content-type'), lines: t.trim().split('\n').map((l) => JSON.parse(l)) }; };
const velky = Array.from({ length: 4 }, () => chat).flat();
const zeptej = async (id, radky, otazka, more = {}, port = PORT) => { const x = await fetch(url('/api/rozbor/otazka', port), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, radky, jmeno: 'Bára', otazka, ...more }) }); return { status: x.status, ...(await x.json()) }; };

const page = await fetch(url('/rozbor'));
const html = await page.text();
ok('stránka: /rozbor jde otevřít, nehledá se ve vyhledávači a smí pustit vlastní video', page.status === 200 && /noindex/.test(html) && /media-src 'self' blob:/.test(page.headers.get('content-security-policy')), page.headers.get('content-security-policy'));
ok('stránka: nikde z webu na ni nevede odkaz', ['index.html', 'navod.html', 'ucet.html', 'napsat.html', '404.html', 'tech3.html'].every((f) => !/rozbor/.test(fs.readFileSync(path.join(APP, 'public', f), 'utf8'))));

const run = await zacni();
ok('začátek: dostanu lístek a kolik kusů smím', run.status === 200 && /^[0-9a-f]{32}$/.test(run.id) && run.kusu === 6, run);
const k = await kus(run.id, jpeg, 'LPL');
ok('kus: vrátí zprávy, jméno a strany', k.status === 200 && k.jmeno === 'Bára' && same(k.radky, [['L', 'dorazíš zítra?'], ['P', 'jo jasně'], ['L', 'aha']]), k);
ok('kus: čte levný model a dostane jen obrázek s pokynem', seen[0].cte && seen[0].model === 'claude-haiku-5-5' && seen[0].image && /Opisuješ kus chatu/.test(seen[0].system), seen[0]);
ok('kus: bez lístku, s cizím lístkem a s něčím jiným než obrázek nic', (await kus('nic')).code === 'stary_listek' && (await kus(run.id, Buffer.from('tohle není obrázek'))).code === 'neni_obrazek' && (await fetch(url('/api/rozbor/kus'), { method: 'POST', body: jpeg })).status === 410);
ok('kus: moc velký se odmítne', (await kus(run.id, Buffer.concat([jpeg, Buffer.alloc(3.2 * 1024 * 1024)])).catch(() => ({ status: 413 }))).status === 413);

ok('rozbor: z pár zpráv se nedělá a lístek zůstane', (await rozeber(run.id, chat)).lines[0].code === 'malo' && (await rozeber(run.id, Array.from({ length: 20 }, () => ['L', 'haló']))).lines[0].code === 'malo');
const v = await rozeber(run.id, velky);
const klice = v.lines.map((l) => l.cast);
ok('rozbor: chodí po částech, pokaždé v pořadí, a na konci celý', v.status === 200 && /ndjson/.test(v.type) && klice[0] === 'zacatek' && klice.at(-1) === 'konec' && klice.indexOf('jednou_vetou') < klice.indexOf('ty') && !klice.some((x) => OTAZKY.some((o) => o.id === x)) && klice.indexOf('ty') < klice.indexOf('zprava'), klice);
const konec = v.lines.at(-1).v;
ok('rozbor: co nemá důkaz v chatu, se neukáže ani průběžně, ani na konci', konec.ty.length === 1 && konec.druhy.length === 1 && v.lines.filter((l) => l.cast === 'ty').length === 1 && !JSON.stringify(v.lines).includes('Tohle v chatu není') && !('vazne' in konec), konec);
const ask = seen.at(-1);
ok('rozbor: píše ho hlavní model a dostane celý přepis se jménem', !ask.cte && ask.model === 'claude-sonnet-5-6' && ask.effort === 'medium' && ask.said.includes('Druhá strana je v chatu jako: Bára') && ask.said.includes('P: jo jasně'), ask);
ok('rozbor: hotový lístek podruhé neplatí', (await rozeber(run.id, velky)).lines[0].code === 'stary_listek' && (await kus(run.id)).code === 'stary_listek');

// otázky po jedné
const rozborCasti = ask.casti;
const q1 = await zeptej(run.id, velky, 'toxic');
const qa = seen.at(-1);
ok('otázka: po rozboru jde položit a vrátí verdikt s důkazem, který v chatu opravdu je', q1.status === 200 && q1.kdo === 'P' && q1.hodne === true && same(q1.dukaz, [{ k: 'P', t: 'hele dneska to nestihnu, mám toho fakt hodně' }]), q1);
ok('otázka: zadání, tvar odpovědi, přemýšlení i chat jsou stejné jako u rozboru, takže se chat neplatí znovu', qa.model === ask.model && qa.system === ask.system && qa.schema === ask.schema && qa.effort === ask.effort && qa.thinking === ask.thinking && same(qa.casti[0], rozborCasti[0]) && qa.casti[0].cache_control?.type === 'ephemeral' && qa.casti.length === 2 && /Úkol: OTÁZKA\n<otazka>Kdo je víc toxic/.test(qa.casti[1].text) && rozborCasti[1].text === 'Úkol: ROZBOR', qa.casti[1]);
const pred = odpoved.kdo;
Object.assign(odpoved, { kdo: 'odpoved', odpoved: 'Spíš jo' });
const q2 = await zeptej(run.id, velky, '  Má mě ještě\nráda?  ', { padlo: [{ otazka: 'Kdo je víc toxic?', proc: 'Rušíš na poslední chvíli.' }] });
ok('vlastní otázka: odpoví slovem a AI ví, co už zaznělo', q2.kdo === 'odpoved' && q2.slovo === 'Spíš jo' && /<otazka>Má mě ještě ráda\?<\/otazka>/.test(seen.at(-1).said) && /- Kdo je víc toxic\? Rušíš/.test(seen.at(-1).said), q2);
Object.assign(odpoved, { kdo: pred, odpoved: '' });
ok('otázka: prázdná, k jinému chatu, bez lístku a z pár zpráv nejde', (await zeptej(run.id, velky, ' ?')).code === 'prazdna' && (await zeptej(run.id, velky.slice(0, 20), 'toxic')).code === 'jiny_chat' && (await zeptej('nic', velky, 'toxic')).status === 410 && (await zeptej(run.id, chat, 'toxic')).code === 'malo' && (await zeptej(run.id, null, 'toxic')).code === 'malo');
odpoved.vazne = 'ublizit_si';
const novy = (await zacni()).id;
const q3 = await zeptej(novy, velky, 'Co s tím?');
odpoved.vazne = 'nic';
ok('otázka: jde i s novým lístkem (starý už vypršel) a u vážné věci přijde místo verdiktu pomoc', q3.kdo === 'vazne' && q3.linky.some((x) => x.cislo === '116 123') && (await zeptej(novy, velky, 'toxic')).code === 'vazne', q3);
fail = 500;
const q4 = await zeptej(run.id, velky, 'loyal');
fail = null;
ok('otázka: při výpadku řekne, že to nejde, a hned se dá zkusit znovu', q4.status >= 500 && (await zeptej(run.id, velky, 'loyal')).kdo === 'P', q4);
pomalu = 60;
const naraz = zeptej(run.id, velky, 'drama'); await wait(150);
ok('otázka: dvě naráz nejdou', (await zeptej(run.id, velky, 'pravda')).code === 'uz_bezi' && (await naraz).kdo === 'P');
pomalu = 0;

vysledek.vazne = 'nasili';
const vaznyId = (await zacni()).id;
const vazny = await rozeber(vaznyId, velky);
vysledek.vazne = 'nic';
ok('rozbor: ve vážném případě přijde nejdřív pomoc a ptát se pak nejde', vazny.lines[1].cast === 'vazne' && vazny.lines.at(-1).v.vazne.linky[0].cislo === '116 006' && (await zeptej(vaznyId, velky, 'toxic')).code === 'vazne', vazny.lines.map((l) => l.cast));

const druhy = await zacni();
fail = 500;
const chyby = await rozeber(druhy.id, velky);
fail = null;
ok('výpadek AI: řekne si o něm a stejný lístek jde zkusit znovu', chyby.lines.at(-1).cast === 'chyba' && (await rozeber(druhy.id, velky)).lines.at(-1).cast === 'konec', chyby.lines.at(-1));

const zExportu = await zacni();
await rozeber(zExportu.id, velky, 'Bára', { left: 4000, cisla: { ja: 2400, oni: 2700, od: Date.UTC(2024, 1, 3), do: Date.UTC(2026, 11, 27), prvni: [29, 71], odpoved: [26, 4] } });
ok('rozbor z exportu: AI ví, že je to konec delšího chatu, a dostane čísla z celého', /poslední část/.test(seen.at(-1).said) && /Spočítáno z celého chatu \(3\. 2\. 2024 až 27\. 12\. 2026\): uživatel napsal 2400 zpráv, druhá strana 2700\. .*první uživatel 29krát, druhá strana 71krát\. .*za 26 min, druhá strana za 4 min/.test(seen.at(-1).said), seen.at(-1).said.slice(0, 500));

const treti = await zacni();
const kusy = await Promise.all(Array.from({ length: 7 }, () => kus(treti.id)));
ok('kusy: víc než strop nepřečte', kusy.filter((x) => x.status === 200).length === 6 && kusy.filter((x) => x.code === 'moc_kusu').length === 1, kusy.map((x) => x.code || x.status));
pomalu = 120;
const stop = new AbortController();
const zavreno = fetch(url('/api/rozbor/vysledek'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: treti.id, radky: velky }), signal: stop.signal }).then((x) => x.text()).catch(() => 'zavřeno');
await wait(500);
ok('rozbor: dvakrát najednou stejný lístek nejde', (await rozeber(treti.id, velky)).lines[0].code === 'uz_bezi');
stop.abort();
await zavreno; pomalu = 0; await wait(250);
ok('zavřená stránka: AI se přeruší a lístek jde použít znovu', (await rozeber(treti.id, velky)).lines.at(-1).cast === 'konec');

ok('vypnuté: CODEPSAT_ROZBOR=0 všechno zavře', (await zacni(OFF)).code === 'vypnuto' && (await fetch(url('/api/rozbor/kus', OFF), { method: 'POST', body: jpeg })).status === 503 && (await fetch(url('/api/rozbor/vysledek', OFF), { method: 'POST', body: '{}' })).status === 503 && (await zeptej('x', velky, 'toxic', {}, OFF)).code === 'vypnuto');
const prvni = await zacni(CAP); const dalsi = await zacni(CAP);
ok('strop: druhý rozbor z jedné sítě ten den už ne', prvni.status === 200 && dalsi.status === 429 && dalsi.code === 'dnes_dost', [prvni, dalsi]);

// z obsahu nesmí nikde nic zůstat: ani v logu, ani ve složce s daty
await wait(400);
const vety = ['dorazíš', 'nestihnu', 'pohodě', 'Bára', 'Rušíš', 'čtvrtek', 'ráda', 'Spíš jo'];
const soubory = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? soubory(path.join(d, f.name)) : [fs.readFileSync(path.join(d, f.name), 'utf8')]));
const ulozeno = soubory(dir).join('\n');
ok('soukromí: v logu ani v datech není nic z chatu', vety.every((x) => !logs[PORT].includes(x) && !ulozeno.includes(x)) && /rozbor hotový za \d+ s, zpráv 20/.test(logs[PORT]) && /rozbor, otázka \(toxic\)/.test(logs[PORT]) && /rozbor, otázka \(vlastní\)/.test(logs[PORT]), logs[PORT].slice(-500));
console.log(bad ? `\nneshod ${bad}` : '\nneshod 0');
end(bad ? 1 : 0);
