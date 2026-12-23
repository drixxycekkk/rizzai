// Kontrola hotové odpovědi. Zadání model většinou dodrží, ale ne vždycky, a z jedné odpovědi sám nepozná, že slibuje za uživatele,
// opakuje minulý návrh nebo vrací zakázané slovo. Tohle to pozná kódem a lib/ai.mjs pak nechá odpověď jednou napsat znovu i s důvodem.
// Je to schválně přísné jen tam, kde je chyba jasná: oprava stojí jedno volání a pár vteřin.
import { words, promises } from './fit.mjs';
import { hasLaugh, hasFace } from './spice.mjs';
import { isFormal } from './habits.mjs';
import { similarity } from './learning.mjs';

const plain = (t) => String(t ?? '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();

// Z těchhle slov složená reakce by šla poslat do kteréhokoli chatu. „Jo“, „jasně“ a „super“ tu nejsou: můžou být skutečná odpověď.
const HOLLOW = new Set(('to je bylo tak no fakt fakticky uplne dost docela hodne teda jako vole tyjo tyjoo ty wow hustej husty hustyy drsny drsnej drsne silny silnej tuff mazec paradni parada cool crazy '
  + 'aha hmm hm sranda vtipny dobrej nice that is thats so sick lit real').split(' '));
const PHRASES = /(?:dekuji|diky) za optani|rad[aio]? pomohu|nevahej(?:te)? (?:se )?(?:ozvat|napsat|kontaktovat)|doufam, ze se (?:mate|mas) dobre|jako (?:umela inteligence|ai\b)|feel free to (?:reach|contact)|hope this (?:message )?finds you/;
const MARK = /\[[^\]\n]{1,30}\]/; // [jméno], [fotka] a podobně

const WHY = {
  znacka: () => 'Je v něm značka v hranatých závorkách. Napiš zprávu bez ní.',
  slib: () => 'Tvrdí nebo slibuje za uživatele něco, co nenapsal (že něco má, může, stihne, přijde, nebo že ne). Zjisti místo toho, na čem to stojí, nebo napiš, co ověří.',
  stejne: () => 'Je skoro stejný jako ten, který už dostal. Napiš opravdu jinou odpověď.',
  slovo: (w) => `Opakuje slovo „${w}“, které už bylo v posledních odpovědích. Řekni to bez něj a nenahrazuj ho jiným slangem.`,
  prazdne: () => 'Je prázdný: šel by poslat do kteréhokoli chatu. Reaguj na konkrétní věc, o které je řeč.',
  ozvena: () => 'Jen opakuje, co už v chatu zaznělo. Přidej vlastní reakci.',
  fraze: () => 'Zní jako stroj. Napiš to obyčejně, jako živý člověk.',
  dlouhe: (n) => `Je moc dlouhý. Napiš jednu myšlenku, nejvýš ${n} slov.`,
};

/**
 * Co je na odpovědi špatně: { code, note } nebo null.
 * last = přečtené zprávy, about = co o sobě uživatel napsal, shown = návrhy, které mu nesedly, spice = co smí být (lib/spice.mjs),
 * odkud, tah, podvod, vztah = rozbor od modelu, limit = kolik slov mívá jeho delší zpráva (null = nevíme).
 */
export function flawOf(reply, { last = [], about = '', shown = [], spice = null, odkud = '', tah = '', podvod = '', vztah = '', limit = null } = {}) {
  const text = String(reply ?? '').trim();
  if (!text) return null;
  const is = (code, x) => ({ code, note: WHY[code](x) });
  const mine = last.filter((m) => m.from === 'me').map((m) => m.text);
  const theirs = last.at(-1)?.from === 'them' ? last.at(-1).text : '';
  const said = words(plain(text));

  if (MARK.test(text)) return is('znacka');
  if ((odkud === 'vi_jen_uzivatel' || podvod === 'ano') && promises(text, theirs, [...mine, about].filter(Boolean))) return is('slib');
  if (shown.some((s) => similarity(s, text) >= 0.8)) return is('stejne');

  const there = new Set(last.flatMap((m) => words(plain(m.text))));
  const again = (spice?.avoid || []).find((w) => said.includes(w) && !there.has(w));
  if (again) return is('slovo', again);

  // jen smích nebo emoji: v pořádku na vtip, když zrovna smích být smí
  const bare = !said.length || (hasLaugh(text) && said.length <= 1);
  if (bare && theirs && !(tah === 'vtip' && (hasLaugh(text) ? spice?.laugh !== false : !hasFace(text) || spice?.face !== false))) return is('prazdne');
  if (!bare && words(theirs).length >= 4 && !/^\[/.test(theirs) && said.every((w) => HOLLOW.has(w))) return is('prazdne');

  if (said.length >= 3 && last.some((m) => similarity(m.text, text) >= 0.85)) return is('ozvena');
  if (PHRASES.test(plain(text))) return is('fraze');
  // na dlouhou zprávu a do práce se delší odpověď hodí
  const most = Math.max(isFormal(vztah) ? 45 : 20, Math.round((limit || 0) * 1.8), Math.round(words(theirs).length * 0.9), ...mine.map((t) => Math.round(words(t).length * 1.5)));
  if (text.split(/\s+/).length > most) return is('dlouhe', Math.max(12, Math.round(most * 0.7)));
  return null;
}

/** Pokyn k druhému pokusu. */
export const fixNote = (reply, flaw) => `Tenhle návrh neprošel kontrolou: „${reply}“\n${flaw.note}\nNapiš jinou zprávu, která tuhle chybu nemá.`;
