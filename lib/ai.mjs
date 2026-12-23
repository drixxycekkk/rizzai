// Napojení na Claude API. Zadání a tvar odpovědí jsou v lib/prompt.mjs.
// Bez přihlášení ke Claude API server běží dál, jen místo odpovědi vrací vysvětlení.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { REPLY, REPLY_MINE, REPLY_TEXT, textTurns, mineTurns, tryTask, tryTurns, READ, STYLE, replyRequest, requestParts, readRequest, styleRequest, whomOf, laterShape } from './prompt.mjs';
import { fit, uncommit, polite, keepDraft, langOf } from './fit.mjs';
import { ownMessages, usualMax, isFormal } from './habits.mjs';
import { spiceFor, usedIn, calm, formalSpice, hasLaugh, hasFace } from './spice.mjs';
import { flawOf, fixNote } from './check.mjs';
import { SCENES, sceneOf } from '../public/ukazky.js';
import { similarity, newSince, sidesOk } from './learning.mjs';

export class AIError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function hasCredentials() {
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return true;
  // Profil z `ant auth login`. Soubor nečteme, jen zjistíme, že existuje.
  const dir = process.env.ANTHROPIC_CONFIG_DIR || path.join(os.homedir(), '.config', 'anthropic');
  try { return fs.readdirSync(path.join(dir, 'credentials')).length > 0; } catch { return false; }
}

/** Úklid odpovědi: jeden řádek, bez uvozovek kolem. */
export function tidyReply(text) {
  let out = String(text ?? '').replace(/\s+/g, ' ').trim();
  const q = out.match(/^(["„“”'‚‘])(.*)(["“”'‘’])$/);
  if (q) out = q[2].trim();
  return out;
}

/** Úklid e-mailu: řádky zůstanou, jen bez přebytečných mezer. */
export const tidyMail = (text) => String(text ?? '').replace(/\r/g, '').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();

/**
 * Konec chatu, jak ho model opíše při čtení snímku: řádek na bublinu, na začátku strana. „L: jdeš zítra?“, „P: jo“.
 * J = zpráva uživatele v appce, která má všechno vlevo. Řádek bez značky patří k bublině nad ním.
 */
function fromLines(text) {
  const out = [];
  for (const line of String(text).split(/\r?\n|\\n/)) {
    const m = line.match(/^\s*([LPJ])\s*:\s*(.*)$/i);
    if (m) out.push({ side: /p/i.test(m[1]) ? 'vpravo' : 'vlevo', from: /l/i.test(m[1]) ? 'them' : 'me', text: m[2] });
    else if (out.length) out.at(-1).text += ` ${line.trim()}`;
    else out.push({ side: 'vlevo', from: 'them', text: line });
  }
  return out;
}

/**
 * Zprávy z modelu (seznam, nebo řádky z odpovědi): jen ty s textem, každá na jednom řádku.
 * Kdo psal, rozhoduje strana bubliny (vpravo = uživatel), ne odhad modelu podle obsahu: ten si je občas pletl.
 * Jen když je všechno vlevo (Snapchat, Discord, skupiny s jmény), platí, co určil model.
 */
export function tidyMessages(list, max = 40) {
  const all = typeof list === 'string' ? fromLines(list) : Array.isArray(list) ? list : [];
  const bySide = all.some((m) => String(m?.side).toLowerCase() === 'vpravo');
  return all
    .map((m) => {
      const side = String(m?.side).toLowerCase();
      const me = bySide && ['vlevo', 'vpravo'].includes(side) ? side === 'vpravo' : String(m?.from).toLowerCase() === 'me';
      return { from: me ? 'me' : 'them', text: String(m?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 1000) };
    })
    .filter((m) => m.text)
    .slice(-max);
}

/**
 * Poslední zprávy z rychlého čtení. Model k nim občas na konec přidal starší zprávu shora. Vypadalo to pak, že naposled psal
 * uživatel, a místo odpovědi přišla jeho „další zpráva“ mimo téma. Rozhoduje proto i strana nejspodnější bubliny (dole).
 */
export function lastOf(data, max = 5) {
  const list = typeof data.last === 'string' ? fromLines(data.last) : [...(data.last || [])];
  const mine = (m) => String(m?.side).toLowerCase() === 'vpravo';
  if (String(data.dole).toLowerCase() === 'vlevo' && !list.every(mine)) while (mine(list.at(-1))) list.unshift(list.pop());
  return tidyMessages(list, max);
}

/**
 * Odpověď z rozepsaného JSON, jakmile je celé pole reply (je skoro na konci). Nemusí se tak čekat, než model dopíše zbytek.
 * null = ještě není hotová, nebo na snímku není chat a je potřeba i to, co přijde po ní.
 */
export function earlyReply(text) {
  const m = text.match(/"reply"\s*:\s*"(?:[^"\\]|\\.)*"/); // uvozovky uvnitř zpráv jsou v JSON jako \", takže se to nesplete
  if (!m) return null;
  try {
    const data = JSON.parse(`${text.slice(0, m.index + m[0].length)}}`);
    return data.reply.trim() && String(data.kind).toLowerCase() !== 'jine' ? { problem: '', ...data } : null;
  } catch { return null; }
}

const TRY_SLOW = Number(process.env.CODEPSAT_SLOW) || 1800; // vyzkoušení na webu: po kolika ms bez textu nastoupí záloha

/** Jazyk jedné zprávy z vyzkoušení. Jen aby se němčině a angličtině neubíraly přehlásky jako češtině bez háčků. */
const tryLang = (t) => (/\b(?:ich|und|nicht|mir|ist|bin)\b/i.test(t) ? 'de' : /\b(?:the|you|i'?m|and|just|not)\b/i.test(t) ? 'en' : 'cs');

const WAIT = Number(process.env.CODEPSAT_WAIT) || 4500; // jak dlouho nejvýš čekat na odpověď s rozmyšlením (ms)

// Model píše pole vždycky ve stejném pořadí (viz REPLY v lib/prompt.mjs). Co už má hotové, se pozná podle názvu pole, které následuje.
// Uvozovky uvnitř zpráv jsou v JSON jako \", takže se to s textem z chatu nesplete.
const KIND_READ = /,\s*"(?:dole|last)"\s*:/; // co na snímku je a jestli je to chat někoho jiného
const CHAT_READ = /,\s*"podvod"\s*:/; // zprávy a text v poli pro psaní
const WHO_READ = /,\s*"situace"\s*:/; // kdo psal poslední a komu se píše
const ALL_READ = /,\s*"reply"\s*:/; // celý rozbor
/** Co už model přečetl, jakmile došel k danému poli. Jinak null. */
function readTo(text, mark) {
  const m = text.match(mark);
  if (!m) return null;
  try { const a = JSON.parse(`${text.slice(0, m.index)}}`); return { ...a, last: lastOf(a) }; } catch { return null; }
}

/** Když poslední zprávu v chatu napsal sám uživatel, vrátí z rozepsané odpovědi přečtené zprávy. Jinak null. */
export function lastIsMine(text) {
  const a = readTo(text, WHO_READ);
  if (!a || a.kind === 'email' || a.last.at(-1)?.from !== 'me') return null; // u e-mailu není druhé kolo potřeba
  return { last: a.last, lang: langOf(a.lang), vztah: a.vztah, rozepsano: a.rozepsano, pauza: a.pauza, cizi: a.cizi };
}

/** Rozbor chatu z rozepsané odpovědi, jakmile je hotový. Jinak null. */
export const analysis = (text) => readTo(text, ALL_READ);

/** Čeká druhá strana na odpověď? Rozhoduje strana poslední bubliny. */
const waiting = (a) => a?.last?.at(-1)?.from === 'them';

// Rande a flirt píše silnější model z textu (Haiku v nich psal ploché nebo divné odpovědi). Ostatní zůstává na Haiku.
export const wantsSmart = (a) => a && String(a.kind) === 'chat' && waiting(a) && a.podvod !== 'ano' && a.vztah === 'rande';

/** Usnulý chat (pauza): odpověď napíše zvlášť druhé kolo z textu s pokynem chat oživit. Haiku v jednom kole pauzu poznal, ale odepsal, jako by se psalo před chvílí (4 z 10 k odeslání). */
export const wantsRevive = (a) => a && String(a.kind) === 'chat' && waiting(a) && a.podvod !== 'ano' && a.pauza === 'ano';

/** Chat kamaráda (fotka jeho telefonu nebo screenshot jeho chatu): píše se za něj, bez stylu a údajů uživatele. */
const forFriend = (a) => String(a?.cizi).toLowerCase() === 'ano';
/** Co se o uživateli smí použít: u kamarádova chatu nic (tón, styl ani „pár věcí o mně“). */
const own = (a, s) => (forFriend(a) ? { tone: null, style: null, about: null } : s);

/**
 * Konec chatu pro další návrh. Rychlé čtení opíše jen poslední čtyři zprávy a delší zkrátí, takže další návrh nevěděl, o čem
 * se mluvilo předtím. full = pečlivý přepis celého snímku, když už je z učení hotový. Platí, jen když s rychlým čtením sedí.
 */
export function wholeEnd(last, full) {
  const end = tidyMessages(full, 12);
  const [a, b] = [last.at(-1), end.at(-1)];
  return end.length > last.length && a && a.from === b.from && similarity(a.text, b.text, { start: true }) >= 0.85 && sidesOk(last, end) !== false ? end : last;
}

/** Kolik slov mívají jeho delší zprávy lidem, jako je tenhle. */
const usualFor = (style, vztah) => usualMax(ownMessages(style, whomOf(vztah)));
/** Název modelu z nastavení na hostingu. Píše se tam ručně, takže platí i „Sonnet 5.6“ nebo název s uvozovkami. */
const modelId = (v) => {
  const m = String(v || '').toLowerCase().replace(/["'„“”]/g, '').trim().replace(/[\s._]+/g, '-');
  return !m || m.startsWith('claude-') ? m : `claude-${m}`;
};
/** Jméno modelu do logu a přehledu. */
const nameOf = (m) => String(m).match(/haiku|sonnet|opus|fable/)?.[0] || 'jiny';

/**
 * Je text v poli pro psaní náš dřívější návrh? Člověk ho vložil, nesedí mu a drží tlačítko znovu. Jako „rozepsanou
 * zprávu“ by ho model jen dokončil, tedy vrátil skoro totéž. Krátké vlastní začátky („jo“) se za návrh nepovažují.
 */
export function pastedOurs(draft, shown = []) {
  const d = String(draft || '').replace(/\s+/g, ' ').trim();
  if (!d) return false;
  return shown.some((x) => {
    const t = String(x || '').replace(/\s+/g, ' ').trim();
    if (!t) return false;
    return similarity(d, t) >= 0.8 || (d.length >= Math.min(20, t.length) && similarity(d, t, { start: true }) >= 0.9);
  });
}

/** Rozepsaná zpráva z pole pro psaní: z té se napíše hotová zpráva, nic jiného. */
const withDraft = (extra, draft) => {
  const d = String(draft || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  return d ? `${extra ? `${extra}\n\n` : ''}Uživatel už začal psát: „${d}“. Napiš z toho hotovou zprávu jeho stylem: dokonči ji a oprav překlepy, nic nepřidávej a nic nevynechávej. Když to napsal jiným jazykem, než kterým píše ten druhý, napiš to v jazyce toho druhého.` : extra;
};

/** Chat pár dní stojí: další zpráva ho má oživit. */
const withPause = (extra, pauza) => (pauza === 'ano' ? `${extra ? `${extra}\n\n` : ''}Od poslední zprávy uběhlo pár dní a ten druhý se neozval. Napiš lehkou zprávu, která konverzaci oživí: navaž na poslední téma, nebo přines něco nového. Žádné výčitky, „??“ ani vymyšlené výmluvy.` : extra);

const picture = (image) => ({ type: 'image', source: { type: 'base64', media_type: image.type, data: image.data } });

/** onUsage(spotřeba, model) se zavolá po každém volání modelu; počítá z toho přehled pro majitele. onSpare(proč), když musel zaskočit záložní model. */
export async function createAI({ onUsage = () => {}, onSpare = () => {} } = {}) {
  // Odpovědi píše Haiku podle příručky od Opusu (lib/mozek). Na 200 nových chatech by šlo rovnou odeslat 84 % odpovědí,
  // bez příručky 80 %. Sonnet měl na stovce z nich 88 % proti 83 %, ale stojí zhruba desetkrát víc (prosinec 2026).
  const model = modelId(process.env.CODEPSAT_MODEL) || 'claude-haiku-5-5';
  // Čtení kolem toho (kdo psal poslední, přepis chatu, styl člověka, vyzkoušení na webu) zůstává na Haiku, i když se psaní přepne.
  const reader = modelId(process.env.CODEPSAT_READER) || 'claude-haiku-5-5';
  // Dvě fáze: snímek vždycky čte a většinu odpovědí píše Haiku. Silnější model dostane jen přepis z textu (bez obrázku)
  // a jen tam, kde Haiku nejvíc chyboval: usnulý chat, naposled psal uživatel, rande. CODEPSAT_SMART=0 ho vypne úplně.
  // Když všechno píše rovnou Sonnet, druhý model nemá co zlepšit (po přepnutí na novější by to byl dokonce ten starší).
  const smart = !/haiku/.test(model) || process.env.CODEPSAT_SMART === '0' ? null : (modelId(process.env.CODEPSAT_SMART) || 'claude-sonnet-5-5');
  // Když bezpečnostní filtr modelu chat odmítne, API to samo zkusí jiným modelem (jen tyhle modely to umí).
  const FALLBACK = ['claude-opus-5-6', 'claude-opus-5-5', 'claude-opus-5', 'claude-fable-5-1', 'claude-fable-5-2', 'claude-sonnet-5-6', 'claude-sonnet-5-5'];
  // Vypnutí přemýšlení předem: Haiku a Sonnet to píšou každý jinak, ostatní modely to neumí.
  const noThink = (m) => (/haiku-5/.test(m) ? { thinking: { type: 'disabled' } } : /sonnet-5-5/.test(m) ? { thinking: { type: 'between_tools' } } : {});
  const effort = process.env.CODEPSAT_EFFORT || 'low';
  // Modely po 5.5 (Sonnet 5.6) přemýšlejí vždycky a vypnout to nejde, pokus o vypnutí API odmítne. Aby se na odpověď nečekalo, mají
  // nejnižší úsilí a pokyn přemýšlet co nejmíň (text je z dokumentace). Rozbor chatu si model stejně píše do odpovědi.
  // Přemýšlení se počítá do limitu výstupu, proto dostanou víc místa.
  const later = (m) => /(sonnet|opus|haiku|fable)-(5-[6-9]|[6-9])(?!\d)/.test(m);
  const BRIEF = 'Use absolutely minimal thinking, however long or hard the request is. Go on instinct and reply immediately. Even one line of thinking is a noticeable delay. Your reply should still be complete.';
  const ROOM = 2048;
  // Záloha pro ně: když takový model selže nebo do 3 s nezačne psát (s 5 s trvala běžná odpověď naostro kolem 8,5 s), dostane totéž Sonnet 5.5, který předem nepřemýšlí,
  // a platí, co je dřív hotové. Kdo drží tlačítko, nečeká na jedno dlouhé přemýšlení a přepnutí modelu nemůže odpovědi rozbít.
  const SPARE = 'claude-sonnet-5-5';
  const SLOW = Number(process.env.CODEPSAT_SLOW) || 3000;
  // Kontrola hotové odpovědi (lib/check.mjs): jedna oprava, jen dokud je na ni čas. CODEPSAT_CHECK=0 ji vypne.
  const CHECK = process.env.CODEPSAT_CHECK !== '0';
  const FIX_BY = 10000; // po takové době od podržení už se neopravuje, radši odejde první odpověď
  const FIX_FOR = 6000; // a déle se na opravu nečeká
  const base = { available: false, model, reason: '' };

  let Anthropic;
  try {
    ({ default: Anthropic } = await import('@anthropic-ai/sdk'));
  } catch {
    return { ...base, reason: 'Chybí balíček @anthropic-ai/sdk (spusť npm install).' };
  }
  if (!hasCredentials()) return { ...base, reason: 'Chybí přihlášení ke Claude API: ant auth login nebo ANTHROPIC_API_KEY v .env.' };

  let client;
  // jen jeden nový pokus: na tlačítku se čeká, dlouhé opakování by zkratku zdrželo
  // Klíč z Railway očistíme od mezer a zalomení řádků (při kopírování se tam snadno dostanou a API pak hlavičku odmítne).
  // Patří do ANTHROPIC_API_KEY; ANTHROPIC_AUTH_TOKEN bereme jen jako zálohu.
  const key = String(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || '').replace(/\s+/g, '').replace(/^(['"])(.*)\1$/, '$2');
  const auth = key ? { apiKey: key, authToken: null } : {};
  try { client = new Anthropic({ ...auth, maxRetries: 1 }); } catch (e) { return { ...base, reason: `Klienta nejde vytvořit: ${e.message}` }; }

  // Typované chyby SDK. Hlídáme, ať instanceof nespadne na chybějící třídě.
  const is = (err, Cls) => typeof Cls === 'function' && err instanceof Cls;
  function mapError(err) {
    if (err instanceof AIError) return err;
    if (err?.name === 'AbortError' || is(err, Anthropic.APIUserAbortError)) return new AIError('aborted', 'Zrušeno.');
    if (is(err, Anthropic.AuthenticationError)) return new AIError('auth', 'Přihlášení k Claude API neplatí.');
    if (is(err, Anthropic.PermissionDeniedError)) return new AIError('no_model', 'Tenhle účet nemá k modelu přístup.');
    if (is(err, Anthropic.NotFoundError)) return new AIError('no_model', 'Takový model neexistuje.');
    if (is(err, Anthropic.RateLimitError)) return new AIError('rate_limit', 'Moc požadavků najednou.');
    if (err?.status === 529) return new AIError('rate_limit', 'Claude je teď přetížený.'); // uživatel uvidí „zkus za chvíli“, ne „něco se pokazilo“
    if (is(err, Anthropic.BadRequestError)) return new AIError('bad_request', err.message || 'Požadavek se nepovedl.');
    if (is(err, Anthropic.APIConnectionError)) return new AIError('network', 'Nejde se spojit s Claude API.');
    if (is(err, Anthropic.APIError)) return new AIError('api', `Claude API vrátilo chybu ${err.status ?? ''}.`.trim());
    return new AIError('internal', err?.message || 'Neznámá chyba.');
  }

  // Paměť zadání (prompt caching) na 5 minut: zápis stojí 1,25× běžného vstupu, každé čtení desetinu a čtení paměť prodlouží.
  // Hodinová paměť stála 2× a při občasném provozu se platil hlavně zápis. Krátká zadání se do paměti nevejdou (API je odmítne nechat).
  // Zápis se ale vyplatí, jen když do 5 minut přijde další požadavek se stejným zadáním. První po klidu proto jde bez paměti
  // (1× místo 1,25×), při provozu už s ní.
  const lastUse = new Map();
  const cached = (by, system) => {
    if (system.length <= 6000) return false;
    const key = `${by}|${system.length}|${system.slice(0, 80)}`;
    const now = Date.now();
    const recent = now - (lastUse.get(key) || 0) < 5 * 60 * 1000;
    lastUse.set(key, now);
    return recent;
  };
  const NAMES = new Map([[REPLY, 'odpoved'], [REPLY_TEXT, 'odpoved-z-textu'], [REPLY_MINE, 'dalsi-zprava'], [READ, 'prepis'], [STYLE, 'styl']]);

  // Zahřívání: každé 4,5 minuty krátké volání se stejným hlavním zadáním, ať zůstane v 5minutové paměti API.
  // První odpověď po klidu pak nečeká na zpracování ~22 000 tokenů zadání (rychlejší start). Stojí čtení z paměti,
  // asi 0,02 centu za volání, tedy kolem 7 centů denně. CODEPSAT_WARM=0 to vypne.
  const WARM = process.env.CODEPSAT_WARM !== '0';
  const warmOn = (by, task) => WARM && by === model && task === REPLY;
  if (WARM) {
    const ping = () => ask(REPLY, [{ type: 'text', text: 'Jen zahřátí, odpověz prázdně.' }], { level: effort, maxTokens: 1, by: model, warm: true }).catch(() => {});
    setTimeout(ping, 3000).unref?.();
    setInterval(ping, 270 * 1000).unref?.();
  }

  /** Volání silnějšího modelu bez rozmýšlení; když selže, totéž napíše levnější. Bez silnějšího modelu rovnou levnější. */
  const smartAsk = (task, content, opts) => (smart && smart !== model
    ? ask(task, content, { ...opts, think: false, by: smart }).catch((e) => (e.code === 'aborted' ? Promise.reject(e) : ask(task, content, { ...opts, think: false, by: model })))
    : ask(task, content, { ...opts, by: model }));

  /** Volání modelu. U těch, které přemýšlejí vždycky, hlídá čas a chyby a podle potřeby pustí zálohu (viz SPARE). */
  async function ask(task, content, opts) {
    const by = opts.by || model;
    if (opts.warm) return call(task, content, opts);
    if (!later(by) || opts.think) {
      return call(task, content, opts).catch((e) => { // překlep v nastavení ani model bez přístupu nesmí odpovědi zastavit
        if (e.code !== 'no_model' || by === SPARE) throw e;
        onSpare(`${by}: ${e.code} (${e.message}), zaskakuje ${SPARE}`);
        return call(task, content, { ...opts, by: SPARE });
      });
    }
    const stops = [new AbortController(), new AbortController()];
    const run = (i, more) => call(task, content, { ...opts, ...more, signal: opts.signal ? AbortSignal.any([opts.signal, stops[i].signal]) : stops[i].signal })
      .then((answer) => ({ answer, loser: stops[1 - i] }));
    let begun = false; let started = false; let timer;
    const main = run(0, { begin: () => { begun = true; } });
    const spare = new Promise((ok, no) => {
      const go = (why) => {
        if (started) return;
        started = true;
        clearTimeout(timer);
        onSpare(`${by}: ${why}, zaskakuje ${SPARE}`);
        run(1, { by: SPARE }).then(ok, no);
      };
      // napoprvé: pořád jen přemýšlí? podruhé: psát začal, ale nedopsal
      const slow = opts.slow || SLOW;
      timer = setTimeout(() => { if (begun) timer = setTimeout(() => go('nedopsal včas'), slow); else go('přemýšlí moc dlouho'); }, slow);
      main.catch((e) => { if (e.code === 'aborted' || e.code === 'refusal') no(e); else go(`${e.code} (${e.message})`); }); // odmítnutý chat jinam neposíláme
    });
    try {
      const { answer, loser } = await Promise.any([main, spare]);
      loser.abort();
      return answer;
    } catch (e) {
      stops[1].abort();
      throw e.errors?.at(-1) ?? e;
    } finally { clearTimeout(timer); }
  }

  /** Jedno volání modelu. Vrací JSON podle schématu úkolu a spotřebu tokenů. */
  // early = funkce, která z rozepsané odpovědi pozná, že už stačí; zbytek se pak dočte na pozadí.
  // think = true zapne přemýšlení předem (výchozí je vypnuté, platí se jako výstup), by = který model to dostane.
  // begin se zavolá, jakmile model začne psát (tedy domyslel).
  async function call(task, content, { level, maxTokens, signal, early, think = false, by = model, tab, warm = false, begin }) {
    let message;
    const t0 = Date.now();
    let first = 0; // kdy přišel první kousek odpovědi (rychlost se pak vidí v logu)
    try {
      const fallback = FALLBACK.includes(by);
      const extra = fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {};
      const brief = later(by) && !think;
      const stream = (fallback ? client.beta.messages : client.messages).stream({
        ...extra,
        model: by,
        max_tokens: later(by) && !warm ? maxTokens + ROOM : maxTokens, // vejde se i krátké přemýšlení; zahřívání má napsat jen jeden token
        output_config: { effort: brief ? effort : level, format: { type: 'json_schema', schema: later(by) ? laterShape(task.schema) : task.schema } },
        ...(think ? {} : noThink(by)),
        // Zapamatování zadání na hodinu stojí dvojnásobek, každé další použití pak desetinu. Vyplatí se tedy, jen když
        // přijde další požadavek do hodiny. Proto se zapne až při provozu; první odpověď po klidu jde bez něj (za cenu jednoho čtení).
        system: [{ type: 'text', text: brief ? `${task.system}\n\n${BRIEF}` : task.system, ...(warm || warmOn(by, task) || cached(by, task.system) ? { cache_control: { type: 'ephemeral' } } : {}) }],
        messages: content[0]?.role ? content : [{ role: 'user', content }],
      }, { signal });
      const whole = stream.finalMessage();
      stream.on('text', () => { if (!first) { first = Date.now() - t0; begin?.(); } });
      const paid = (u) => { onUsage(u, by, warm ? 'zahrati' : (NAMES.get(task) || 'vyzkouseni'), { first, ms: Date.now() - t0 }); tab?.push({ usage: u, model: by }); };
      whole.then((m) => paid(m.usage), () => paid(stream.currentMessage?.usage)); // platí se i to, co se zastaví
      if (early) {
        const data = await new Promise((resolve, reject) => {
          stream.on('text', (_, snapshot) => { const d = early(snapshot); if (d) resolve(d); });
          whole.then(() => resolve(null), reject);
        });
        if (data) { whole.catch(() => {}); if (data.stop) stream.abort(); return { data, usage: stream.currentMessage?.usage, by }; }
      }
      message = await whole;
    } catch (err) {
      throw mapError(err);
    }
    // důvod odmítnutí jde jen do logu, podle něj se pozná, jestli vadí chat, nebo zadání
    if (message.stop_reason === 'refusal') throw new AIError('refusal', `Tenhle chat model odmítl zpracovat${message.stop_details?.category ? ` (${message.stop_details.category})` : ''}.`);
    if (['max_tokens', 'model_context_window_exceeded'].includes(message.stop_reason)) throw new AIError('truncated', 'Odpověď se nevešla.');
    if (message.stop_reason === 'schema_enforcement_failed') throw new AIError('bad_json', 'Model nedodržel tvar odpovědi.'); // umí jen modely po 5.5, text se nesmí použít
    // hotový JSON je v posledním bloku textu, v dřívějším může být nedopsaný
    const parts = (message.content || []).filter((b) => b.type === 'text').map((b) => b.text);
    for (const text of [parts.at(-1), parts.join('')]) {
      try { return { data: JSON.parse(text), usage: message.usage, by }; } catch { /* zkusí se ještě všechno dohromady */ }
    }
    throw new AIError('bad_json', 'Model vrátil nečitelnou odpověď.');
  }

  /**
   * Jeden screenshot → jedna odpověď ve stylu uživatele.
   * tone = tón z nastavení, style = co se codepsat o psaní naučil, shown = co v tomhle chatu dostal a nesedlo mu to.
   * seen = co bylo na snímku před chvílí a co na to dostal { last, texts, info, same }. Jestli v chatu od té doby nic nepřibylo
   * (same = je to vidět už z obrázku), chce jiný nápad: r.same = true. Jinak se starý návrh do odpovědi nedostane.
   * wide = snímek na šířku (z počítače).
   * big = větší verze snímku, když je image zmenšený. Když to je fotka cizího telefonu, přečte se z ní (písmo na ní bývá malé).
   * last = posledních pár zpráv i s tím, kdo je poslal (podle toho se pak pozná, jestli čtení sedělo).
   * recent = co z koření (smích, emoji, slova) bylo v posledních odpovědích téhle zkratky, viz lib/spice.mjs.
   */
  // smartOk = false: silnější model se pro tuhle odpověď nepoužije (např. zkušební odpovědi zdarma, když to majitel vypne).
  async function reply({ image, big, tone, style, shown, seen, wide, about, recent = [], smartOk = true }, { signal, spent = [], since = Date.now() } = {}) {
    const another = () => other({ image, big, tone, style, seen, wide, about, recent, smartOk }, { signal, spent, since });
    if (seen?.same) return another();
    const useSmart = Boolean(smart && smart !== model && smartOk);
    let route = nameOf(model); // kudy odpověď šla, kvůli logu
    const writer = nameOf(useSmart ? smart : model); // kdo píše druhé kolo
    let by = model; // který model odpověď opravdu napsal
    const spice = spiceFor(ownMessages(style), recent);
    const { before, after } = requestParts({ tone, style, shown, wide, about, spice });
    const content = [...(before ? [{ type: 'text', text: before }] : []), picture(image), { type: 'text', text: after }];
    const settings = { level: effort, maxTokens: 1500, signal, tab: spent }; // spent = všechna volání téhle odpovědi i s cenou, kvůli přehledu
    // Odpověď bez rozmyšlení předem. Model si úvahy (situace, plán, tři návrhy) píše do odpovědi, takže je to rychlé.
    // S rozmyšlením a příručkou trvala odpověď na webu 11 až 12 s a do limitu 4,5 s nestihla ani jednou (prosinec 2026).
    // CODEPSAT_THINK=1 ji zapne zase vedle té rychlé a čeká se na ni nejvýš CODEPSAT_WAIT.
    const think = process.env.CODEPSAT_THINK === '1';
    const stopFull = new AbortController();
    const stopQuick = new AbortController();
    const until = (c) => (signal ? AbortSignal.any([signal, c.signal]) : c.signal);
    // Když poslední zprávu napsal sám uživatel, model si plete strany a odepisuje mu. Rychlá odpověď to pozná hned
    // ze čtení (data.stop) a níž se zeptáme znovu, s chatem rozepsaným po stranách. Do té doby se lepší odpověď nepustí.
    let theirs;
    const read = new Promise((ok) => { theirs = ok; });
    const full = think ? ask(REPLY, content, { ...settings, think: true, early: earlyReply, signal: until(stopFull) }) : null;
    const pasted = (d) => pastedOurs(d, [...(shown || []), ...(seen?.texts || [])]);
    // V chatu od minulého návrhu nic nepřibylo (ani vlastní rozepsaný text). Pozná se to jednou, hned jak jsou zprávy přečtené.
    let compared = !seen;
    let sized = false; // jestli už se ví, že malý snímek stačí
    const nothingNew = (a) => Boolean(a) && newSince(seen.last, a.last)?.length === 0 && (!String(a.rozepsano || '').trim() || pasted(a.rozepsano));
    const quick = ask(REPLY, content, {
      ...settings, think: false, signal: until(stopQuick), early: (text) => {
        if (big && !sized && KIND_READ.test(text)) {
          sized = true;
          if (forFriend(readTo(text, KIND_READ))) return { stop: true, big: true };
        }
        if (!compared && CHAT_READ.test(text)) {
          compared = true;
          if (nothingNew(readTo(text, CHAT_READ))) return { stop: true, same: true };
        }
        const mine = lastIsMine(text);
        if (mine) return { stop: true, ...mine };
        if (WHO_READ.test(text)) theirs();
        const a = analysis(text);
        // v poli je náš minulý návrh: napsat znovu z textu chatu, bez něj
        if (a && pasted(a.rozepsano)) return { stop: true, smart: true, ...a, rozepsano: '' };
        if (a && ((useSmart && wantsSmart(a)) || wantsRevive(a))) return { stop: true, smart: true, ...a };
        return earlyReply(text);
      },
    });
    quick.then((x) => { if (!x.data.stop) theirs(); }, theirs);
    let data; let usage;
    if (full) {
      let timer;
      const late = new Promise((ok) => { timer = setTimeout(ok, WAIT); });
      const failed = new Promise((ok) => { full.catch(ok); });
      const better = Promise.all([full, read]).then(([x]) => ({ ...x, loser: stopQuick }));
      const fast = quick.then(async (x) => { if (!x.data.stop) await Promise.race([late, failed]); return { ...x, loser: stopFull }; });
      let loser;
      try { ({ data, usage, by, loser } = await Promise.any([better, fast])); } catch (e) { throw e.errors?.[0] ?? e; } finally { clearTimeout(timer); }
      loser.abort();
    } else ({ data, usage, by } = await quick);
    if (data.big) return reply({ image: big, tone, style, shown, seen, wide, about, recent, smartOk }, { signal, spent, since });
    if (data.same) return another();
    // i odpověď s rozmyšlením mohla vzít vložený návrh za rozepsanou zprávu
    if (!data.smart && !data.stop && pasted(data.rozepsano)) data = { ...data, smart: true, rozepsano: '' };
    if (data.smart) {
      // Haiku chat přečetl a rozebral, odpověď napíše silnější model jen z textu. Když selže, napíše ji Haiku ze stejného textu.
      const a = data;
      const turns = textTurns(tidyMessages(a.last, 5), a, withPause(withDraft(replyRequest({ ...own(a, { tone, style, about }), shown, mine: true, whom: a.vztah, spice }), a.rozepsano), a.pauza), usualFor(own(a, { style }).style, a.vztah));
      const write = (m) => ask(REPLY_TEXT, turns, { ...settings, think: false, by: m, early: earlyReply });
      route = `${writer}-text${a.pauza === 'ano' ? '-pauza' : ''}`;
      ({ data, usage, by } = await (useSmart ? write(smart).catch((e) => (e.code === 'aborted' ? Promise.reject(e) : write(model))) : write(model)));
      data = { kind: 'chat', problem: '', ...a, ...data, smart: false, stop: false };
    }
    if (data.stop) {
      const draft = pasted(data.rozepsano) ? '' : data.rozepsano;
      const again = mineTurns(data.last, withPause(withDraft(replyRequest({ ...own(data, { tone, style, about }), shown, mine: true, whom: data.vztah, spice }), draft), data.pauza), data.lang, data.vztah, usualFor(own(data, { style }).style, data.vztah));
      const { last, lang, vztah, cizi } = data;
      for (let i = 0; i < 2; i += 1) { // prázdná odpověď se občas stane, tak to zkusíme ještě jednou
        // tenhle případ (naposled psal uživatel) byl pro Haiku nejtěžší, píše ho proto silnější model
        route = `${writer}-dalsi-zprava`;
        ({ data, usage, by } = await (useSmart ? smartAsk(REPLY_MINE, again, { ...settings, level: 'medium', early: earlyReply }) : ask(REPLY_MINE, again, { ...settings, level: 'medium', early: earlyReply, by: model })));
        if (data.reply?.trim()) break;
      }
      data = { kind: 'chat', problem: '', ...data, last, lang, vztah, cizi };
    }
    return checked(data, { usage, spent, route, by, spice, shown, signal, since, ...own(data, { tone, style, about }) });
  }

  /**
   * Hotová odpověď projde kontrolou. Když v ní je jasná chyba, napíše se jednou znovu jen z textu a s důvodem. Druhý pokus platí,
   * jen když je sám v pořádku; jinak, nebo když nestihne přijít, zůstane první. E-mail a rozepsaná zpráva se nekontrolují.
   */
  async function checked(data, opts) {
    const first = finish(data, opts);
    const { signal, since, spent, by, tone, style, about, spice, shown = [] } = opts;
    if (!CHECK || !first.info || !first.reply || String(data.rozepsano || '').trim()) return first;
    const info = first.info;
    const usual = usualFor(style, info.vztah);
    const flaw = (r) => flawOf(r.reply, { last: info.last, about, shown, spice: r.spice, odkud: info.odkud, tah: info.tah, podvod: info.podvod, vztah: info.vztah, limit: usual });
    const bad = flaw(first);
    if (!bad) return first;
    if (Date.now() - since > FIX_BY) return { ...first, flaw: bad.code };
    const extra = [withPause(replyRequest({ tone, style, about, shown, mine: true, whom: info.vztah, spice: first.spice }), info.pauza), fixNote(first.reply, bad)].filter(Boolean).join('\n\n');
    const own = info.turn === 'me';
    const turns = own ? mineTurns(info.last, extra, info.lang, info.vztah, usual) : textTurns(info.last, info, extra, usual);
    const limit = AbortSignal.timeout(FIX_FOR);
    try {
      const x = await ask(own ? REPLY_MINE : REPLY_TEXT, turns, { level: effort, maxTokens: 1500, signal: signal ? AbortSignal.any([signal, limit]) : limit, tab: spent, by, early: earlyReply });
      const second = finish({ ...data, ...info, reply: x.data.reply }, { ...opts, usage: x.usage, by: x.by, route: `${opts.route}-oprava` });
      if (second.reply && !flaw(second)) return { ...second, fixed: bad.code };
    } catch (e) {
      if (signal?.aborted) throw e; // člověk to zrušil nebo vypršel čas celé odpovědi; jinak stačí první návrh
    }
    return { ...first, flaw: bad.code };
  }

  /** Úprava odpovědi od modelu (styl, sliby, rozepsaný text) a co se vrací serveru. */
  function finish(data, { usage, spent, route, by, style, spice }) {
    const last = lastOf(data);
    const mine = last.filter((m) => m.from === 'me').map((m) => m.text);
    const email = String(data.kind).toLowerCase() === 'email';
    const draft = String(data.rozepsano || '').replace(/\s+/g, ' ').trim(); // co uživatel sám rozepsal, platí jako jeho slova
    const whom = whomOf(data.vztah);
    const samples = ownMessages(style, whom);
    // jak často se člověk směje, je spočítané z chatů s kamarády: do práce to nepatří a o kamarádovi z fotky to nic neříká
    spice = forFriend(data) ? null : isFormal(whom) ? formalSpice(spice, [...mine, ...samples]) : spice;
    const light = draft || email ? (x) => x : (x) => calm(x, spice); // co si uživatel sám rozepsal, to se neubírá
    const chat = [...last.map((m) => m.text), data.situace].filter(Boolean);
    const shape = (t) => { // styl uživatele, bez souhlasu za něj a bez „jo“ při vykání
      const raw = String(data.odkud).toLowerCase() === 'vi_jen_uzivatel' && !draft ? uncommit(tidyReply(t)) : tidyReply(t);
      return light(fit(draft ? raw : polite(raw, last.map((m) => m.text), mine), mine, samples, langOf(data.lang)));
    };
    const made = email ? tidyMail(data.reply) : shape(data.reply);
    const shaped = keepDraft(made, draft);
    return {
      readable: String(data.kind).toLowerCase() !== 'jine',
      email,
      whom,
      problem: tidyReply(data.problem).slice(0, 160), // jde do oznámení: krátce, i kdyby model napsal román
      reply: shaped,
      spice,
      used: email ? null : usedIn(shaped, chat), // co z koření v ní je: příští odpověď ho podle toho dostane míň
      route,
      model: by,
      trimmed: shaped !== made, // kontrola překladu něco ořízla (poděkování, podpis)
      last,
      usage,
      spent,
      personal: String(data.odkud).toLowerCase() === 'vi_jen_uzivatel', // ptali se na něco, co ví jen uživatel
      scam: String(data.podvod).toLowerCase() === 'ano', // vypadá to na podvod
      // rozbor chatu z prvního čtení: při dalším podržení ve stejném chatu se z něj napíše jiný návrh bez nového čtení snímku
      info: email || String(data.kind).toLowerCase() !== 'chat' ? null : {
        kind: 'chat', last, lang: langOf(data.lang), vztah: data.vztah, turn: last.at(-1)?.from === 'me' ? 'me' : 'them', situace: data.situace,
        odkud: data.odkud, tah: data.tah, rozepsano: data.rozepsano, pauza: data.pauza, podvod: data.podvod, cizi: data.cizi, problem: '',
      },
      foreign: forFriend(data), // chat kamaráda: neučí se z něj a oznámení to řekne
    };
  }

  /** Jiný nápad do chatu, kde od minula nic nepřibylo. E-mail a profil nemají rozbor, ze kterého by šel napsat, ty se čtou znovu. */
  async function other({ image, big, seen, wide, ...settings }, opts) {
    const r = seen.info && await again({ ...settings, info: seen.info, full: seen.full, shown: seen.texts }, opts).catch((e) => (e?.code === 'aborted' ? Promise.reject(e) : null));
    return { ...(r?.reply ? r : await reply({ ...settings, image, big, wide, shown: seen.texts }, opts)), same: true };
  }

  /**
   * Další podržení ve stejném chatu: jiný návrh jen z textu, který se přečetl minule.
   * Snímek se znovu nečte, takže se nemůže splést s vloženou odpovědí v poli ani s oznámením přes obrazovku.
   */
  async function again({ info, full, tone, style, shown, about, recent = [], smartOk = true }, { signal, spent = [], since = Date.now() } = {}) {
    const useSmart = Boolean(smart && smart !== model && smartOk);
    const settings = { level: effort, maxTokens: 1500, signal, tab: spent };
    ({ tone, style, about } = own(info, { tone, style, about }));
    const spice = spiceFor(ownMessages(style), recent);
    const extra = withPause(replyRequest({ tone, style, shown, mine: true, about, whom: info.vztah, spice }), info.pauza); // rozepsaný text minule už posloužil
    const last = tidyMessages(info.last, 5);
    const talk = wholeEnd(last, full);
    const usual = usualFor(style, info.vztah);
    let data; let usage; let route; let by;
    if (last.at(-1)?.from === 'me') {
      route = `${nameOf(useSmart ? smart : model)}-znovu-dalsi-zprava`;
      const turns = mineTurns(talk, extra, info.lang, info.vztah, usual);
      ({ data, usage, by } = await (useSmart ? smartAsk(REPLY_MINE, turns, { ...settings, level: 'medium', early: earlyReply }) : ask(REPLY_MINE, turns, { ...settings, level: 'medium', early: earlyReply, by: model })));
    } else {
      const strong = useSmart && (wantsSmart(info) || wantsRevive(info));
      route = `${nameOf(strong ? smart : model)}-znovu`;
      const turns = textTurns(talk, { ...info, znovu: Boolean(shown?.length) }, extra, usual);
      const write = (m) => ask(REPLY_TEXT, turns, { ...settings, by: m, early: earlyReply });
      ({ data, usage, by } = await (strong ? write(smart).catch((e) => (e.code === 'aborted' ? Promise.reject(e) : write(model))) : write(model)));
    }
    return checked({ ...info, rozepsano: '', ...data, last, kind: 'chat' }, { usage, spent, route, by, tone, style, about, spice, shown, signal, since });
  }

  /** Přepis chatu ze snímku do textu. Nikdo na něj nečeká, takže si model může dát víc práce. */
  async function read({ image, reply: suggested, wide }, { signal } = {}) {
    const content = [picture(image), { type: 'text', text: readRequest({ reply: suggested, wide }) }];
    const { data, usage } = await ask(READ, content, { level: 'low', maxTokens: 4000, signal, by: reader, think: false });
    return {
      kind: String(data.kind).toLowerCase(),
      app: String(data.app).toLowerCase(),
      messages: tidyMessages(data.messages),
      names: (Array.isArray(data.names) ? data.names : []).map((n) => String(n).trim()).filter(Boolean),
      private: data.private !== false, // radši neuložit, když si model není jistý
      usage,
    };
  }

  /** Vyzkoušení na úvodní stránce: text = co člověk napsal, scene = ukázková konverzace. */
  async function tryOut({ text, tone, scene }, { signal } = {}) {
    const mail = Boolean(SCENES[scene]?.mail);
    const { chat } = SCENES[sceneOf(scene)];
    const spice = { laugh: hasLaugh(text), face: hasFace(text), avoid: [] }; // co ve své zprávě nemá, v odpovědi být nemá
    const shape = (t) => (mail ? fit(polite(tidyMail(t), chat, [text]), [text], [], tryLang(text)) : calm(fit(polite(uncommit(tidyReply(t)), chat, [text]), [text], [], tryLang(text)), spice));
    const since = Date.now();
    // na stránce se čeká nejvýš 9 s: záloha proto nastupuje dřív než u tlačítka
    const write = (extra) => ask(tryTask(scene), tryTurns(text, [replyRequest({ tone, mine: true }), extra].filter(Boolean).join('\n\n'), scene), { level: effort, maxTokens: 600, signal, early: earlyReply, by: model, slow: TRY_SLOW });
    const { data, usage } = await write();
    const first = shape(data.reply);
    const check = (t) => flawOf(t, { last: [{ from: 'them', text: chat[0] }, { from: 'me', text }, { from: 'them', text: chat[1] }], spice, odkud: ['nabidka', 'bazar'].includes(sceneOf(scene)) ? '' : 'vi_jen_uzivatel' }); // „ano, pošlete“ ceník je v pořádku
    const bad = CHECK && !mail && first ? check(first) : null;
    if (!bad || Date.now() - since > 4000) return { reply: first, usage };
    const second = await write(fixNote(first, bad)).then((x) => shape(x.data.reply), () => '');
    return { reply: second && !check(second) ? second : first, usage };
  }

  /** Popis toho, jak člověk píše a co na návrzích mění, z jeho vlastních zpráv a z osudů posledních návrhů. */
  async function style({ messages, cases }, { signal } = {}) {
    const { data, usage } = await ask(STYLE, styleRequest({ messages, cases }), { level: 'low', maxTokens: 900, signal, by: reader, think: false });
    const gender = String(data.gender).toLowerCase();
    // delší text se uřízne za celou větou
    const line = (v, max) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return t.length <= max ? t : t.slice(0, max).replace(/[^.!?]*$/, '').trim() || t.slice(0, max); };
    return { text: line(data.style, 1200), navrhy: line(data.navrhy, 300), gender: ['muz', 'zena'].includes(gender) ? gender : null, usage };
  }

  return { available: true, model, reason: '', reply, again, read, style, tryOut };
}
