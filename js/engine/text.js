// Úpravy textu: rod, diakritika, emoji a rychlé úpravy odpovědi bez AI.
import { store } from '../core/store.js';

/** {kluk|holka}: první varianta platí, když uživatel píše jako kluk, druhá jako holka. */
export function genderize(s, gender = store.get().settings.gender) {
  return String(s ?? '').replace(/\{([^{}|]*)\|([^{}|]*)\}/g, (_, m, f) => (gender === 'f' ? f : m));
}

export const stripDiacritics = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC');

const EMOJI_RE = /(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|[\u{1F1E6}-\u{1F1FF}]|‍|️|⃣)/gu;
export const hasEmoji = (s) => /\p{Extended_Pictographic}/u.test(String(s ?? ''));
export function stripEmoji(s) {
  return String(s ?? '')
    .replace(EMOJI_RE, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.!?…])/g, '$1')
    .trim();
}

/** Text z ukázkového obsahu nebo z AI upravený podle nastavení uživatele. */
export function applySettings(s, settings = store.get().settings) {
  let out = genderize(s, settings.gender);
  if (settings.emoji === false) out = stripEmoji(out);
  if (settings.diacritics === false) out = stripDiacritics(out);
  return out;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const low = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const endsWithEmoji = (s) => /\p{Extended_Pictographic}️?\s*$/u.test(s);

const QUESTIONS = ['a co ty?', 'jak to máš ty?', 'co na to říkáš?', 'platí?', 'beru to jako ano?', 'jdeš do toho?'];
const BOLD = ['a nevymlouvej se', 'beru tě za slovo', 'a žádné možná', 'tak co, platí?', 'a teď ty'];

const CASUAL = [
  [/\bahoj\b/gi, 'čau'], [/\bano\b/gi, 'jo'], [/\bděkuji\b/gi, 'díky'], [/\bděkuju\b/gi, 'díky'],
  [/\bopravdu\b/gi, 'fakt'], [/\bpořád\b/gi, 'furt'], [/\bnevím\b/gi, 'nevim'], [/\bdobré\b/gi, 'dobrý'],
  [/\bmyslím si\b/gi, 'myslím'], [/\bvelmi\b/gi, 'hrozně'],
];
const FORMAL = [
  [/\bčau\b/gi, 'ahoj'], [/\bjj\b/gi, 'ano'], [/\bjo\b/gi, 'ano'], [/\bdík(?:y)?\b/gi, 'děkuji'], [/\bfakt\b/gi, 'opravdu'],
  [/\bfurt\b/gi, 'pořád'], [/\bnevim\b/gi, 'nevím'], [/\bdobrej\b/gi, 'dobrý'], [/\bdobrý\b/g, 'dobré'], [/\bteda\b/gi, 'tedy'],
  [/\bňák\b/gi, 'nějak'], [/\bmam\b/gi, 'mám'], [/\bzpocenýho\b/gi, 'zpoceného'], [/\bkaždej\b/gi, 'každý'],
];

/** Rychlé úpravy, které zvládneme i bez AI (ukázkový režim nebo výpadek). */
export function localRewrite(text, action, seed = 0) {
  const t = String(text ?? '').trim();
  if (!t) return t;
  const pick = (arr) => arr[Math.abs(seed) % arr.length];
  switch (action) {
    case 'kratsi': {
      const parts = t.split(/(?<=[.!?…])\s+/);
      let s = parts.length > 1 ? parts[0] : t.split(/,\s+/)[0];
      if (s === t) s = t.replace(/\b(no|tak|asi|vlastně|prostě|jako|trochu|klidně|upřímně)\s+/gi, '').replace(/\s{2,}/g, ' ');
      if (s.length > 70) s = `${s.slice(0, s.lastIndexOf(' ', 68))}…`;
      return s.trim() || t;
    }
    case 'jakoja': {
      let s = t;
      CASUAL.forEach(([re, to]) => { s = s.replace(re, to); });
      s = low(s).replace(/\.\s*$/, '');
      return s;
    }
    case 'bezemoji':
      return stripEmoji(t) || t;
    case 'otazka': {
      const q = pick(QUESTIONS);
      if (/\?\s*$/.test(t)) return `${t} ${cap(q)}`;
      if (endsWithEmoji(t)) return `${t} ${q}`;
      return `${t.replace(/[\s.!…]+$/, '')}, ${q}`;
    }
    case 'odvaznejsi': {
      let s = t.replace(/\b(možná|asi|trochu|jestli chceš|kdyžtak|klidně)\s+/gi, '').replace(/\s{2,}/g, ' ').trim();
      if (!endsWithEmoji(s)) s = `${s.replace(/[\s.…]+$/, '')}. ${pick(BOLD)} 😏`;
      else s = `${s} ${pick(BOLD)}`;
      return s;
    }
    case 'spisovne': {
      let s = stripEmoji(t);
      FORMAL.forEach(([re, to]) => { s = s.replace(re, to); });
      s = cap(s.trim());
      if (!/[.!?…]$/.test(s)) s += '.';
      return s;
    }
    default:
      return t;
  }
}

export const REWRITES = [
  { id: 'kratsi', label: 'Kratší' },
  { id: 'jakoja', label: 'Víc jako já' },
  { id: 'otazka', label: 'Přidej otázku' },
  { id: 'odvaznejsi', label: 'Odvážnější' },
  { id: 'bezemoji', label: 'Bez emoji' },
  { id: 'spisovne', label: 'Spisovně' },
];
