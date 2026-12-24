// iPhone nanečisto: vezme skutečný obsah zkratky (tools/zkratka.py) a provede ho krok po kroku.
// Používají ho testy zkratky (proti napodobenině serveru) i testy serveru (proti skutečnému serveru).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/** Zkratka ze souboru (plist) jako objekt. */
export const readPlist = (file) => JSON.parse(execFileSync('python3', ['-I', '-c', 'import plistlib,json,sys;print(json.dumps(plistlib.load(open(sys.argv[1],"rb"))))', file], { encoding: 'utf8', maxBuffer: 1 << 26 }));

/** Zkratka, jakou dnes vyrobí tools/zkratka.py. */
export function buildShortcut() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zkratka-'));
  try {
    const raw = path.join(tmp, 'blynkr.shortcut');
    execFileSync('python3', ['-B', path.join(root, 'tools/zkratka.py'), '--unsigned', '--out', raw]);
    return readPlist(raw);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
export const stepsOf = (shortcut) => shortcut.WFWorkflowActions.map((a) => ({ id: a.WFWorkflowActionIdentifier.replace('is.workflow.actions.', ''), p: a.WFWorkflowActionParameters }));

/**
 * Jedno podržení tlačítka.
 *   steps  kroky zkratky (stepsOf)
 *   files  Map: složka Zkratky v telefonu
 *   send   (adresa, { method, headers, body }) → text odpovědi serveru
 *   shot   co je na obrazovce
 *   ios    missing: co vrátí soubor, který není ('nic' | 'prázdný text'); logo / save / notes = false: ten krok selže a zkratka se zastaví
 * Vrátí, co člověk uvidí, a v done kroky v pořadí, v jakém proběhly.
 */
export async function hold({ steps, files, send, shot = 'snímek', ios = {} }) {
  const values = new Map();
  const out = { clipboard: null, vibrated: 0, notes: [], opened: null, error: null, host: null, read: [], done: [] };
  let last = []; let skip = false; const blocks = [];
  const get = (token) => values.get((token?.Variable?.Value || token?.Value || token)?.OutputUUID) || [];
  const parseZone = (z) => {
    if (z === 'Z') return 0;
    const m = String(z || '').match(/^([+-])(\d\d):(\d\d)$/);
    return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : -new Date().getTimezoneOffset();
  };
  const offsetMin = () => (typeof ios.offset === 'number' ? ios.offset : ios.zone ? parseZone(ios.zone) : -new Date().getTimezoneOffset());
  const localDate = () => {
    const ms = typeof ios.now === 'function' ? Number(ios.now()) : ios.now !== undefined ? Number(ios.now) : Date.now();
    return new Date(ms + offsetMin() * 60_000);
  };
  const clockNow = () => {
    if (ios.clock) return String(ios.clock());
    const d = localDate();
    return String(((d.getUTCHours() * 60 + d.getUTCMinutes()) * 60 + d.getUTCSeconds()) * 1000 + d.getUTCMilliseconds());
  };
  const zoneNow = () => {
    if (ios.zone) return String(ios.zone);
    const off = offsetMin();
    const abs = Math.abs(off);
    return `${off >= 0 ? '+' : '-'}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
  };
  const ddHHmmss = () => {
    const d = localDate();
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
  };
  const spotValue = (v) => {
    if (v.Type === 'CurrentDate') {
      const fmt = v.Aggrandizements?.find((a) => a.Type === 'WFDateFormatVariableAggrandizement')?.WFDateFormat;
      if (fmt === 'A') return clockNow();
      if (fmt === 'xxx') return zoneNow();
      if (fmt === 'ddHHmmss') return ddHHmmss();
    }
    return (values.get(v.OutputUUID) || []).join('\n');
  };
  const text = (t) => {
    if (typeof t !== 'object' || !t) return String(t ?? '');
    const spots = Object.entries(t.Value.attachmentsByRange || {}).map(([k, v]) => [Number(k.match(/\d+/)[0]), v]).sort((a, b) => b[0] - a[0]);
    return spots.reduce((s, [at, v]) => s.slice(0, at) + spotValue(v) + s.slice(at + 1), t.Value.string);
  };
  // Podmínky se chovají jako na skutečném jádru Zkratek (macOS 26): prázdný text JE hodnota, nic není, a přeskočený krok je nic.
  const has = (p) => { const needle = text(p.WFConditionalActionString); return get(p.WFInput).some((x) => String(x).includes(needle)); };
  const test = (p) => ({ 100: () => get(p.WFInput).length > 0, 101: () => get(p.WFInput).length === 0, 99: () => has(p), 999: () => !has(p) })[p.WFCondition]();
  const run = {
    comment: () => last, nothing: () => [], takescreenshot: () => [shot], 'image.resize': (p) => get(p.WFImage), 'image.convert': (p) => get(p.WFInput),
    'documentpicker.open': (p) => { out.read.push(p.WFGetFilePath); return files.has(p.WFGetFilePath) ? [files.get(p.WFGetFilePath)] : ios.missing === 'prázdný text' ? [''] : []; },
    'detect.text': (p) => get(p.WFInput).map(String), gettext: (p) => [text(p.WFTextActionText)],
    async downloadurl(p) {
      const url = new URL(text(p.WFURL)); out.host = url.host;
      const headers = Object.fromEntries(p.WFHTTPHeaders.Value.WFDictionaryFieldValueItems.map((i) => [text(i.WFKey), text(i.WFValue)]));
      const body = await send(url, { method: p.WFHTTPMethod, headers, body: get(p.WFRequestVariable)[0] });
      try { return [JSON.parse(body)]; } catch { return [body]; }
    },
    getvalueforkey: (p) => { const v = get(p.WFInput)[0]?.[p.WFDictionaryKey]; return v === undefined || v === null ? [] : [String(v)]; },
    base64encode: (p) => { if (ios.logo === false) throw new Error('logo'); return [Buffer.from(get(p.WFInput)[0], 'base64')]; },
    setitemname: (p) => get(p.WFInput),
    setclipboard: (p) => { out.clipboard = get(p.WFInput).join('\n'); return []; }, vibrate: () => { out.vibrated += 1; return []; },
    notification: (p) => { if (ios.notes === false) throw new Error('oznámení'); out.notes.push([text(p.WFNotificationActionTitle), text(p.WFNotificationActionBody), get(p.WFInput)[0]?.subarray(1, 4).toString()]); return []; },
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
    for (const { id, p } of steps) {
      const ran = !skip;
      if (id === 'conditional') branch(p);
      else if (ran) { last = await run[id](p); values.set(p.UUID, last); }
      if (ran || !skip) out.done.push(id);
    }
  } catch (e) { out.error = e.message; }
  return out;
}
