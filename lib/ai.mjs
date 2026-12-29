// Napojení na Claude API. Zadání a tvar odpovědí jsou v lib/prompt.mjs.
// Bez přihlášení ke Claude API server běží dál, jen místo odpovědi vrací vysvětlení.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { REPLY, REPLY_MINE, REPLY_TEXT, textTurns, mineTurns, tryTask, tryTurns, READ, STYLE, NOTE, NOTE_SAME, replyRequest, requestParts, styleText, BOOK, readRequest, LOOK, lookRequest, styleRequest, noteRequest, whomOf, laterShape, MOVES, SHORT, REACTS } from './prompt.mjs';
import { fit, uncommit, safer, promises, keepDraft, langOf } from './fit.mjs';
import { allMessages, ownMessages, usualMax, spiceHint } from './habits.mjs';
import { spiceFor, usualSpice, usedIn, calm } from './spice.mjs';
import { SCENES } from '../public/ukazky.js';
import { similarity, newSince, sidesOk, isMark } from './learning.mjs';
import { linesOf, lineOf, dayOf, claimed, traces, sameLook, fromLook, goalRows, hasNamesake } from './zapisnik.mjs';
import { goalsFor, goalLines, goalIn, goalOf } from './cile.mjs';
import { CTENI, ctenoZ, ROZBOR, rozborRequest, UKOL, otazkaRequest, jenRozbor } from './rozbor.mjs';
import { TY, tyRequest, answersOf } from './ty.mjs';

export class AIError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function hasCredentials() {
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return true;
  // Profil z `ant auth login`. Soubor nečteme, jen zjistíme, že existuje.
  const dir = process.env.ANTHROPIC_CONFIG_DIR || path.join(os.homedir(), '.config', 'anthropic');
  try { return fs.readdirSync(path.join(dir, 'credentials')).length > 0; } catch { return false; }
}

// Model jednou za pár set odpovědí vloží do českého slova písmeno z azbuky („posлu“, „berеš“). Vypadá skoro stejně, ale je to jiný znak.
const AZBUKA = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'ž', з: 'z', и: 'i', й: 'j', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'ch', ц: 'c', ч: 'č', ш: 'š', ы: 'y', э: 'e', і: 'i', ј: 'j' };
/** Slovo složené z obou abeced přepíše do latinky. Slova, která jsou v azbuce celá, zůstanou. */
export const oneAlphabet = (text) => String(text ?? '').replace(/\p{L}+/gu, (word) => (/\p{Script=Cyrillic}/u.test(word) && /\p{Script=Latin}/u.test(word)
  ? word.replace(/\p{Script=Cyrillic}/gu, (c) => { const low = AZBUKA[c.toLowerCase()]; return !low ? c : c === c.toLowerCase() ? low : low[0].toUpperCase() + low.slice(1); })
  : word));

// „[Klára, Seznamka] #1 ahoj“: koho AI vidí na snímku a který cíl platí, patří do rozboru. Občas to napíše až před zprávu a do schránky to nesmí nikdy.
const TAG = /^\s*\[([^\]]{1,90})\]\s*/;
const NUMBER = /^\s*#\s*(\d{1,2})(?!\d)[\s:.,)–-]*/;
/** Co stojí před samotným textem: { kdo: „Klára, Seznamka“, cil: 1, text: zbytek }, v libovolném pořadí. */
function lead(text) {
  let rest = String(text ?? ''); let kdo; let cil = 0;
  for (let i = 0; i < 2; i += 1) {
    const [tag, nr] = [!kdo && rest.match(TAG), !cil && rest.match(NUMBER)];
    if (tag) { kdo = tag[1]; rest = rest.slice(tag[0].length); } else if (nr) { cil = Number(nr[1]); rest = rest.slice(nr[0].length); }
  }
  return { kdo, cil, text: rest };
}
const untag = (text) => (typeof text === 'string' ? lead(text).text : text);

/** Úklid odpovědi: jeden řádek, bez uvozovek kolem a bez závorky na začátku. */
export function tidyReply(text) {
  let out = untag(oneAlphabet(text).replace(/\s+/g, ' ').trim());
  const q = out.match(/^(["„“”'‚‘])(.*)(["“”'‘’])$/);
  if (q) out = untag(q[2].trim());
  return out;
}

/** Úklid e-mailu: řádky zůstanou, jen bez přebytečných mezer. */
export const tidyMail = (text) => untag(oneAlphabet(text)).replace(/\r/g, '').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();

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
export function tidyMessages(list, max = 40, length = 1000) {
  const all = typeof list === 'string' ? fromLines(list) : Array.isArray(list) ? list : [];
  const bySide = all.some((m) => String(m?.side).toLowerCase() === 'vpravo');
  return all
    .map((m) => {
      const side = String(m?.side).toLowerCase();
      const me = bySide && ['vlevo', 'vpravo'].includes(side) ? side === 'vpravo' : String(m?.from).toLowerCase() === 'me';
      return { from: me ? 'me' : 'them', text: String(m?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, length) };
    })
    .filter((m) => m.text)
    .slice(-max);
}

/**
 * Poslední zprávy z rychlého čtení. Haiku k nim občas na konec přidalo starší zprávu shora, proto se strana té úplně dole psala
 * ještě zvlášť. U Sonnetu 5.6 s posledním řádkem seděla ve všech 92 měřeních, takže se na ni už nečeká.
 */
export function lastOf(data, max = 5) {
  return tidyMessages(typeof data.last === 'string' ? fromLines(data.last) : [...(data.last || [])], max);
}

/**
 * Čtení snímku píše model zkráceně, na každé pole navíc člověk čeká. Tady se z toho stane tvar, se kterým počítá zbytek appky.
 * co = co na snímku je a komu se píše, draft = rozepsaný text, o = o co jde, tah = co odpověď udělá a kdo na to zná odpověď (MOVES).
 * Ze dvou nápadů (a, b) se pošle ten lepší (c). Druhý zůstane v jina.
 */
const LONG = Object.fromEntries(Object.entries(SHORT).map(([k, v]) => [v, k]));
export function widen(a) {
  if (!a || a.co === undefined) return a;
  const { co: raw, draft, o, tah: move, a: one, b: two, c: better, ...rest } = a;
  // „[Klára, Tinder] #1 zdraví“: koho vidí nahoře na snímku, když použil zápisník (lib/zapisnik.mjs), a který cíl platí (lib/cile.mjs).
  // Platí to, i když to napíše až před nápad nebo v opačném pořadí.
  const marks = [String(o ?? '').replace(/^(\s*\[[^\]]{1,90})$/, '$1]'), one, two].map(lead); // závorku občas nezavře
  const cil = marks.map((x) => x.cil).find(Boolean) || 0;
  const situace = o === undefined ? undefined : marks[0].text.trim();
  const goal = goalIn(draft); // „cíl dostat ji na kafe“ v poli není zpráva
  const kdo = marks.map((x) => x.kdo).find(Boolean);
  const [first, other] = [untag(one), untag(two)];
  const co = String(raw).toLowerCase(); const said = String(move || '').toLowerCase(); const tah = LONG[said] || said;
  const second = String(other || '').trim() && (String(better).toLowerCase() === 'b' || !String(first || '').trim());
  return {
    kind: ['email', 'profil', 'jine'].includes(co) ? co : 'chat',
    cizi: co === 'chat_kamarada' ? 'ano' : 'ne',
    podvod: co === 'podvod' ? 'ano' : 'ne',
    vztah: co === 'podvod' ? 'cizi' : whomOf(co) || 'nejasne',
    pauza: tah === 'oziv' ? 'ano' : 'ne',
    odkud: MOVES[tah] || 'nic_nechce',
    rozepsano: goal ? '' : draft || '',
    ...(goal ? { novy: goal.co, zadal: true } : {}),
    ...(cil ? { cil } : {}),
    ...(situace === undefined ? {} : { situace }),
    ...(kdo ? { kdo } : {}),
    ...(move === undefined ? {} : { tah }),
    ...(better === undefined ? {} : second ? { reply: other, jina: first } : { reply: first, jina: other }),
    ...rest,
  };
}

/**
 * Odpověď z rozepsaného JSON, jakmile je celé pole reply (je skoro na konci), u čtení snímku pole c (který ze dvou nápadů
 * platí). Nemusí se tak čekat, než model dopíše zbytek.
 * null = ještě není hotová, nebo na snímku není chat a je potřeba i to, co přijde po ní.
 */
export function earlyReply(text) {
  const m = text.match(/"(?:reply|c)"\s*:\s*"(?:[^"\\]|\\.)*"/); // uvozovky uvnitř zpráv jsou v JSON jako \", takže se to nesplete
  if (!m) return null;
  try {
    const data = widen(JSON.parse(`${text.slice(0, m.index + m[0].length)}}`));
    return data.reply.trim() && String(data.kind).toLowerCase() !== 'jine' ? { problem: '', ...data } : null;
  } catch { return null; }
}

const KNOWN = 40; // od kolika jeho zpráv člověka známe: popis, jak píše, se pak mění už jen málo
const WAIT = Number(process.env.CODEPSAT_WAIT) || 4500; // jak dlouho nejvýš čekat na odpověď s rozmyšlením (ms)

// Model píše pole vždycky ve stejném pořadí (viz REPLY v lib/prompt.mjs). Co už má hotové, se pozná podle názvu pole, které následuje.
// Uvozovky uvnitř zpráv jsou v JSON jako \", takže se to s textem z chatu nesplete.
const KIND_READ = /,\s*"last"\s*:/; // co na snímku je a komu se píše
const DRAFT_READ = /,\s*"draft"\s*:\s*"(?:[^"\\]|\\.)*"/; // zprávy a text v poli pro psaní (obě pole jsou celá)
const WHO_READ = /,\s*"tah"\s*:/; // o co jde a čí řádek ze zápisníku platí
const ALL_READ = /,\s*"(?:reply|a)"\s*:/; // celý rozbor
/** Co už model přečetl, jakmile došel k danému poli. include = brát i nalezenou část (celé pole draft). Jinak null. */
function readTo(text, mark, include = false) {
  const m = text.match(mark);
  if (!m) return null;
  try { const a = widen(JSON.parse(`${text.slice(0, m.index + (include ? m[0].length : 0))}}`)); return { ...a, last: lastOf(a) }; } catch { return null; }
}

/**
 * Je poslední zpráva v chatu stejná jako minule? (Na jedinou krátkou zprávu nad klávesnicí newSince nestačí.)
 * Dlouhou zprávu model při čtení zkracuje („…“) a pokaždé jinde: pak stačí, že ta zkrácená je začátek té druhé.
 */
export function sameLast(prev, now) {
  const [a, b] = [prev?.at(-1), now?.at(-1)];
  if (!a || !b || a.from !== b.from) return false;
  if ((isMark(a.text) && isMark(b.text)) || similarity(a.text, b.text, { min: 0.85 }) >= 0.85) return true;
  const cut = (t) => (/(?:…|\.\.\.)$/.test(t.trim()) ? t.replace(/[\s.…]+$/, '') : '');
  const starts = (x, y) => Boolean(x) && x.length >= 15 && x.length <= y.length && similarity(x, y, { start: true }) >= 0.85;
  return starts(cut(a.text), cut(b.text) || b.text) || starts(cut(b.text), cut(a.text) || a.text);
}

/** Když poslední zprávu v chatu napsal sám uživatel, vrátí z rozepsané odpovědi přečtené zprávy. Jinak null. */
export function lastIsMine(text) {
  const a = analysis(text);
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
/**
 * Má se teď cache zahřát? Žije hodinu od posledního použití (long), takže ji drží i běžný provoz a zahřívá se, jen když nikdo nic nechce.
 * Jedno načtení znovu stojí jako 40 zahřátí, proto se po den a půl bez jediné odpovědi přestane.
 * Bez hodinové paměti žije jen 5 minut a zahřívat je potřeba pořád: v noci (1–6 h) jen do dvou hodin od poslední odpovědi.
 */
const hourOf = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hour: '2-digit', hourCycle: 'h23' });
export function warmNow(now, used, asked, long = false) {
  if (long) return now - used >= 55 * 60 * 1000 && now - asked < 36 * 60 * 60 * 1000;
  if (now - used < 270 * 1000) return false;
  const hour = Number(hourOf.format(now));
  return hour < 1 || hour >= 6 || now - asked < 2 * 60 * 60 * 1000;
}

export function wholeEnd(last, full) {
  const end = tidyMessages(full, 12);
  const [a, b] = [last.at(-1), end.at(-1)];
  if (!(end.length > last.length && a && a.from === b.from && (similarity(a.text, b.text, { start: true }) >= 0.85 || (isMark(a.text) && isMark(b.text))) && sidesOk(last, end) !== false)) return last;
  // pečlivý přepis má u obrázků jen [fotka], co na nich je, ví rychlé čtení
  return end.map((m, i) => { const quick = last[last.length - (end.length - i)]; return quick && quick.from === m.from && isMark(quick.text) && isMark(m.text) ? { ...m, text: quick.text } : m; });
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

/** Co je v poli pro psaní: nedopsaná zpráva se dokončí, z hesla („7“) nebo pokynu („odmítni to slušně“) se zpráva napíše. */
const withDraft = (extra, draft) => {
  const d = String(draft || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  return d ? `${extra ? `${extra}\n\n` : ''}Uživatel už začal psát: „${d}“. Napiš z toho hotovou zprávu jeho stylem. Z hesla nebo pár slov udělej celou odpověď, která říká právě tohle, a nevracej je tak, jak jsou. Pokyn („odmitni to slusne“, „at vezme deku“) splň. Celou nebo nedopsanou větu jen dokonči a oprav překlepy, nic nepřidávej a nic nevynechávej. Když to napsal jiným jazykem, než kterým píše ten druhý, napiš to v jazyce toho druhého.` : extra;
};

/** Chat pár dní stojí: další zpráva ho má oživit. */
const withPause = (extra, pauza) => (pauza === 'ano' ? `${extra ? `${extra}\n\n` : ''}Od poslední zprávy uběhlo pár dní a ten druhý se neozval. Napiš lehkou zprávu, která konverzaci oživí: navaž na poslední téma, nebo přines něco nového. Žádné výčitky, „??“ ani vymyšlené výmluvy.` : extra);

const picture = (image) => ({ type: 'image', source: { type: 'base64', media_type: image.type, data: image.data } });

/** onUsage(spotřeba, model) se zavolá po každém volání modelu; počítá z toho přehled pro majitele. onSpare(proč), když musel zaskočit záložní model. */
export async function createAI({ onUsage = () => {}, onSpare = () => {}, log = () => {} } = {}) {
  // Odpovědi píše Haiku podle příručky od Opusu (lib/mozek). Na 200 nových chatech by šlo rovnou odeslat 84 % odpovědí,
  // bez příručky 80 %. Sonnet měl na stovce z nich 88 % proti 83 %, ale stojí zhruba desetkrát víc (prosinec 2026).
  const model = modelId(process.env.CODEPSAT_MODEL) || 'claude-haiku-5-5';
  // Přepis chatu zůstává na Haiku, i když se psaní přepne. Popis, jak člověk píše a reaguje, i vyzkoušení na webu píše hlavní model.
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
  // Záloha pro ně: když takový model selže nebo do 2,5 s nezačne psát, dostane totéž Sonnet 5.5, který předem nepřemýšlí,
  // a platí, co je dřív hotové. Kdo drží tlačítko, nečeká na jedno dlouhé přemýšlení a přepnutí modelu nemůže odpovědi rozbít.
  const SPARE = 'claude-sonnet-5-5';
  const SLOW = Number(process.env.CODEPSAT_SLOW) || 2500; // z 320 měření začal psát nejpozději po 1,7 s, z dřívějších 65 po 2,8 s
  // Silnější model než Haiku zvládne na jeden zátah i chat, kde naposled psal uživatel, a chat, který pár dní stojí. Haiku si v nich
  // pletl strany, proto se ptal dvakrát a čekalo se o 1,5 s déle. CODEPSAT_DVE_KOLA=1 druhé kolo vrátí.
  const oneGo = !/haiku/.test(model) && process.env.CODEPSAT_DVE_KOLA !== '1';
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

  // Paměť zadání (prompt caching) na 5 minut: zápis stojí 1,25× běžného vstupu, každé čtení desetinu (u Sonnetu dvacetinu) a čtení ji
  // prodlouží. Zadání pod 512 tokenů se do ní nevejdou (API je prostě nenechá).
  // Zápis se ale vyplatí, jen když do 5 minut přijde další požadavek se stejným zadáním. První po klidu proto jde bez paměti
  // (1× místo 1,25×), při provozu už s ní.
  const lastUse = new Map();
  const cached = (by, system) => {
    if (system.length <= 2000) return false;
    const key = `${by}|${system.length}|${system.slice(0, 80)}`;
    const now = Date.now();
    const recent = now - (lastUse.get(key) || 0) < 5 * 60 * 1000;
    lastUse.set(key, now);
    return recent;
  };
  const NAMES = new Map([[REPLY, 'odpoved'], [REPLY_TEXT, 'odpoved-z-textu'], [REPLY_MINE, 'dalsi-zprava'], [READ, 'prepis'], [STYLE, 'styl'], [NOTE, 'zapisnik'], [NOTE_SAME, 'zapisnik'], [CTENI, 'rozbor-cteni'], [ROZBOR, 'rozbor'], [TY, 'hra'], [LOOK, 'profil']]);

  // Hlavní zadání odpovědi (přes 10 000 tokenů) má paměť na hodinu: zápis stojí 2×, čtení dvacetinu a každé použití ji o hodinu prodlouží.
  // Když zrovna nikdo nic nechce, zahřeje se jednou za hodinu krátkým voláním. První odpověď po klidu tak nečeká na zpracování zadání.
  // S pětiminutovou pamětí se muselo zahřívat každé 4,5 minuty a při stovce odpovědí denně to dělalo čtvrtinu všech nákladů.
  // CODEPSAT_WARM=0 zahřívání vypne, CODEPSAT_HODINA=0 vrátí pětiminutovou paměť.
  const WARM = process.env.CODEPSAT_WARM !== '0';
  const warmOn = (by, task) => WARM && by === model && task === REPLY;
  let hour = process.env.CODEPSAT_HODINA !== '0';
  const keep = (long) => ({ cache_control: { type: 'ephemeral', ...(long && hour && { ttl: '1h' }) } });
  // Zadání je v paměti dvakrát: s pravidly zápisníku (BOOK) pro ty, koho už známe, a samotné pro nové lidi. Každé zahřátí stojí přes 2 haléře,
  // tak se samotné drží jen den a půl po tom, co přišel někdo nový. Zápis toho delšího uloží i to kratší.
  const used = { main: 0, book: 0 }; // kdy se naposledy použilo
  const asked = { main: 0, book: Date.now() }; // kdy naposledy někdo chtěl odpověď
  let warned = 0; // kdy se naposledy psalo do logu, že zahřívání nejde
  let lost = 0; // jak často zadání při zahřátí v paměti nebylo, i když mělo
  if (WARM) {
    // Jeden token odpověď vždycky utne (truncated), to je v pořádku. Cokoli jiného znamená, že paměť zahřátá není.
    const cold = (e) => {
      if (['truncated', 'bad_json'].includes(e.code)) return;
      if (e.code === 'bad_request' && hour && /ttl|cache_control/i.test(e.message)) hour = false; // bez hodinové paměti to pojede dál
      if (Date.now() - warned < 3600 * 1000) return;
      warned = Date.now();
      log(`zahřívání paměti nejde: ${e.code} (${e.message}), první odpověď po klidu bude pomalejší`);
    };
    const ping = async (more) => {
      const tab = [];
      await ask(REPLY, [{ type: 'text', text: 'Jen zahřátí, odpověz prázdně.' }], { level: effort, maxTokens: 1, by: model, warm: true, more, tab }).catch(cold);
      return tab[0]?.usage;
    };
    /** Po zahřátí v běhu má zadání v paměti ještě být. Když opakovaně není, hodina se neprodlužuje a platil by se pořád zápis: zpátky na 5 minut. */
    const rewarm = async (more) => {
      const u = await ping(more);
      if (!u || !hour) return;
      if (u.cache_read_input_tokens > 0) lost = Math.max(0, lost - 0.3);
      else if (u.cache_creation_input_tokens > 0) lost += 1;
      if (lost < 2) return;
      hour = false;
      log('zahřívání paměti: hodinová paměť se neprodlužuje, zpátky na pětiminutovou');
    };
    setTimeout(() => ping(BOOK), 3000).unref?.();
    setInterval(() => {
      const now = Date.now();
      if (warmNow(now, used.book, asked.book, hour)) rewarm(BOOK);
      if (asked.main && warmNow(now, used.main, asked.main, hour)) rewarm();
    }, 10 * 1000).unref?.();
  }

  // Naučený styl i poznámky o lidech se po každém podržení o kousek změní a změněný text by se platil znovu celý. Dokud si člověk píše,
  // dostává je proto AI pořád stejné: API si je 5 minut pamatuje a další podržení je platí dvacetinou. Po pauze se vezmou čerstvé.
  const texts = new Map(); // člověk, o jaký text jde a podle čeho vznikl → { value, at, since }
  setInterval(() => { for (const [key, x] of texts) if (Date.now() - x.at > 5 * 60e3) texts.delete(key); }, 60e3).unref?.();
  const steady = (key, make) => {
    const now = Date.now();
    const old = texts.get(key);
    const x = old && now - old.at < 280e3 && now - old.since < 3600e3 ? old : { value: make(), since: now };
    texts.set(key, { ...x, at: now });
    return x.value;
  };
  /**
   * Jak člověk píše: { known = popis, hint = co k němu platí jen v téhle odpovědi }. Popis je ke každé odpovědi stejný, smích a emoji jsou v něm
   * jen u toho, kdo je píše běžně. Koho ještě moc neznáme, dostane vždycky ten nejnovější popis, u něj každá zpráva navíc pomůže ({} = napsat čerstvý).
   */
  const styleOf = (who, style, spice) => {
    if (!who || !style?.text || allMessages(style).length < KNOWN) return {};
    const own = ownMessages(style);
    const usual = usualSpice(own);
    return { known: steady([who, 'styl', style.at].join('|'), () => styleText(style, usual)), hint: spiceHint(own, spice, usual) };
  };
  /**
   * Poznámky o lidech: { people = řádky, které se opakují stejné, fresh = kdo mezitím přibyl }. Kvůli novému člověku se nepíšou celé znovu,
   * platily by se pak znovu i s popisem za nimi. Co přibylo k ostatním, je zrovna vidět v chatu.
   */
  const bookOf = (who, lide) => {
    const lines = linesOf(lide);
    if (!who || !lines.length) return { people: lines, fresh: [] };
    const tag = (r) => `${r.id}|${r.kde?.length}`;
    const key = [who, 'lide'].join('|');
    const make = () => ({ lines, tags: new Set(lide.filter((r) => linesOf([r]).length).map(tag)) });
    let kept = steady(key, make);
    // koho uživatel smazal, nesmí AI dostat už ani jednou: zápisník se kvůli tomu napíše celý znovu
    if ([...kept.tags].some((t) => !lide.some((r) => t.startsWith(`${r.id}|`)))) { texts.delete(key); kept = steady(key, make); }
    return { people: kept.lines, fresh: linesOf(lide.filter((r) => !kept.tags.has(tag(r)))) };
  };
  /** Učení se vypnulo nebo se zapomnělo na člověka: ať to nezůstane ani tady. */
  const forget = (who) => { for (const key of texts.keys()) if (key.startsWith(`${who}|`)) texts.delete(key); };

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
      timer = setTimeout(() => { if (begun) timer = setTimeout(() => go('nedopsal včas'), SLOW); else go('přemýšlí moc dlouho'); }, SLOW);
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
  // more = druhá část systémového zadání, jen když ji chat potřebuje (BOOK).
  async function call(task, content, { level, maxTokens, signal, early, think = false, by = model, tab, warm = false, begin, more }) {
    if (by === model && task === REPLY) { const key = more ? 'book' : 'main'; used[key] = Date.now(); if (!warm) asked[key] = used[key]; }
    let message;
    const t0 = Date.now();
    let first = 0; // kdy přišel první kousek odpovědi (rychlost se pak vidí v logu)
    try {
      const fallback = FALLBACK.includes(by);
      const extra = fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {};
      const brief = later(by) && !think;
      const main = warm || warmOn(by, task);
      const stream = (fallback ? client.beta.messages : client.messages).stream({
        ...extra,
        model: by,
        max_tokens: later(by) && !warm ? maxTokens + ROOM : maxTokens, // vejde se i krátké přemýšlení; zahřívání má napsat jen jeden token
        output_config: { effort: brief ? effort : level, format: { type: 'json_schema', schema: later(by) ? laterShape(task.schema) : task.schema } },
        ...(think ? {} : noThink(by)),
        system: [
          { type: 'text', text: brief ? `${task.system}\n\n${BRIEF}` : task.system, ...((main || task === ROZBOR || cached(by, task.system)) && keep(main)) }, // rozbor i otázky po něm musí začínat úplně stejně
          ...(more ? [{ type: 'text', text: more, ...(main && keep(true)) }] : []),
        ],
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
      try { return { data: widen(JSON.parse(text)), usage: message.usage, by }; } catch { /* zkusí se ještě všechno dohromady */ }
    }
    throw new AIError('bad_json', 'Model vrátil nečitelnou odpověď.');
  }

  /**
   * Jeden screenshot → jedna odpověď ve stylu uživatele.
   * tone = tón z nastavení, style = co se codepsat o psaní naučil, shown = co v tomhle chatu dostal a nesedlo mu to.
   * seen = co bylo na snímku před chvílí a co na to dostal { last, texts, info, same }. Jestli v chatu od té doby nic nepřibylo
   * (same = je to vidět už z obrázku), chce jiný nápad: r.same = true. Jinak se starý návrh do odpovědi nedostane.
   * seen.next = druhý nápad, který model napsal už minule (r.next minulé odpovědi). Když je, pošle se hned, bez dalšího volání.
   * wide = snímek na šířku (z počítače).
   * big = větší verze snímku, když je image zmenšený. Když to je fotka cizího telefonu, přečte se z ní (písmo na ní bývá malé).
   * last = posledních pár zpráv i s tím, kdo je poslal (podle toho se pak pozná, jestli čtení sedělo).
   * style.lide = zápisník o lidech (lib/zapisnik.mjs), AI si z něj vybere řádek podle jména na snímku.
   * recent = co z koření (smích, emoji, slova) bylo v posledních odpovědích téhle zkratky, viz lib/spice.mjs. who = otisk zkratky.
   * advice = co v jaké chvíli vychází podobným lidem (lib/podobni.mjs).
   * looked = čí profil nebo příběh měl otevřený před chvílí [{ co, navrh }]: v chatu s novou shodou je vidět jen jméno.
   * cile = o co mu v kterém druhu chatu nebo situaci jde (style.cile, lib/cile.mjs). Cíle u lidí jsou v zápisníku (style.lide).
   */
  // smartOk = false: silnější model se pro tuhle odpověď nepoužije (např. zkušební odpovědi zdarma, když to majitel vypne).
  async function reply(input, { signal, spent = [] } = {}) {
    const { image, big, tone, style, cile, shown, seen, wide, about, earlier, recent = [], who, advice, looked, smartOk = true } = input;
    if (signal?.aborted) throw new AIError('aborted', 'Zrušeno.');
    const another = () => other(input, { signal, spent });
    const retry = (more) => reply({ ...input, ...more }, { signal, spent });
    if (seen?.same) return another();
    const useSmart = Boolean(smart && smart !== model && smartOk);
    let route = nameOf(model); // kudy odpověď šla, kvůli logu
    const writer = nameOf(useSmart ? smart : model); // kdo píše druhé kolo
    let by = model; // který model odpověď opravdu napsal
    const spice = spiceFor(ownMessages(style), recent);
    // V prázdném chatu nejde podle zpráv poznat, že je pořád ten samý (třeba když přes jméno visí oznámení). Ať nepřijde znovu to samé.
    const had = !shown?.length && seen && !seen.last?.length ? seen.texts : shown;
    const { people, fresh } = bookOf(who, style?.lide); // co víme o lidech, se kterými si píše
    const goals = goalsFor(cile, goalRows(style?.lide)); // o co mu v kterém chatu jde
    const { known, hint: maySpice } = styleOf(who, style, spice);
    const { before, book, after } = requestParts({ tone, style, known, hint: maySpice, shown: had, wide, about, spice, earlier, people, fresh, advice, looked, goals: goalLines(goals) });
    const kept = (text, on) => (text ? [{ type: 'text', text, ...(on && keep()) }] : []);
    const content = [...kept(book, who), ...kept(before, known), picture(image), { type: 'text', text: after }];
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
    const rules = people.length || style?.bezLidi || goals.length ? { more: BOOK } : {}; // pravidla zápisníku a cílů jen k nim, noví lidé mají zadání beze změny
    const named = people.length > 0 || goals.some((g) => g.row); // je tu něco, co platí jen pro určitého člověka
    /** Čí řádek platí. null = AI použila poznámky nebo cíl někoho, s kým tenhle chat podle kódu není. undefined = nic takového nepoužila. */
    const whose = (a) => {
      // Jméno napsané navíc (u cíle pro druh chatu, nebo u někoho, kdo v zápisníku vůbec není) nic neznamená. Jestli v odpovědi něco cizího je, ukážou stopy níž.
      if (!a.kdo) return undefined;
      const ok = !forFriend(a) && claimed(style.lide, a.kdo, a.last, earlier);
      return ok || (a.cil || !hasNamesake(style.lide, a.kdo) ? undefined : null);
    };
    const full = think ? ask(REPLY, content, { ...settings, ...rules, think: true, early: earlyReply, signal: until(stopFull) }) : null;
    const pasted = (d) => pastedOurs(d, [...(shown || []), ...(seen?.texts || [])]);
    // V chatu od minulého návrhu nic nepřibylo (ani vlastní rozepsaný text). Pozná se to jednou, hned jak jsou zprávy přečtené.
    let compared = !seen;
    let sized = false; // jestli už se ví, že malý snímek stačí
    let checked = false; // jestli se už ověřilo, čí řádek ze zápisníku platí
    const nothingNew = (a) => {
      if (!a || (a.zadal && a.novy !== seen.info?.cil)) return false; // do pole právě napsal, o co mu tu jde
      const added = newSince(seen.last, a.last);
      if (added?.length === 0 && (!String(a.rozepsano || '').trim() || pasted(a.rozepsano))) return true;
      // Klávesnice posunula chat a v poli je náš minulý návrh: s připraveným druhým nápadem netřeba čekat na druhé kolo.
      return Boolean(seen.next?.reply) && !(added?.length > 0) && pastedOurs(a.rozepsano, seen.texts) && sameLast(seen.last, a.last);
    };
    // V poli je náš minulý návrh, ale z pár krátkých zpráv nejde poznat, jestli v chatu něco přibylo: ať nepřijde znovu ten samý.
    // Když něco přibylo určitě, může být ten samý návrh pořád správně.
    // Návrh v poli vznikl z jeho slova („7“ → „můžu od 7“) a nesedl mu: to slovo platí dál, dokud je v chatu poslední ta samá zpráva.
    const hint = (a) => (seen?.info?.rozepsano && sameLast(seen.last, tidyMessages(a.last, 5)) ? seen.info.rozepsano : '');
    const offered = (last, ours) => (!shown?.length && ours && seen && (newSince(seen.last, last) === null || sameLast(seen.last, last)) ? seen.texts : shown);
    const quick = ask(REPLY, content, {
      ...settings, ...rules, think: false, signal: until(stopQuick), early: (text) => {
        if (big && !sized && KIND_READ.test(text)) {
          sized = true;
          if (forFriend(readTo(text, KIND_READ))) return { stop: true, big: true };
        }
        if (!compared && DRAFT_READ.test(text)) {
          compared = true;
          if (nothingNew(readTo(text, DRAFT_READ, true))) return { stop: true, same: true };
        }
        // napsal, že chat je s někým, kdo to podle kódu není: dál ho nenechat psát, stejně by to bylo o jiném člověku
        if (named && !checked && WHO_READ.test(text)) {
          checked = true;
          const a = readTo(text, WHO_READ);
          if (a && whose(a) === null) return { stop: true, mixed: true };
        }
        const mine = !oneGo && lastIsMine(text);
        if (mine) return { stop: true, ...mine };
        const a = analysis(text);
        if (a) theirs();
        // v poli je náš minulý návrh: napsat znovu z textu chatu, bez něj
        if (a && pasted(a.rozepsano)) return { stop: true, smart: true, ...a, rozepsano: hint(a), ours: true };
        if (a && ((useSmart && wantsSmart(a)) || (!oneGo && wantsRevive(a)))) return { stop: true, smart: true, ...a };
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
    if (data.big) return retry({ image: big, big: null });
    if (data.same) return another();
    let row = null; // čí řádek ze zápisníku pro tenhle chat platí
    if (named && !data.mixed && !data.stop) {
      const last = lastOf(data);
      const ok = whose({ ...data, last }) ?? (!forFriend(data) && claimed(style.lide, data.kdo, last, earlier));
      row = (ok && ok.row) || null;
      if (!ok) { // zápisník nepřiznal, ale něco z něj v odpovědi je: takový nápad se nepošle
        const known = [...last, ...(earlier || [])].map((m) => m.text).concat(data.rozepsano, about);
        const scene = last.length ? '' : data.situace; // profil, příběh nebo prázdný chat: zprávy tu nejsou, co na obrazovce je, ví jen odsud
        const from = (t, strict) => traces(t, style.lide, known, { strict, scene });
        if (data.kdo && !data.cil && hasNamesake(style.lide, data.kdo)) data = { mixed: true };
        else if (data.smart) data = from(data.situace) ? { ...data, situace: '' } : data;
        else if (from(data.reply)) data = String(data.jina || '').trim() && data.tah !== 'ano_ne' && !from(data.jina, true) ? { ...data, reply: data.jina, jina: '' } : { mixed: true };
        else if (from(data.jina)) data = { ...data, jina: '' };
      }
    }
    if (data.mixed) {
      const clean = await retry({ style: { ...style, lide: null, bezLidi: true } });
      return { ...clean, route: `${clean.route}-bez-zapisniku` };
    }
    // Profil, který měl otevřený předtím, patří jen k prázdnému chatu s tím samým člověkem. Samotný pokyn nestačil: „Teta Sylva“ dostala zprávu pro Sylvu ze seznamky.
    if (looked?.length && !data.stop && !data.smart) {
      const last = lastOf(data);
      const right = last.length ? [] : looked.filter((x) => sameLook(x.co, data.situace));
      const wrong = looked.filter((x) => !right.includes(x));
      const free = [...last, ...(earlier || [])].map((m) => m.text).concat(data.rozepsano, about, right.map((x) => x.co));
      if (wrong.length && [data.reply, data.jina, last.length ? '' : data.situace].some((t) => fromLook(t, wrong, free))) return retry({ looked: right });
    }
    // který cíl platí: ten, co si právě napsal do pole, jinak ten, co k tomuhle chatu vybrala AI
    const goal = forFriend(data) ? '' : data.zadal ? data.novy : goalOf(goals, { nr: data.cil, row, named: Boolean(data.kdo), whom: whomOf(data.vztah) })?.co || '';
    const set = data.zadal && !forFriend(data) ? { co: data.novy } : null;
    // i odpověď s rozmyšlením mohla vzít vložený návrh za rozepsanou zprávu
    if (!data.smart && !data.stop && pasted(data.rozepsano)) data = { ...data, smart: true, rozepsano: hint(data), ours: true };
    // chat přečetla, ale nic nenapsala: zkusí to ještě jednou z textu, ať člověk nemusí držet tlačítko znovu
    if (!data.stop && !data.smart && String(data.kind).toLowerCase() === 'chat' && !String(data.reply || '').trim()) {
      const read = lastOf(data);
      if (read.length) data = { ...data, last: read, ...(read.at(-1).from === 'me' ? { stop: true } : { smart: true }) };
    }
    if (data.smart) {
      // Haiku chat přečetl a rozebral, odpověď napíše silnější model jen z textu. Když selže, napíše ji Haiku ze stejného textu.
      const { ours, ...a } = data;
      const last = tidyMessages(a.last, 5);
      const turns = textTurns(last, a, withPause(withDraft(replyRequest({ ...own(a, { tone, style, about }), shown: offered(last, ours), said: ours && a.rozepsano, mine: true, whom: a.vztah, spice, them: lineOf(row), advice, goal }), a.rozepsano), a.pauza), usualFor(own(a, { style }).style, a.vztah));
      const write = (m) => ask(REPLY_TEXT, turns, { ...settings, think: false, by: m, early: earlyReply });
      route = `${writer}-text${a.pauza === 'ano' ? '-pauza' : ''}`;
      ({ data, usage, by } = await (useSmart ? write(smart).catch((e) => (e.code === 'aborted' ? Promise.reject(e) : write(model))) : write(model)));
      data = { kind: 'chat', problem: '', ...a, ...data, smart: false, stop: false };
    }
    if (data.stop) {
      const ours = pasted(data.rozepsano);
      const draft = ours ? hint(data) : data.rozepsano;
      const again = mineTurns(data.last, withPause(withDraft(replyRequest({ ...own(data, { tone, style, about }), shown: offered(data.last, ours), said: ours && draft, mine: true, whom: data.vztah, spice, goal }), draft), data.pauza), data.lang, data.vztah, usualFor(own(data, { style }).style, data.vztah), data.situace);
      const { last, lang, vztah, cizi } = data;
      for (let i = 0; i < 2; i += 1) { // prázdná odpověď se občas stane, tak to zkusíme ještě jednou
        // tenhle případ (naposled psal uživatel) byl pro Haiku nejtěžší, píše ho proto silnější model
        route = `${writer}-dalsi-zprava`;
        ({ data, usage, by } = await (useSmart ? smartAsk(REPLY_MINE, again, { ...settings, level: 'medium', early: earlyReply }) : ask(REPLY_MINE, again, { ...settings, level: 'medium', early: earlyReply, by: model })));
        if (data.reply?.trim()) break;
      }
      data = { kind: 'chat', problem: '', ...data, last, lang, vztah, cizi };
    }
    return { ...finish(data, { usage, spent, route: data.kdo && row && !goal ? `${route}-zapisnik` : route, by, spice, row, goal, ...own(data, { style, about }) }), set };
  }

  /** Úprava odpovědi od modelu (styl, sliby, rozepsaný text) a co se vrací serveru. */
  function finish(data, { usage, spent, route, by, style, about, spice, row, goal = '' }) {
    const last = lastOf(data);
    const mine = last.filter((m) => m.from === 'me').map((m) => m.text);
    const theirs = last.filter((m) => m.from === 'them').at(-1)?.text;
    const email = String(data.kind).toLowerCase() === 'email';
    const draft = String(data.rozepsano || '').replace(/\s+/g, ' ').trim(); // co uživatel sám rozepsal, platí jako jeho slova
    const facts = [...mine, about, draft, lineOf(row), goal].filter(Boolean); // co stojí v cíli, napsal uživatel sám
    const personal = String(data.odkud).toLowerCase() === 'vi_jen_uzivatel'; // ptali se na něco, co ví jen uživatel
    const scam = String(data.podvod).toLowerCase() === 'ano';
    // Otázka na ano, nebo ne: první návrh řekne ano, druhý ne, a uživatel si podržením vybere. Pojistka proti slibům tu neplatí.
    const either = data.tah === 'ano_ne' && !email && !draft && !scam && Boolean(String(data.jina || '').trim());
    const guard = personal && !either;
    const whom = whomOf(data.vztah);
    const samples = ownMessages(style, whom);
    const chat = [...last.map((m) => m.text), data.situace].filter(Boolean);
    /** Návrh od modelu → zpráva tak, jak by ji napsal uživatel. other = čím ho nahradit, kdyby za uživatele něco sliboval. */
    const polish = (idea, other = []) => {
      if (email) return tidyMail(idea);
      const said = tidyReply(idea);
      const safe = guard ? safer(said, other.map(tidyReply), theirs, facts) : said;
      const text = fit(guard && !draft ? uncommit(safe) : safe, mine, samples, langOf(data.lang), draft);
      return draft ? text : calm(text, spice); // co si uživatel sám rozepsal, to se neubírá
    };
    const made = polish(data.reply, [data.jina].filter(Boolean));
    const shaped = keepDraft(made, draft);
    // Druhý nápad počká na další podržení ve stejném chatu. Jen když je opravdu jiný a nic za uživatele neslibuje.
    // U podvodu ne: tam se má jen odmítnout a oznámení má pokaždé varovat.
    const spareIdea = email || draft || scam || !data.jina || (guard && promises(tidyReply(data.jina), theirs, facts)) ? '' : polish(data.jina);
    const foreign = forFriend(data); // chat kamaráda: neučí se z něj a oznámení to řekne
    return {
      readable: String(data.kind).toLowerCase() !== 'jine',
      email,
      whom,
      problem: tidyReply(data.problem).slice(0, 160), // jde do oznámení: krátce, i kdyby model napsal román
      reply: shaped,
      // „mám ho“ a „nemám ho“ jsou si skoro stejné, a přitom je to přesně ten opak, který má přijít
      next: spareIdea && similarity(spareIdea, shaped) < (either ? 1 : 0.7) ? { reply: spareIdea, used: usedIn(spareIdea, chat), whom, personal, foreign, model: by, ...(either ? { half: true } : {}) } : null, // half = opak k tomu, co přišlo teď: ze zdarma se podruhé neodečte
      used: email ? null : usedIn(shaped, chat), // co z koření v ní je: příští odpověď ho podle toho dostane míň
      route,
      model: by,
      trimmed: shaped !== made, // kontrola překladu něco ořízla (poděkování, podpis)
      last,
      usage,
      spent,
      personal,
      either, // odpověď říká ano (nebo ne) a při dalším podržení přijde opak: oznámení to připomene
      scam, // vypadá to na podvod
      empty: !email && !last.length && !foreign && String(data.kind).toLowerCase() !== 'jine', // na obrazovce není žádná zpráva: profil, příběh, nebo prázdný chat
      match: !last.length && /shod|spojen|prázdný chat/i.test(String(data.situace)) && !/profil|příběh/i.test(String(data.situace)), // a tohle je ten prázdný chat s novou shodou
      // rozbor chatu z prvního čtení: při dalším podržení ve stejném chatu se z něj napíše jiný návrh bez nového čtení snímku
      info: email || String(data.kind).toLowerCase() !== 'chat' ? null : {
        kind: 'chat', last, lang: langOf(data.lang), vztah: data.vztah, turn: last.at(-1)?.from === 'me' ? 'me' : 'them', situace: data.situace, uz_rekl: data.uz_rekl,
        odkud: data.odkud, tah: data.tah, rozepsano: data.rozepsano, pauza: data.pauza, podvod: data.podvod, cizi: data.cizi, problem: '',
        ...(row ? { row: row.id } : {}), // čí řádek ze zápisníku platí i pro další návrh
        ...(goal ? { cil: goal } : {}), // a o co mu v tomhle chatu jde
      },
      foreign,
    };
  }

  /**
   * Jiný nápad do chatu, kde od minula nic nepřibylo. Ten první už model napsal zároveň s předchozí odpovědí (next), takže přijde
   * hned a nic nestojí. Další se píšou z textu. E-mail a profil nemají rozbor, ze kterého by šel napsat, ty se čtou znovu.
   */
  async function other({ image, big, seen, wide, ...settings }, opts) {
    if (opts?.signal?.aborted) throw new AIError('aborted', 'Zrušeno.');
    if (seen.next?.reply) return { readable: true, email: false, problem: '', route: 'predem', free: Boolean(seen.same), trimmed: false, last: seen.last, info: seen.info, usage: null, spent: opts.spent, scam: false, ...seen.next, next: null, same: true };
    const r = seen.info && seen.last?.length && await again({ ...settings, info: seen.info, full: seen.full, shown: seen.texts }, opts).catch((e) => (e?.code === 'aborted' ? Promise.reject(e) : null));
    return { ...(r?.reply ? r : await reply({ ...settings, image, big, wide, shown: seen.texts }, opts)), same: true };
  }

  /**
   * Další podržení ve stejném chatu: jiný návrh jen z textu, který se přečetl minule.
   * Snímek se znovu nečte, takže se nemůže splést s vloženou odpovědí v poli ani s oznámením přes obrazovku.
   */
  async function again({ info, full, tone, style, shown, about, earlier, recent = [], advice, smartOk = true }, { signal, spent = [] } = {}) {
    const useSmart = Boolean(smart && smart !== model && smartOk);
    const settings = { level: effort, maxTokens: 1500, signal, tab: spent };
    ({ tone, style, about } = own(info, { tone, style, about }));
    const spice = spiceFor(ownMessages(style), recent);
    const said = String(info.rozepsano || '').trim(); // co si minule napsal do pole, platí dál: chce to říct jinak, ne říct něco jiného
    const row = (style?.lide || []).find((r) => r.id === info.row);
    const them = lineOf(row);
    const extra = withPause(withDraft(replyRequest({ tone, style, shown, said, mine: true, about, whom: info.vztah, spice, earlier, them, goal: info.cil, advice: info.last?.at(-1)?.from === 'them' && !forFriend(info) ? advice : '' }), said), info.pauza);
    const last = tidyMessages(info.last, 5);
    const talk = wholeEnd(last, full);
    const usual = usualFor(style, info.vztah);
    let data; let usage; let route; let by;
    if (last.at(-1)?.from === 'me') {
      route = `${nameOf(useSmart ? smart : model)}-znovu-dalsi-zprava`;
      const turns = mineTurns(talk, extra, info.lang, info.vztah, usual, info.situace);
      ({ data, usage, by } = await (useSmart ? smartAsk(REPLY_MINE, turns, { ...settings, level: 'medium', early: earlyReply }) : ask(REPLY_MINE, turns, { ...settings, level: 'medium', early: earlyReply, by: model })));
    } else {
      const strong = useSmart && (wantsSmart(info) || wantsRevive(info));
      route = `${nameOf(strong ? smart : model)}-znovu`;
      const turns = textTurns(talk, info, extra, usual);
      const write = (m) => ask(REPLY_TEXT, turns, { ...settings, by: m, early: earlyReply });
      ({ data, usage, by } = await (strong ? write(smart).catch((e) => (e.code === 'aborted' ? Promise.reject(e) : write(model))) : write(model)));
    }
    return finish({ ...info, ...data, last, kind: 'chat' }, { usage, spent, route, by, style, about, spice, row, goal: info.cil });
  }

  /** Přepis chatu ze snímku do textu. Nikdo na něj nečeká, takže si model může dát víc práce. */
  async function read({ image, reply: suggested, wide }, { signal } = {}) {
    const content = [picture(image), { type: 'text', text: readRequest({ reply: suggested, wide }) }];
    const { data, usage } = await ask(READ, content, { level: 'low', maxTokens: 4000, signal, by: reader, think: false });
    return {
      kind: String(data.kind).toLowerCase(),
      app: String(data.app).toLowerCase(),
      title: String(data.title || '').replace(/\s+/g, ' ').trim().slice(0, 120) || null, // s kým si píše
      messages: tidyMessages(data.messages, 40, 3000), // e-mail je jedna dlouhá zpráva
      names: (Array.isArray(data.names) ? data.names : []).map((n) => String(n).trim()).filter(Boolean),
      private: data.private !== false, // radši neuložit, když si model není jistý
      usage,
    };
  }

  /**
   * Co si o druhé straně zapsat, ať na to jde za pár dní navázat. known = co o ní v zápisníku už je. Vrací, co v něm má být teď.
   * Snímek dostane taky: v přepisu nejsou dny a časy mezi zprávami, a bez nich by „zítra“ vyšlo na špatný den.
   * image = snímek, nebo dva (začátek a konec rozhovoru). maybe = kdo by to mohl být z jiné appky (lib/zapisnik.mjs), pak vrací i stejny a dukaz.
   * Chvilku přemýšlí: bez toho pletl, kdo komu dluží a co je domluvené. Stojí to asi půl haléře a nikdo na to nečeká.
   */
  async function note({ image, messages, who, known, maybe, now = new Date() }, { signal } = {}) {
    const images = [image].flat().filter(Boolean);
    const content = [...images.map(picture), { type: 'text', text: noteRequest({ messages, who, known, maybe, today: dayOf(now), images: images.length }) }];
    const write = (level) => ask(maybe ? NOTE_SAME : NOTE, content, { level, maxTokens: 4000, signal, by: reader, think: true });
    let { data, usage } = await write('medium');
    // Jestli se model předem zamyslí, si vybírá sám. Bez toho plete, kdo co udělá, a vynechává dny, proto se to pak napíše ještě jednou.
    if (usage?.output_tokens_details?.thinking_tokens === 0) ({ data, usage } = await write('high'));
    return { veci: Array.isArray(data.veci) ? data.veci : [], stejny: String(data.stejny || '').toLowerCase(), dukaz: String(data.dukaz || '').trim(), usage };
  }

  /** Vyzkoušení na úvodní stránce: text = co člověk napsal, scene = ukázková konverzace. */
  async function tryOut({ text, tone, scene }, { signal } = {}) {
    const turns = tryTurns(text, replyRequest({ tone, mine: true }), scene);
    // vyzkoušení na webu je první dojem, píše ho proto silnější model (bez rozmýšlení, ať je to rychlé)
    const { data, usage } = await ask(tryTask(scene), turns, { level: effort, maxTokens: 600, signal, early: earlyReply, by: model });
    return { reply: fit(SCENES[scene]?.mail ? tidyMail(data.reply) : uncommit(tidyReply(data.reply)), [text]), usage };
  }

  /** Čeho se jde chytit na profilu nebo v příběhu, jako jeden řádek „Soňa, Tinder: kaktus má vlastní židli / krmí lamu“. null = není tam nic. */
  async function look({ image }, { signal } = {}) {
    const { data } = await ask(LOOK, [picture(image), { type: 'text', text: lookRequest() }], { level: 'low', maxTokens: 700, signal, by: reader, think: false });
    const line = (v, max) => String(v ?? '').replace(/[\s:]+/g, ' ').trim().slice(0, max);
    const things = (Array.isArray(data.veci) ? data.veci : []).map((v) => line(v, 90)).filter(Boolean).slice(0, 6);
    return line(data.kdo, 40) && things.length ? `${line(data.kdo, 40).replace(/,/g, '')}, ${line(data.appka, 20).replace(/,/g, '') || 'Seznamka'}: ${things.join(' / ')}` : null;
  }

  /** Hra na /ty: ke každé z pěti odpovědí druhá, jakou by poslal ten samý člověk. Když jednu opíše, zkusí to ještě jednou. */
  async function mimic(answers, { signal } = {}) {
    for (let i = 0; i < 2; i += 1) {
      const { data } = await ask(TY, [{ type: 'text', text: tyRequest(answers) }], { level: effort, maxTokens: 900, signal, by: model });
      const made = answersOf(data, answers);
      if (made) return made;
    }
    throw new AIError('bad_json', 'Druhé odpovědi se nepovedly.');
  }

  /** Popis toho, jak člověk píše a co na návrzích mění, z jeho vlastních zpráv a z osudů posledních návrhů. */
  async function style({ messages, cases }, { signal } = {}) {
    // Píše ho hlavní model, ne levné čtení. Na 144 situacích (24 vymyšlených lidí, dva porotci) zněly odpovědi podle Haiku jako ten člověk
    // v 75 a 80 případech ze sta, podle Sonnetu v 77 a 84, a to i když Haiku předem dlouho přemýšlelo; bez přemýšlení prohrálo o osm až deset.
    // Vzniká jednou za čas a nikdo na něj nečeká, proto se smí i chvilku přemýšlet.
    const { data, usage } = await ask(STYLE, styleRequest({ messages, cases }), { level: 'low', maxTokens: 1200, signal, by: model, think: true });
    const gender = String(data.gender).toLowerCase();
    // delší text se uřízne za celou větou
    const line = (v, max) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return t.length <= max ? t : t.slice(0, max).replace(/[^.!?]*$/, '').trim() || t.slice(0, max); };
    const reakce = Object.fromEntries(Object.keys(REACTS).map((k) => [k, line(data.reakce?.[k], 160)]).filter(([, v]) => v));
    return { text: line(data.style, 1200), navrhy: line(data.navrhy, 300), reakce: Object.keys(reakce).length ? reakce : null, gender: ['muz', 'zena'].includes(gender) ? gender : null, usage };
  }

  /** Kus chatu z nahrávky obrazovky → zprávy po řádcích (lib/rozbor.mjs). */
  async function readPiece({ image }, { signal } = {}) {
    const { data, usage, by } = await ask(CTENI, [picture(image), { type: 'text', text: 'Opiš tenhle kus chatu.' }], { level: 'low', maxTokens: 3500, signal, by: reader, think: false });
    return { ...ctenoZ(data), usage, by };
  }

  /**
   * Rozbor celého chatu. Píše ho hlavní model a předem si ho promyslí: na zkušebním chatu tak našel všechny chyby, které v něm schválně byly.
   * onText dostává rozepsanou odpověď, ať se rozbor ukazuje po kouscích.
   */
  async function analyse(chat, { signal, onText } = {}) {
    const { data, usage, by } = await ask(ROZBOR, chatFor(chat, UKOL), { level: 'medium', maxTokens: 7000, signal, by: model, think: true, early: (snapshot) => { onText?.(jenRozbor(snapshot)); return null; } });
    if (!data.rozbor?.[0]) throw new AIError('bad_json', 'V odpovědi chybí rozbor.');
    return { data: data.rozbor[0], usage, by };
  }

  // Chat je v obou úkolech stejný začátek a API si ho pět minut pamatuje: rozbor ho uloží, každá otázka ho pak přečte za dvacetinu ceny.
  // Proto musí být zadání, schéma i úroveň přemýšlení u obou stejné, liší se jen poslední řádek.
  const chatFor = (chat, ukol) => [{ type: 'text', text: rozborRequest(chat), cache_control: { type: 'ephemeral' } }, { type: 'text', text: ukol }];
  /** Jedna otázka k chatu, který už se rozebíral (lib/rozbor.mjs). */
  async function question(chat, otazka, padlo, { signal } = {}) {
    const { data, usage, by } = await ask(ROZBOR, chatFor(chat, otazkaRequest(otazka, padlo)), { level: 'medium', maxTokens: 3000, signal, by: model, think: true });
    if (!data.otazka?.[0]) throw new AIError('bad_json', 'V odpovědi chybí verdikt.');
    return { data: data.otazka[0], usage, by };
  }

  return { available: true, model, reason: '', reply, again, read, note, style, tryOut, mimic, look, forget, readPiece, analyse, question };
}
