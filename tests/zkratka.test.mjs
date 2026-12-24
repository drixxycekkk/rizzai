// Zkratka nanečisto: vezme skutečný obsah zkratky (tools/zkratka.py) a provede ho krok po kroku proti napodobenině serveru.
// Hlídá, že na iPhonu nezáleží, jak přesně která verze iOS zachází s chybějícím souborem nebo prázdným textem, a že zkratku
// nezpomalí krok navíc před snímkem, před odesláním nebo před oznámením.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildShortcut, readPlist, stepsOf, hold as press } from './iphone.mjs';
import { phoneTime } from '../lib/stats.mjs';
import { phoneClock } from '../lib/znovu.mjs';

let bad = 0;
const ok = (name, cond, detail) => { if (!cond) bad += 1; console.log(`${cond ? 'ok   ' : 'CHYBA'} ${name}${cond ? '' : ` → ${JSON.stringify(detail)}`}`); };

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zkratka-'));
const shortcut = buildShortcut();
const actions = stepsOf(shortcut);

// ---------- napodobenina serveru ----------
let answer = {}; let page = null; const seen = [];
const server = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    seen.push({ id: req.headers['x-codepsat-id'] || '', old: req.headers['x-codepsat-stare-id'] || '', version: req.headers['x-codepsat-verze'], cas: req.headers['x-codepsat-cas'] || '', url: req.url, body: Buffer.concat(chunks).toString('utf8') });
    res.writeHead(page ? 502 : 200, { 'content-type': page ? 'text/html' : 'application/json' });
    res.end(page || JSON.stringify(answer));
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const send = async (url, options) => (await fetch(`http://127.0.0.1:${port}${url.pathname}${url.search}`, options)).text();
const hold = (files, ios = {}) => press({ steps: actions, files, send, ios });

// ---------- jen akce, které umí každý iPhone s akčním tlačítkem ----------
const KNOWN = ['comment', 'takescreenshot', 'image.resize', 'image.convert', 'nothing', 'documentpicker.open', 'detect.text', 'conditional', 'gettext', 'downloadurl', 'getvalueforkey', 'setclipboard', 'vibrate', 'base64encode', 'setitemname', 'notification', 'openurl', 'documentpicker.save'];
ok('jen akce, které jsou ve Zkratkách nejpozději od iOS 14.5 (nic z iOS 26 a 27)', actions.every((a) => KNOWN.includes(a.id)), actions.map((a) => a.id).filter((x) => !KNOWN.includes(x)));
ok('přidat ji jde i na starším iOS', shortcut.WFWorkflowMinimumClientVersion === 900, shortcut.WFWorkflowMinimumClientVersion);
ok('na nic se neptá: žádné otázky při přidání ani výběr', shortcut.WFWorkflowImportQuestions.length === 0 && !actions.some((a) => /ask|choosefrom|alert/.test(a.id)));

// ---------- snímek ----------
const one = (id) => actions.find((a) => a.id === id)?.p;
const from = (v) => v?.Value?.OutputUUID;
const dateFmt = (a) => a?.id === 'gettext' && a.p.WFTextActionText?.Value?.attachmentsByRange?.['{0, 1}']?.Type === 'CurrentDate'
  && a.p.WFTextActionText.Value.attachmentsByRange['{0, 1}'].Aggrandizements?.[0]?.WFDateFormat;
ok('před snímkem je jen zapsání času, kontrola okna blynkr-znovu.txt, pak snímek a druhý čas; poznámka je na konci', dateFmt(actions[0]) === 'A'
  && actions[1].id === 'gettext' && actions[3].p.WFGetFilePath === 'blynkr-znovu.txt' && actions[6].id === 'conditional'
  && actions[7].id === 'takescreenshot' && dateFmt(actions[8]) === 'A' && actions.at(-1).id === 'comment', actions.slice(0, 13).map((a) => a.id));
ok('jediný převod na JPEG (kvalita 0,3, bez metadat) bez změny velikosti a do požadavku jde If Result (snímek nebo „znovu“)', !actions.some((a) => a.id === 'image.resize')
  && from(one('image.convert').WFInput) === one('takescreenshot').UUID && one('image.convert').WFImageFormat === 'JPEG'
  && one('image.convert').WFImageCompressionQuality === 0.3 && one('image.convert').WFImagePreserveMetadata === false
  && from(one('downloadurl').WFRequestVariable) === actions[12].p.UUID && one('downloadurl').WFRequestVariable?.Value?.OutputName === 'If Result', [one('image.convert'), one('downloadurl').WFRequestVariable]);
const casItem = one('downloadurl').WFHTTPHeaders.Value.WFDictionaryFieldValueItems.find((i) => i.WFKey?.Value?.string === 'X-Codepsat-Cas');
ok('hlavička X-Codepsat-Cas bere časy před a po snímku, čas před odesláním a pásmo', (() => {
  const spots = casItem?.WFValue?.Value?.attachmentsByRange || {};
  return casItem?.WFValue?.Value?.string === '\ufffc \ufffc \ufffc \ufffc'
    && spots['{0, 1}']?.OutputUUID === actions[0].p.UUID
    && spots['{2, 1}']?.OutputUUID === actions[8].p.UUID
    && spots['{4, 1}']?.Type === 'CurrentDate' && spots['{4, 1}']?.Aggrandizements?.[0]?.WFDateFormat === 'A'
    && spots['{6, 1}']?.Type === 'CurrentDate' && spots['{6, 1}']?.Aggrandizements?.[0]?.WFDateFormat === 'xxx';
})(), casItem);
const home = (file) => fs.readFileSync(path.join(root, file), 'utf8').match(/(?:DEFAULT_URL|SHORTCUT_HOME) = '([^']+)'/)?.[1];
ok('výchozí adresa ve zkratce a na serveru je stejná', home('tools/zkratka.py') && home('tools/zkratka.py') === home('server.mjs'), [home('tools/zkratka.py'), home('server.mjs')]);

// ---------- každá situace dopadne stejně, ať iOS vrátí za chybějící soubor nic, nebo prázdný text ----------
const ID = 'cislo_nove_zkratky_0000001'; const OLD = 'cislo_stare_zkratky_000001';
const HOST = 'rizzai-production.up.railway.app';
const CARD = `https://${HOST}/api/reply#${ID}`; // vizitka, jakou posílá server
for (const missing of ['nic', 'prázdný text']) {
  const ios = { missing }; const L = (s) => `${s} (chybějící soubor = ${missing})`;
  let files = new Map(); answer = { id: CARD, title: 'Zkopírováno · zbývají 4 zdarma', reply: 'v sedm klidně' };
  let o = await hold(files, ios);
  ok(L('nový člověk: odpověď ve schránce, zavibruje, jedno oznámení s logem'), o.clipboard === 'v sedm klidně' && o.vibrated === 1 && JSON.stringify(o.notes) === JSON.stringify([['Zkopírováno · zbývají 4 zdarma', 'v sedm klidně', 'PNG']]) && !o.opened && !o.error, o);
  ok(L('…volá výchozí adresu bez čísla, řekne si verzi 5 a pošle platné časy'), o.host === HOST && seen.at(-1).url === '/api/reply' && seen.at(-1).id === '' && seen.at(-1).version === '5' && Boolean(phoneTime(seen.at(-1).cas)), [o.host, seen.at(-1)]);
  ok(L('…vizitku od serveru si uloží'), files.get('blynkr.txt') === CARD && files.size === 1, [...files]);
  answer = { title: 'Zkopírováno · zbývají 3 zdarma', reply: 'jasně' }; o = await hold(files, ios);
  ok(L('další podržení: pošle vizitku se svým číslem, v adrese číslo není'), o.clipboard === 'jasně' && o.host === HOST && seen.at(-1).id === CARD && seen.at(-1).url === '/api/reply' && !o.error, [o, seen.at(-1)]);
  ok(L('…a před odesláním čte jen okno znovu a vizitku'), JSON.stringify(o.read) === '["blynkr-znovu.txt","blynkr.txt"]', o.read);
  files = new Map([['blynkr.txt', ID]]); o = await hold(files, ios);
  ok(L('výměna za verzi 4: samotné číslo platí dál a volá se výchozí adresa'), o.clipboard === 'jasně' && o.host === HOST && seen.at(-1).url === '/api/reply' && seen.at(-1).id === ID, [o, seen.at(-1)]);
  files = new Map([['codepsat.txt', OLD]]); o = await hold(files, ios);
  ok(L('výměna starší zkratky: pošle staré číslo zvlášť, vlastní ještě nemá'), o.clipboard === 'jasně' && seen.at(-1).id === '' && seen.at(-1).old === OLD, [o, seen.at(-1)]);
  answer = { id: `https://${HOST}/api/reply#${OLD}`, title: 'ok', reply: 'jasně' }; await hold(files, ios); answer = { title: 'ok', reply: 'jasně' }; o = await hold(files, ios);
  ok(L('…server ho nechá uložit a od té doby je její vlastní'), seen.at(-1).id === `https://${HOST}/api/reply#${OLD}` && seen.at(-1).old === '' && JSON.stringify(o.read) === '["blynkr-znovu.txt","blynkr.txt"]', [[...files], seen.at(-1)]);
  files = new Map([['blynkr.txt', CARD]]); answer = { id: `https://blynkr.example/api/reply#${ID}`, title: 'ok', reply: 'jasně' }; await hold(files, ios); answer = { title: 'ok', reply: 'jasně' }; o = await hold(files, ios);
  ok(L('stěhování: nová adresa přijde ve vizitce a příště volá ji'), o.host === 'blynkr.example' && seen.at(-1).id === `https://blynkr.example/api/reply#${ID}` && o.clipboard === 'jasně' && !o.error, o);
  answer = { title: 'Odpovědi zdarma došly', message: 'Pokračovat můžeš s předplatným.', url: 'https://blynkr.example/ucet' }; o = await hold(new Map(), ios);
  ok(L('chyba s odkazem: schránka zůstane, ukáže důvod a otevře stránku'), o.clipboard === null && o.vibrated === 0 && JSON.stringify(o.notes) === JSON.stringify([['Odpovědi zdarma došly', 'Pokračovat můžeš s předplatným.', 'PNG']]) && o.opened === 'https://blynkr.example/ucet', o);
  page = '<html>Application failed to respond</html>'; o = await hold(new Map(), ios); page = null;
  ok(L('server neběží: řekne to'), o.clipboard === null && o.notes.length === 1 && o.notes[0][0] === 'Odpověď se nepovedla' && !o.vibrated, o);
}

// ---------- rychlost: co člověk čeká mezi odpovědí serveru a oznámením ----------
answer = { title: 'Zkopírováno', reply: 'jasně' };
const ticks = [10000, 10035, 10080];
let o = await hold(new Map([['blynkr.txt', CARD]]), { clock: () => ticks.shift(), zone: '+01:00' });
const at = (id) => o.done.indexOf(id);
ok('hlavička X-Codepsat-Cas pošle všechny tři časy a pásmo v přesném tvaru', seen.at(-1).cas === '10000 10035 10080 +01:00' && JSON.stringify(phoneTime(seen.at(-1).cas)) === '{"cekani":35,"telefon":45,"cekalo":false}', seen.at(-1));
ok('pořadí: schránka, oznámení, a teprve pak vibrace (Zkratky na její konec čekají)', at('downloadurl') < at('setclipboard') && at('setclipboard') < at('notification') && at('notification') < at('vibrate'), o.done);
ok('na běžné cestě se nic neukládá ani neotvírá a do oznámení proběhne nejvýš 36 kroků', at('notification') + 1 <= 36 && at('documentpicker.save') < 0 && at('openurl') < 0, [at('notification') + 1, o.done]);
// Od odpovědi serveru po oznámení smí být jen drobné kroky. Na Macu M4 trvá každý pod půl milisekundy.
const LIGHT = ['getvalueforkey', 'conditional', 'setclipboard', 'gettext', 'base64encode', 'setitemname'];
ok('…a mezi odpovědí serveru a oznámením jsou jen drobné kroky, žádný soubor, síť ani vibrace', o.done.slice(at('downloadurl') + 1, at('notification')).every((x) => LIGHT.includes(x)), o.done.slice(at('downloadurl') + 1, at('notification')));

// ---------- okno again: uložení až za vibrací, v okně se nefotí a pošle se „znovu“ ----------
{
  const files = new Map([['blynkr.txt', CARD]]);
  const t0 = Date.UTC(2026, 3, 10, 12, 0, 0); // 13:00:00 v +01:00
  answer = { title: 'Zkopírováno', reply: 'prvni', again: '<10130000> <10130001> <10130002>' };
  const a1 = await hold(files, { now: t0, zone: '+01:00' });
  ok('again se uloží do blynkr-znovu.txt až za oznámením a vibrací', files.get('blynkr-znovu.txt') === answer.again
    && a1.done.indexOf('vibrate') < a1.done.indexOf('documentpicker.save') && seen.at(-1).body === 'snímek', [a1.done, [...files]]);
  answer = { title: 'Jiná odpověď', reply: 'druha', again: '-' };
  const a2 = await hold(files, { now: t0 + 2000, zone: '+01:00' });
  ok('v okně se nefotí, tělo je „znovu“ a hlavička má druhé číslo prázdné', !a2.done.includes('takescreenshot') && seen.at(-1).body === 'znovu'
    && phoneTime(seen.at(-1).cas) === null && Boolean(phoneClock(seen.at(-1).cas)) && files.get('blynkr-znovu.txt') === '-', [a2.done, seen.at(-1), [...files]]);
  answer = { title: 'Zkopírováno', reply: 'treti' };
  const a3 = await hold(files, { now: t0 + 2000, zone: '+01:00' });
  ok('po again: "-" další podržení zase fotí', a3.done.includes('takescreenshot') && seen.at(-1).body === 'snímek', [a3.done, seen.at(-1)]);
}
answer = { reply: 'jasně' }; o = await hold(new Map([['blynkr.txt', CARD]]));
ok('odpověď bez nadpisu: zkopíruje se potichu, jen zavibruje', o.clipboard === 'jasně' && !o.notes.length && o.vibrated === 1 && !o.error, o);

// ---------- ozdoby ani ukládání nesmí připravit člověka o odpověď ----------
answer = { id: CARD, title: 'Zkopírováno', reply: 'jasně' };
o = await hold(new Map(), { logo: false });
ok('když iPhone nezvládne logo, odpověď už je ve schránce', o.clipboard === 'jasně' && o.error === 'logo', o);
// Kdo má oznámení pro Zkratky vypnutá, tomu se zkratka na oznámení zastaví. Do té doby musí být hotové všechno důležité.
{
  const files = new Map(); answer = { id: CARD, title: 'Zkopírováno', reply: 'jasně', url: 'https://blynkr.example/ucet' };
  o = await hold(files, { notes: false });
  ok('vypnutá oznámení: odpověď je ve schránce, vizitka uložená a odkaz otevřený', o.clipboard === 'jasně' && files.get('blynkr.txt') === CARD && o.opened === 'https://blynkr.example/ucet' && o.error === 'oznámení', [o, [...files]]);
  ok('…v pořadí schránka, vizitka, odkaz, oznámení', ['setclipboard', 'documentpicker.save', 'openurl', 'notification'].every((id, i, all) => at(id) > (i ? at(all[i - 1]) : at('downloadurl')) || (id === 'notification' && at(id) < 0)), o.done);
  answer = { title: 'Zkopírováno', reply: 'jasně' }; await hold(files, { notes: false });
  ok('…a příště už se hlásí svým číslem (jinak by byl pokaždé nový člověk a psalo by se mu pořád zdarma)', seen.at(-1).id === CARD, seen.at(-1));
  answer = { title: 'Odpovědi zdarma došly', message: 'Pokračovat můžeš s předplatným.', url: 'https://blynkr.example/ucet' }; o = await hold(files, { notes: false });
  ok('…a když dojdou odpovědi zdarma, stránka s předplatným se otevře', o.opened === 'https://blynkr.example/ucet' && o.clipboard === null && o.error === 'oznámení', o);
}
answer = { id: CARD, title: 'Zkopírováno', reply: 'jasně' };
o = await hold(new Map(), { save: false });
ok('když nejde uložit vizitka (vypnutý iCloud Drive), odpověď už je ve schránce', o.clipboard === 'jasně' && o.error === 'uložení', o);

// ---------- podepsaný soubor na webu odpovídá nástroji (rozbalit ho umí jen macOS) ----------
if (process.platform === 'darwin') {
  const plain = (w) => { const ids = new Map(); return JSON.stringify([w.WFWorkflowActions, w.WFWorkflowIcon]).replace(/[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}/g, (m) => { if (!ids.has(m)) ids.set(m, `#${ids.size}`); return ids.get(m); }); };
  const signed = fs.readFileSync(path.join(root, 'public/blynkr.shortcut')); const file = (f) => path.join(tmp, f);
  const auth = path.join(tmp, 'auth.plist'); fs.writeFileSync(auth, signed.subarray(12, 12 + signed.readUInt32LE(8)));
  fs.writeFileSync(file('cert.der'), Buffer.from(execFileSync('python3', ['-I', '-c', 'import plistlib,sys;print(plistlib.load(open(sys.argv[1],"rb"))["SigningCertificateChain"][0].hex())', auth], { encoding: 'utf8' }).trim(), 'hex'));
  fs.writeFileSync(file('klic.pem'), execFileSync('openssl', ['x509', '-inform', 'der', '-in', file('cert.der'), '-pubkey', '-noout']));
  execFileSync('aea', ['decrypt', '-i', path.join(root, 'public/blynkr.shortcut'), '-o', file('z.aar'), '-sign-pub', file('klic.pem')]);
  execFileSync('aa', ['extract', '-i', file('z.aar'), '-d', tmp]);
  const sorted = (x) => JSON.parse(JSON.stringify(x), (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
  ok('public/blynkr.shortcut je z dnešního tools/zkratka.py (jinak ho vyrob znovu)', plain(sorted(readPlist(file('Shortcut.wflow')))) === plain(sorted(shortcut)));
}

fs.rmSync(tmp, { recursive: true, force: true });
server.close();
console.log(bad ? `\n${bad} CHYB` : '\nVšechno v pořádku');
process.exit(bad ? 1 : 0);
