// Cíle: o co uživateli v chatu jde („dostat ji na kafe“, „prodat kurz za 4 990 Kč“, „uklidnit mamku“). Každá odpověď pak míří kousek k nim.
// Cíl patří buď člověku (leží u něj v zápisníku jako row.cil, lib/zapisnik.mjs), nebo druhu chatu (rande, zákazníci, rodina…), nebo situaci,
// kterou uživatel popsal sám („když se někdo ptá na kurz“). Poslední dva leží ve style.cile a platí i s vypnutým učením: jsou to nastavení,
// ne něco, co se blynkr naučil. V databázi kvůli tomu nic nepřibylo.
// Zadává se v nastavení, nebo rovnou v chatu: do pole pro zprávu se napíše „cíl dostat ji na kafe“ a podrží se tlačítko.
import crypto from 'node:crypto';

export const LONGEST = 240; // vejde se i cena, odkaz a co v kurzu je
const WHEN = 90; // jak dlouhá smí být vlastní situace
const MOST = 14; // kolik cílů pro druhy a situace nejvýš
const TO_AI = 14; // kolik jich dostane AI, nejdřív lidé, se kterými si psal naposledy

/** Druhy chatů. ai = jak je pozná AI, web = jak se jmenují v nastavení. */
export const KINDS = {
  rande: { ai: 'na rande a seznamce', web: 'Rande' },
  obchod: { ai: 'zákazníci, kupující a všechno kolem prodeje', web: 'Zákazníci' },
  rodina: { ai: 'rodina', web: 'Rodina' },
  kamarad: { ai: 'kamarádi a známí', web: 'Kamarádi' },
  prace: { ai: 'práce a škola', web: 'Práce a škola' },
  cizi: { ai: 'úřady, podpora a cizí lidé', web: 'Úřady a cizí' },
};

const line = (v, max) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return t.length <= max ? t : t.slice(0, max + 1).replace(/\s+\S*$/, ''); };
export const tidyGoal = (v) => line(v, LONGEST);
const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const listOf = (style) => (Array.isArray(style?.cile) ? style.cile : []);

// ---------- zadání rovnou v chatu ----------
const TYPED = /^\s*(?:m[uů]j\s+)?(?:c[ií]l|cie[lľ]|[uú][cč]el)(?![\p{L}\p{N}])\s*[:=–—-]*\s*(\S[^]*)$/iu;
// „cíl je jasnej“ a „cíl byl vyhrát“ je obyčejná zpráva, „cíl je dostat ji na kafe“ už ne
const TALK = /^(?:je|byl|bylo|bude|mame|mam|mas|splnen\w*|neni|nebyl)(?![\p{L}\p{N}])/u;
const OFF = /^(?:nic|zadny|zrus\w*|smaz\w*|stop|konec|pryc|vypn\w*)[.!]?$/;
/** „cíl: dostat ji na kafe“ v poli pro zprávu → { co }. „cíl zruš“ → { co: '' }. Cokoliv jiného → null. */
export function goalIn(draft) {
  const said = String(draft ?? '').match(TYPED)?.[1];
  if (!said) return null;
  if (OFF.test(plain(said))) return { co: '' };
  const talk = plain(said).match(TALK)?.[0];
  if (talk && !(talk === 'je' && /^je,?\s+(?:aby|at|\S{2,}(?:t|ct|ci)(?![\p{L}\p{N}]))/u.test(plain(said)))) return null;
  const co = tidyGoal(talk ? said.replace(/^\S+\s+/, '') : said);
  return /\p{L}{2}/u.test(co) ? { co } : null;
}

// ---------- cíle pro druh chatu a pro situaci ----------
/** Uloží cíl. k = druh chatu (nejvýš jeden cíl na druh), kdyz = situace vlastními slovy, id = který se přepisuje. Vrací nový styl, nebo null, když to nejde. */
export function setGoal(style, { k = null, kdyz = '', co, id = null }, now = new Date()) {
  const [text, when] = [tidyGoal(co), line(kdyz, WHEN).replace(/^(?:když|kdyz)[\s,]+/iu, '').replace(/[\s,.:]+$/, '')];
  if (!text || !(k ? Object.hasOwn(KINDS, k) : when)) return null;
  const old = listOf(style);
  const was = old.find((c) => (id ? c.id === id : k ? c.k === k : plain(c.kdyz) === plain(when)));
  const made = { id: was?.id || crypto.randomBytes(4).toString('hex'), ...(k ? { k } : { kdyz: when }), co: text, kdy: now.toISOString() };
  return { ...style, cile: [...old.filter((c) => c !== was && !(k && c.k === k)), made].slice(-MOST) };
}
export const hasGoal = (style, id) => listOf(style).some((c) => c.id === id);
export const dropGoal = (style, id) => ({ ...style, cile: listOf(style).filter((c) => c.id !== id) });
/** Co zůstane, když se učení vypne: jen tyhle cíle. Ty u lidí zmizí se zápisníkem. */
export const goalsOnly = (style) => (listOf(style).length ? { cile: listOf(style) } : null);

// ---------- co dostane AI ----------
/**
 * Cíle pro jednu odpověď. people = [{ row, who }] z goalRows (lib/zapisnik.mjs), own = style.cile.
 * U člověka AI do rozboru opíše jméno ze snímku a kód ověří, že je to on (claimed). U ostatních napíše číslo cíle (nr).
 */
export function goalsFor(own, people = []) {
  const list = (own || []).filter((c) => c.kdyz || KINDS[c.k]).sort((a, b) => Boolean(b.kdyz) - Boolean(a.kdyz)).slice(0, MOST);
  return [
    ...people.slice(0, TO_AI - Math.min(list.length, 6)).map(({ row, who }) => ({ row: row.id, co: row.cil, komu: who })),
    ...list.map((c, i) => ({ id: c.id, nr: i + 1, ...(c.kdyz ? { komu: `když ${c.kdyz}` } : { k: c.k, komu: KINDS[c.k].ai }), co: c.co })),
  ].slice(0, TO_AI);
}
export const goalLines = (goals) => goals.map((g) => `${g.nr ? `#${g.nr}` : '-'} ${g.komu}: ${g.co}`);
/**
 * Který cíl v chatu platí. Nejdřív ten u člověka, kterého AI na snímku pojmenovala (named) a kód potvrdil (row), pak ten, jehož číslo napsala.
 * Když nenapsala nic, i když se cílem řídí: ten u člověka, kterého poznal jen kód podle zpráv, a nakonec ten pro druh chatu.
 */
export function goalOf(goals, { nr, row, named, whom }) {
  const his = row?.cil ? goals.find((g) => g.row === row.id) : null;
  return (named && his) || goals.find((g) => nr && g.nr === nr) || his || goals.find((g) => g.k && g.k === whom) || null;
}

// ---------- nastavení ----------
/** people = lidé s cílem z peopleGoals (lib/zapisnik.mjs). Vrací cíle pro nastavení, naposledy zadané první u druhů, lidé nahoře. */
export const goalsView = (style, people = []) => [
  ...people,
  ...listOf(style).map((c) => ({ id: c.id, komu: c.k ? KINDS[c.k]?.web || '' : `Když ${c.kdyz}`, ...(c.k ? { k: c.k } : { kdyz: c.kdyz }), co: c.co })).filter((c) => c.komu).reverse(),
];
export const kindList = () => Object.entries(KINDS).map(([k, x]) => ({ k, komu: x.web }));
