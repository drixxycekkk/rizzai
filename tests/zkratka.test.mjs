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

let bad = 0;
const ok = (name, cond, detail) => { if (!cond) bad += 1; console.log(`${cond ? 'ok   ' : 'CHYBA'} ${name}${cond ? '' : ` → ${JSON.stringify(detail)}`}`); };

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zkratka-'));
const shortcut = buildShortcut();
const actions = stepsOf(shortcut);

// ---------- napodobenina serveru ----------
let answer = {}; let page = null; const seen = [];
const server = http.createServer((req, res) => {
  req.resume();
  req.on('end', () => {
    seen.push({ id: req.headers['x-codepsat-id'] || '', old: req.headers['x-codepsat-stare-id'] || '', version: req.headers['x-codepsat-verze'], url: req.url });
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
ok('snímek je úplně první krok, nic ho nezdrží', actions[0].id === 'takescreenshot', actions[0].id);
ok('nejdřív JPEG, pak zmenšení a odešle se to zmenšené (obráceně by se dvakrát ukládalo velké PNG)', from(one('image.convert').WFInput) === one('takescreenshot').UUID && one('image.convert').WFImageFormat === 'JPEG'
  && from(one('image.resize').WFImage) === one('image.convert').UUID && one('image.resize').WFImageResizeWidth === '800' && from(one('downloadurl').WFRequestVariable) === one('image.resize').UUID, [one('image.convert'), one('image.resize')]);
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
  ok(L('…volá výchozí adresu bez čísla a řekne si verzi 5'), o.host === HOST && seen.at(-1).url === '/api/reply' && seen.at(-1).id === '' && seen.at(-1).version === '5', [o.host, seen.at(-1)]);
  ok(L('…vizitku od serveru si uloží'), files.get('blynkr.txt') === CARD && files.size === 1, [...files]);
  answer = { title: 'Zkopírováno · zbývají 3 zdarma', reply: 'jasně' }; o = await hold(files, ios);
  ok(L('další podržení: pošle vizitku se svým číslem, v adrese číslo není'), o.clipboard === 'jasně' && o.host === HOST && seen.at(-1).id === CARD && seen.at(-1).url === '/api/reply' && !o.error, [o, seen.at(-1)]);
  ok(L('…a před odesláním čte jediný soubor'), JSON.stringify(o.read) === '["blynkr.txt"]', o.read);
  files = new Map([['blynkr.txt', ID]]); o = await hold(files, ios);
  ok(L('výměna za verzi 4: samotné číslo platí dál a volá se výchozí adresa'), o.clipboard === 'jasně' && o.host === HOST && seen.at(-1).url === '/api/reply' && seen.at(-1).id === ID, [o, seen.at(-1)]);
  files = new Map([['codepsat.txt', OLD]]); o = await hold(files, ios);
  ok(L('výměna starší zkratky: pošle staré číslo zvlášť, vlastní ještě nemá'), o.clipboard === 'jasně' && seen.at(-1).id === '' && seen.at(-1).old === OLD, [o, seen.at(-1)]);
  answer = { id: `https://${HOST}/api/reply#${OLD}`, title: 'ok', reply: 'jasně' }; await hold(files, ios); answer = { title: 'ok', reply: 'jasně' }; o = await hold(files, ios);
  ok(L('…server ho nechá uložit a od té doby je její vlastní'), seen.at(-1).id === `https://${HOST}/api/reply#${OLD}` && seen.at(-1).old === '' && JSON.stringify(o.read) === '["blynkr.txt"]', [[...files], seen.at(-1)]);
  files = new Map([['blynkr.txt', CARD]]); answer = { id: `https://blynkr.example/api/reply#${ID}`, title: 'ok', reply: 'jasně' }; await hold(files, ios); answer = { title: 'ok', reply: 'jasně' }; o = await hold(files, ios);
  ok(L('stěhování: nová adresa přijde ve vizitce a příště volá ji'), o.host === 'blynkr.example' && seen.at(-1).id === `https://blynkr.example/api/reply#${ID}` && o.clipboard === 'jasně' && !o.error, o);
  answer = { title: 'Odpovědi zdarma došly', message: 'Pokračovat můžeš s předplatným.', url: 'https://blynkr.example/ucet' }; o = await hold(new Map(), ios);
  ok(L('chyba s odkazem: schránka zůstane, ukáže důvod a otevře stránku'), o.clipboard === null && o.vibrated === 0 && JSON.stringify(o.notes) === JSON.stringify([['Odpovědi zdarma došly', 'Pokračovat můžeš s předplatným.', 'PNG']]) && o.opened === 'https://blynkr.example/ucet', o);
  page = '<html>Application failed to respond</html>'; o = await hold(new Map(), ios); page = null;
  ok(L('server neběží: řekne to'), o.clipboard === null && o.notes.length === 1 && o.notes[0][0] === 'Odpověď se nepovedla' && !o.vibrated, o);
}

// ---------- rychlost: co člověk čeká mezi odpovědí serveru a oznámením ----------
answer = { title: 'Zkopírováno', reply: 'jasně' };
let o = await hold(new Map([['blynkr.txt', CARD]]));
const at = (id) => o.done.indexOf(id);
ok('pořadí: schránka, oznámení, a teprve pak vibrace (Zkratky na její konec čekají)', at('downloadurl') < at('setclipboard') && at('setclipboard') < at('notification') && at('notification') < at('vibrate'), o.done);
ok('na běžné cestě se nic neukládá ani neotvírá a do oznámení proběhne nejvýš 28 kroků (verze 4 jich měla 35)', at('notification') + 1 <= 28 && at('documentpicker.save') < 0 && at('openurl') < 0, [at('notification') + 1, o.done]);
// Od odpovědi serveru po oznámení smí být jen drobné kroky. Na Macu M4 trvá každý pod půl milisekundy.
const LIGHT = ['getvalueforkey', 'conditional', 'setclipboard', 'gettext', 'base64encode', 'setitemname'];
ok('…a mezi odpovědí serveru a oznámením jsou jen drobné kroky, žádný soubor, síť ani vibrace', o.done.slice(at('downloadurl') + 1, at('notification')).every((x) => LIGHT.includes(x)), o.done.slice(at('downloadurl') + 1, at('notification')));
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
