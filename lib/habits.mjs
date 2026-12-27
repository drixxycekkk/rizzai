// Jak člověk píše, spočítané z jeho vlastních zpráv: délka, čárky, emoji, smích, čím začíná.
// Počítá to kód, ne AI: nic to nestojí, nejde se v tom splést a platí to od prvních pár chatů.
// Kamarádům se píše jinak než zákazníkovi, proto se zprávy dělí podle toho, komu byly, a ty dvě skupiny se nikdy nemíchají.
import { bare, small, open, noCommas, plainStart, hasMarks, words } from './fit.mjs';
import { COMMON, hasLaugh, hasFace, laughOf } from './spice.mjs';

const FORMAL = new Set(['prace', 'obchod', 'cizi']);
/** Práce, zákazníci, úřady a cizí lidé: tam se píše slušně, i když kamarádům píše člověk bez háčků. */
export const isFormal = (whom) => FORMAL.has(String(whom || ''));

const LEAST = 8; // z méně zpráv se nic netvrdí
const SURE = 15; // od kolika zpráv jde říct, že něco nedělá
const EXACT = 12; // od kolika zpráv stačí jen ty se stejným vztahem (třeba rande)

/** Zapamatované zprávy člověka: [{ k: komu, t: text, na: na co odpověděl }]. Starší záznam má jen samples bez toho, komu zprávy byly. */
export const allMessages = (style) => (Array.isArray(style?.zpravy) ? style.zpravy : (style?.samples || []).map((t) => ({ k: null, t })));

/** Vlastní zprávy člověka z chatů s podobnými lidmi, od nejstarší. whom = komu píše teď (null = nevíme, bere se jako kamarád). */
export function ownMessages(style, whom = null) {
  const all = allMessages(style);
  const alike = all.filter((m) => isFormal(m.k) === isFormal(whom));
  const same = whom ? alike.filter((m) => m.k === whom) : [];
  return (same.length >= EXACT ? same : alike).map((m) => m.t);
}

const EMOJI = /\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}]|\u200D\p{Extended_Pictographic})*/gu;
const tally = (list) => [...list.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1]).map(([x]) => x);
const at = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
const slov = (n) => (n === 1 ? 'slovo' : n < 5 ? 'slova' : 'slov');

const lengths = (texts) => texts.filter((t) => words(t).length).map((t) => t.split(/\s+/).length).sort((a, b) => a - b);

/** Kolik slov má jeho delší zpráva: přes to se dostane jen každá desátá. null = zpráv je málo. */
export function usualMax(texts) {
  const sizes = lengths(texts);
  return sizes.length < LEAST ? null : at(sizes, 0.9);
}

/**
 * Čísla o psaní jako krátká věta do zadání. Prázdné, když je zpráv málo.
 * spice = co smí být v téhle odpovědi (lib/spice.mjs). Jak často se člověk směje, se tu neříká: AI to pak dávala všude.
 */
export function habits(texts, spice) {
  const list = texts.filter((t) => words(t).length);
  if (list.length < LEAST) return '';
  const sure = list.length >= SURE;
  const out = [];

  const sizes = lengths(list);
  const [low, high, most] = [at(sizes, 0.25), at(sizes, 0.75), at(sizes, 0.9)];
  out.push(`${low === high ? `obvykle ${high} ${slov(high)}` : `obvykle ${low} až ${high} ${slov(high)}`}${most > high ? `, málokdy přes ${most}` : ''}`);

  const start = small(list);
  out.push([
    start === true && 'začíná malým písmenem', start === false && 'začíná velkým písmenem',
    bare(list) ? 'bez háčků' : list.filter(hasMarks).length > list.length * 0.5 && 's háčky', open(list) && 'bez tečky na konci',
  ].filter(Boolean).join(', '));

  const long = list.filter((t) => words(t).length >= 5);
  if (noCommas(list)) out.push('čárky ve větě nepíše');
  else if (long.length >= 5 && long.filter((t) => /,/.test(t)).length > long.length * 0.4) out.push('čárky ve větě píše');

  if (plainStart(list)) out.push('nezačíná slovy „no“, „tak“ ani „hele“');

  const laughs = list.map(laughOf).filter(Boolean);
  if (laughs.length >= 2 && spice?.laugh !== false) out.push(`když se směje, píše ${tally(laughs).slice(0, 2).map((x) => `„${x}“`).join(' nebo ')}`);
  else if (sure && !laughs.length) out.push('„haha“ ani „xd“ nepíše');

  // samotné emoji je taky odpověď, proto se tu počítají všechny zprávy
  const emoji = texts.flatMap((t) => t.match(EMOJI) || []);
  const withEmoji = texts.filter((t) => t.match(EMOJI)).length;
  if (withEmoji >= 2 && spice?.face !== false) out.push(`z emoji píše ${tally(emoji).slice(0, 3).join(' ')}`);
  else if (sure && !emoji.length) out.push('emoji nepoužívá');

  if (sure && list.filter((t) => /\?/.test(t)).length <= list.length * 0.08) out.push('otázku na konec přidává málokdy');
  return out.filter(Boolean).join('; ');
}

/**
 * Smích nebo emoji, které v téhle odpovědi být smí, ale v popisu člověka o nich není ani slovo, protože je píše jen občas (usual).
 * Popis je díky tomu ke každé odpovědi stejný a API si ho pamatuje. Dřív měl čtyři podoby a každá se platila zvlášť.
 */
export function spiceHint(texts, spice, usual) {
  const laughs = texts.map(laughOf).filter(Boolean);
  const emoji = texts.flatMap((t) => t.match(EMOJI) || []);
  const may = [
    spice?.laugh && !usual.laugh && laughs.length >= 2 && `smích (píše ${tally(laughs).slice(0, 2).map((x) => `„${x}“`).join(' nebo ')})`,
    spice?.face && !usual.face && emoji.length >= 2 && `emoji (píše ${tally(emoji).slice(0, 3).join(' ')})`,
  ].filter(Boolean);
  return may.length ? `V téhle odpovědi může být ${may.join(' nebo ')}, když se to k ní hodí.` : '';
}

/**
 * Pár vlastních zpráv jako ukázka stylu, od nejstarší. Má z nich být vidět, jak člověk píše, ne o čem: přednost mají zprávy
 * z běžných slov. Slovo, které napsal jednou („tuff“), brala AI jako jeho oblíbené a dávala ho všude.
 * Jednoslovné („jj“, „ok“) o psaní nic neřeknou, stačí pár. Smích a emoji jen tehdy, když v odpovědi smí být (spice).
 */
export function examples(texts, count, spice) {
  const quiet = texts.filter((t) => (spice?.laugh !== false || !hasLaugh(t)) && (spice?.face !== false || !hasFace(t)));
  const from = quiet.length >= Math.min(4, texts.length) ? quiet : texts;
  const wordsOf = (t) => words(t.normalize('NFD').replace(/\p{M}+/gu, ''));
  const times = new Map();
  for (const t of texts) for (const w of new Set(wordsOf(t))) times.set(w, (times.get(w) || 0) + 1);
  const odd = (t) => { const list = wordsOf(t); return list.length ? Math.ceil((list.filter((w) => times.get(w) === 1 && !COMMON.has(w)).length / list.length) * 3) : 0; };
  const order = from.map((t, i) => ({ t, i, odd: odd(t) })).sort((a, b) => a.odd - b.odd || b.i - a.i);
  let tiny = 0;
  const picked = [];
  for (const x of order) {
    if (picked.length >= count) break;
    if (words(x.t).length < 2 && (tiny += 1) > Math.ceil(count / 4)) continue;
    picked.push(x);
  }
  return picked.sort((a, b) => a.i - b.i).map((x) => x.t);
}

/**
 * Na co jak reaguje: jeho zprávy i s tím, na co odpovídaly, od nejstarší. whom = komu píše teď.
 * Vybírá se od nejnovějších, ale na otázky nejvýš půlka: ať je vidět i to, co píše na novinku, stížnost nebo vtip.
 */
export function pairs(style, whom, count, spice) {
  const all = allMessages(style).filter((m) => m.na && isFormal(m.k) === isFormal(whom) && m.t.length <= 90);
  const quiet = all.filter((m) => (spice?.laugh !== false || !hasLaugh(m.t)) && (spice?.face !== false || !hasFace(m.t)));
  const from = quiet.length >= Math.min(4, all.length) ? quiet : all;
  let asked = 0;
  const picked = [];
  for (const m of [...from].reverse()) {
    if (picked.length >= count) break;
    if (/\?/.test(m.na) && (asked += 1) > Math.ceil(count / 2)) continue;
    picked.push(m);
  }
  return picked.reverse();
}
