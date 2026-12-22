// Jak člověk píše, spočítané z jeho vlastních zpráv: délka, čárky, emoji, smích, čím začíná.
// Počítá to kód, ne AI: nic to nestojí, nejde se v tom splést a platí to od prvních pár chatů.
// Kamarádům se píše jinak než zákazníkovi, proto se zprávy dělí podle toho, komu byly, a ty dvě skupiny se nikdy nemíchají.
import { bare, small, open, noCommas, plainStart, hasMarks, words } from './fit.mjs';

const FORMAL = new Set(['prace', 'obchod', 'cizi']);
/** Práce, zákazníci, úřady a cizí lidé: tam se píše slušně, i když kamarádům píše člověk bez háčků. */
export const isFormal = (whom) => FORMAL.has(String(whom || ''));

const LEAST = 8; // z méně zpráv se nic netvrdí
const SURE = 15; // od kolika zpráv jde říct, že něco nedělá
const EXACT = 12; // od kolika zpráv stačí jen ty se stejným vztahem (třeba rande)

/** Zapamatované zprávy člověka: [{ k: komu, t: text }]. Starší záznam má jen samples bez toho, komu zprávy byly. */
export const allMessages = (style) => (Array.isArray(style?.zpravy) ? style.zpravy : (style?.samples || []).map((t) => ({ k: null, t })));

/** Vlastní zprávy člověka z chatů s podobnými lidmi, od nejstarší. whom = komu píše teď (null = nevíme, bere se jako kamarád). */
export function ownMessages(style, whom = null) {
  const all = allMessages(style);
  const alike = all.filter((m) => isFormal(m.k) === isFormal(whom));
  const same = whom ? alike.filter((m) => m.k === whom) : [];
  return (same.length >= EXACT ? same : alike).map((m) => m.t);
}

const LAUGH = /(?:^|[\s.,!?])((?:ha){2,}h?|(?:he){2,}h?|(?:hi){2,}h?|h{2,}|x+d+|lol|:-?d+)(?=$|[\s.,!?])/iu;
const EMOJI = /\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}]|\u200D\p{Extended_Pictographic})*/gu;
/** „hahahaha“ a „xdd“ jsou pořád „haha“ a „xd“. */
const laugh = (t) => t.match(LAUGH)?.[1].toLowerCase().replace(/^(ha|he|hi)\1+h?$/, '$1$1').replace(/^h{2,}$/, 'hh').replace(/^x+d+$/, 'xd').replace(/^:-?d+$/, ':D');
const tally = (list) => [...list.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1]).map(([x]) => x);
const at = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
const slov = (n) => (n === 1 ? 'slovo' : n < 5 ? 'slova' : 'slov');
const often = (share) => { const n = Math.round(1 / share); return n <= 1 ? 'skoro v každé zprávě' : n === 2 ? 'v každé druhé zprávě' : n === 3 ? 'v každé třetí zprávě' : `asi v každé ${n}. zprávě`; };

const lengths = (texts) => texts.filter((t) => words(t).length).map((t) => t.split(/\s+/).length).sort((a, b) => a - b);

/** Kolik slov má jeho delší zpráva: přes to se dostane jen každá desátá. null = zpráv je málo. */
export function usualMax(texts) {
  const sizes = lengths(texts);
  return sizes.length < LEAST ? null : at(sizes, 0.9);
}

/** Čísla o psaní jako krátká věta do zadání. Prázdné, když je zpráv málo. */
export function habits(texts) {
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

  const laughs = list.map(laugh).filter(Boolean);
  if (laughs.length >= 2) out.push(`směje se ${often(laughs.length / list.length)} (${tally(laughs).slice(0, 2).map((x) => `„${x}“`).join(', ')})`);
  else if (sure && !laughs.length) out.push('„haha“ ani „xd“ nepíše');

  // samotné emoji je taky odpověď, proto se tu počítají všechny zprávy
  const emoji = texts.flatMap((t) => t.match(EMOJI) || []);
  const withEmoji = texts.filter((t) => t.match(EMOJI)).length;
  if (withEmoji >= 2) out.push(`emoji ${often(withEmoji / texts.length)} (${tally(emoji).slice(0, 3).join(' ')})${texts.filter((t) => !words(t).length).length >= 2 ? ', občas pošle jen emoji' : ''}`);
  else if (sure && !emoji.length) out.push('emoji nepoužívá');

  if (sure && list.filter((t) => /\?/.test(t)).length <= list.length * 0.08) out.push('otázku na konec přidává málokdy');
  return out.filter(Boolean).join('; ');
}

/**
 * Posledních pár vlastních zpráv jako ukázka stylu. Jednoslovné („jj“, „ok“) o psaní nic neřeknou, stačí pár,
 * a ukázky se vybírají od nejnovějších.
 */
export function examples(texts, count) {
  let tiny = 0;
  const picked = [];
  for (const t of [...texts].reverse()) {
    if (picked.length >= count) break;
    if (words(t).length < 2 && (tiny += 1) > Math.ceil(count / 4)) continue;
    picked.push(t);
  }
  return picked.reverse();
}
