// Zkratka nanečisto: vezme skutečný obsah finální zkratky (tools/zkratka.py) a provede ho akci po akci proti napodobenině serveru.
// Hlídá, že na iPhonu nezáleží, jak přesně která verze iOS zachází s chybějícím souborem nebo prázdným textem.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let bad = 0;
const ok = (name, cond, detail) => { if (!cond) bad += 1; console.log(`${cond ? 'ok   ' : 'CHYBA'} ${name}${cond ? '' : ` → ${JSON.stringify(detail)}`}`); };

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zkratka-'));
const read = (file) => JSON.parse(execFileSync('python3', ['-I', '-c', 'import plistlib,json,sys;print(json.dumps(plistlib.load(open(sys.argv[1],"rb"))))', file], { encoding: 'utf8', maxBuffer: 1 << 26 }));
const raw = path.join(tmp, 'blynkr.shortcut');
execFileSync('python3', ['-B', path.join(root, 'tools/zkratka.py'), '--unsigned', '--out', raw]);
const shortcut = read(raw);
const actions = shortcut.WFWorkflowActions.map((a) => ({ id: a.WFWorkflowActionIdentifier.replace('is.workflow.actions.', ''), p: a.WFWorkflowActionParameters }));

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

// ---------- iPhone nanečisto ----------
/** ios.missing: co vrátí soubor, který není ('nic' | 'prázdný text'). ios.logo / ios.save = false: ta akce selže a zkratka se zastaví. */
async function hold(files, ios = {}) {
  const values = new Map(); const out = { clipboard: null, vibrated: 0, notes: [], opened: null, error: null, host: null };
  let last = []; let skip = false; const blocks = [];
  const get = (token) => values.get((token?.Variable?.Value || token?.Value || token)?.OutputUUID) || [];
  const text = (t) => {
    if (typeof t === 'string') return t;
    const spots = Object.entries(t.Value.attachmentsByRange || {}).map(([k, v]) => [Number(k.match(/\d+/)[0]), v]).sort((a, b) => b[0] - a[0]);
    return spots.reduce((s, [at, v]) => s.slice(0, at) + (values.get(v.OutputUUID) || []).join('\n') + s.slice(at + 1), t.Value.string);
  };
  // Podmínky se chovají jako na skutečném jádru Zkratek (macOS 26): prázdný text JE hodnota, nic není.
  const test = (p) => (p.WFCondition === 100 ? get(p.WFInput).length > 0 : p.WFCondition === 99 ? get(p.WFInput).some((x) => String(x).includes(p.WFConditionalActionString)) : null);
  const run = {
    comment: () => last, nothing: () => [], takescreenshot: () => ['snímek'], 'image.resize': (p) => get(p.WFImage), 'image.convert': (p) => get(p.WFInput),
    'documentpicker.open': (p) => (files.has(p.WFGetFilePath) ? [files.get(p.WFGetFilePath)] : ios.missing === 'prázdný text' ? [''] : []),
    'detect.text': (p) => get(p.WFInput).map(String), gettext: (p) => [text(p.WFTextActionText)],
    async downloadurl(p) {
      const url = new URL(text(p.WFURL)); out.host = url.host;
      const headers = Object.fromEntries(p.WFHTTPHeaders.Value.WFDictionaryFieldValueItems.map((i) => [text(i.WFKey), text(i.WFValue)]));
      const body = await (await fetch(`http://127.0.0.1:${port}${url.pathname}`, { method: p.WFHTTPMethod, headers, body: get(p.WFRequestVariable)[0] })).text();
      try { return [JSON.parse(body)]; } catch { return [body]; }
    },
    getvalueforkey: (p) => { const v = get(p.WFInput)[0]?.[p.WFDictionaryKey]; return v === undefined || v === null ? [] : [String(v)]; },
    base64encode: (p) => { if (ios.logo === false) throw new Error('logo'); return [Buffer.from(get(p.WFInput)[0], 'base64')]; },
    setitemname: (p) => get(p.WFInput),
    setclipboard: (p) => { out.clipboard = get(p.WFInput).join('\n'); return []; }, vibrate: () => { out.vibrated += 1; return []; },
    notification: (p) => { out.notes.push([text(p.WFNotificationActionTitle), text(p.WFNotificationActionBody), get(p.WFInput)[0]?.subarray(1, 4).toString()]); return []; },
    openurl: (p) => { out.opened = get(p.WFInput)[0]; return []; },
    'documentpicker.save': (p) => { if (ios.save === false) throw new Error('uložení'); files.set(p.WFFileDestinationPath, get(p.WFInput)[0]); return []; },
  };
  /** Když / Jinak / Konec. Výsledek bloku je výstup poslední akce ve větvi, která proběhla. */
  const branch = (p) => {
    if (p.WFControlFlowMode === 0) {
      const block = { dead: skip, yes: !skip && test(p), result: [] };
      blocks.push(block);
      skip = block.dead || !block.yes;
    } else if (p.WFControlFlowMode === 1) {
      const block = blocks.at(-1);
      if (block.yes) block.result = last;
      skip = block.dead || block.yes;
    } else {
      const block = blocks.pop();
      if (!skip) block.result = last;
      skip = block.dead;
      last = block.result;
      if (!skip) values.set(p.UUID, last);
      return;
    }
    if (!skip) last = [];
  };
  try {
    for (const { id, p } of actions) {
      if (id === 'conditional') branch(p);
      else if (!skip) { last = await run[id](p); values.set(p.UUID, last); }
    }
  } catch (e) { out.error = e.message; }
  return out;
}

// ---------- jen akce, které umí každý iPhone s akčním tlačítkem ----------
const KNOWN = ['comment', 'takescreenshot', 'image.resize', 'image.convert', 'nothing', 'documentpicker.open', 'detect.text', 'conditional', 'gettext', 'downloadurl', 'getvalueforkey', 'setclipboard', 'vibrate', 'base64encode', 'setitemname', 'notification', 'openurl', 'documentpicker.save'];
ok('jen akce, které jsou ve Zkratkách nejpozději od iOS 14.5 (nic z iOS 26 a 27)', actions.every((a) => KNOWN.includes(a.id)), actions.map((a) => a.id).filter((x) => !KNOWN.includes(x)));
ok('přidat ji jde i na starším iOS', shortcut.WFWorkflowMinimumClientVersion === 900, shortcut.WFWorkflowMinimumClientVersion);
ok('na nic se neptá: žádné otázky při přidání ani výběr', shortcut.WFWorkflowImportQuestions.length === 0 && !actions.some((a) => /ask|choosefrom|alert/.test(a.id)));

// ---------- každá situace dopadne stejně, ať iOS vrátí za chybějící soubor nic, nebo prázdný text ----------
const ID = 'cislo_nove_zkratky_0000001'; const OLD = 'cislo_stare_zkratky_000001';
for (const missing of ['nic', 'prázdný text']) {
  const ios = { missing }; const L = (s) => `${s} (chybějící soubor = ${missing})`;
  let files = new Map(); answer = { id: ID, title: 'Zkopírováno · zbývají 4 zdarma', reply: 'v sedm klidně' };
  let o = await hold(files, ios);
  ok(L('nový člověk: odpověď ve schránce, zavibruje, jedno oznámení s logem'), o.clipboard === 'v sedm klidně' && o.vibrated === 1 && JSON.stringify(o.notes) === JSON.stringify([['Zkopírováno · zbývají 4 zdarma', 'v sedm klidně', 'PNG']]) && !o.opened && !o.error, o);
  ok(L('…volá výchozí adresu bez čísla a řekne si verzi 4'), o.host === 'rizzai-production.up.railway.app' && seen.at(-1).url === '/api/reply' && seen.at(-1).id === '' && seen.at(-1).version === '4', [o.host, seen.at(-1)]);
  ok(L('…číslo od serveru si uloží'), files.get('blynkr.txt') === ID && files.size === 1, [...files]);
  answer = { title: 'Zkopírováno · zbývají 3 zdarma', reply: 'jasně' }; o = await hold(files, ios);
  ok(L('další podržení: pošle svoje číslo'), o.clipboard === 'jasně' && seen.at(-1).id === ID && !o.error, [o, seen.at(-1)]);
  files = new Map([['codepsat.txt', OLD]]); o = await hold(files, ios);
  ok(L('výměna starší zkratky: pošle staré číslo zvlášť, vlastní ještě nemá'), o.clipboard === 'jasně' && seen.at(-1).id === '' && seen.at(-1).old === OLD, [o, seen.at(-1)]);
  answer = { id: OLD, title: 'ok', reply: 'jasně' }; await hold(files, ios); answer = { title: 'ok', reply: 'jasně' }; await hold(files, ios);
  ok(L('…server ho nechá uložit a od té doby je její vlastní'), files.get('blynkr.txt') === OLD && seen.at(-1).id === OLD, [[...files], seen.at(-1)]);
  files = new Map(); answer = { id: ID, title: 'ok', reply: 'jasně', server: 'https://blynkr.example' }; await hold(files, ios); o = await hold(files, ios);
  ok(L('nová adresa serveru: příště volá ji'), o.host === 'blynkr.example' && o.clipboard === 'jasně' && !o.error, o);
  answer = { title: 'Odpovědi zdarma došly', message: 'Pokračovat můžeš s předplatným.', url: 'https://blynkr.example/ucet' }; o = await hold(new Map(), ios);
  ok(L('chyba s odkazem: schránka zůstane, ukáže důvod a otevře stránku'), o.clipboard === null && o.vibrated === 0 && o.notes[0][1] === 'Pokračovat můžeš s předplatným.' && o.opened === 'https://blynkr.example/ucet', o);
  page = '<html>Application failed to respond</html>'; o = await hold(new Map(), ios); page = null;
  ok(L('server neběží: řekne to'), o.clipboard === null && o.notes.length === 1 && o.notes[0][0] === 'Odpověď se nepovedla', o);
}

// ---------- ozdoby ani ukládání nesmí připravit člověka o odpověď ----------
answer = { id: ID, title: 'Zkopírováno', reply: 'jasně' };
let o = await hold(new Map(), { logo: false });
ok('když iPhone nezvládne logo, odpověď už je ve schránce', o.clipboard === 'jasně' && o.vibrated === 1 && o.error === 'logo', o);
o = await hold(new Map(), { save: false });
ok('když nejde uložit číslo (vypnutý iCloud Drive), odpověď i oznámení přijdou', o.clipboard === 'jasně' && o.notes.length === 1 && o.error === 'uložení', o);

// ---------- podepsaný soubor na webu odpovídá nástroji (rozbalit ho umí jen macOS) ----------
if (process.platform === 'darwin') {
  const plain = (w) => { const ids = new Map(); return JSON.stringify([w.WFWorkflowActions, w.WFWorkflowIcon]).replace(/[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}/g, (m) => { if (!ids.has(m)) ids.set(m, `#${ids.size}`); return ids.get(m); }); };
  const signed = fs.readFileSync(path.join(root, 'public/blynkr.shortcut')); const at = (f) => path.join(tmp, f);
  const auth = path.join(tmp, 'auth.plist'); fs.writeFileSync(auth, signed.subarray(12, 12 + signed.readUInt32LE(8)));
  fs.writeFileSync(at('cert.der'), Buffer.from(execFileSync('python3', ['-I', '-c', 'import plistlib,sys;print(plistlib.load(open(sys.argv[1],"rb"))["SigningCertificateChain"][0].hex())', auth], { encoding: 'utf8' }).trim(), 'hex'));
  fs.writeFileSync(at('klic.pem'), execFileSync('openssl', ['x509', '-inform', 'der', '-in', at('cert.der'), '-pubkey', '-noout']));
  execFileSync('aea', ['decrypt', '-i', path.join(root, 'public/blynkr.shortcut'), '-o', at('z.aar'), '-sign-pub', at('klic.pem')]);
  execFileSync('aa', ['extract', '-i', at('z.aar'), '-d', tmp]);
  const sorted = (x) => JSON.parse(JSON.stringify(x), (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
  ok('public/blynkr.shortcut je z dnešního tools/zkratka.py (jinak ho vyrob znovu)', plain(sorted(read(at('Shortcut.wflow')))) === plain(sorted(shortcut)));
}

fs.rmSync(tmp, { recursive: true, force: true });
server.close();
console.log(bad ? `\n${bad} CHYB` : '\nVšechno v pořádku');
process.exit(bad ? 1 : 0);
