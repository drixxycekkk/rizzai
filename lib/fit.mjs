// Poslední úprava odpovědi podle toho, jak člověk opravdu píše. Model styl většinou trefí, ale ne pokaždé.
// Tohle srovná to, co je nejvíc vidět: háčky, čárky ve větě, vycpávky na začátku, první písmeno, tečku na konci a emoji.
// Mění se jen to, co z jeho zpráv jde jasně poznat. Jinak odpověď zůstane, jak ji napsal model.

// Slova, která mají česky háček nebo čárku vždycky. Kdo je napíše bez nich, píše tak všechno.
// (Slova správná i slovensky, třeba „dobre“ nebo „treba“, tu schválně nejsou.)
const BARE = new Set(('uz kdyz jeste neco nekdo nekde nekdy nejak nejaky nejaka vubec protoze muzu muzes nemuzu nemuzes priste zitra vecer vikend '
  + 'mam mas nemam nemas vim vis nevim nevis chces dekuju diky prosim proc pockej tesim budes cau zadny vzdyt prijdu muj tvuj rikam delam delas '
  + 'patek ctvrtek nedele vsechno uplne nevadi rict tyden hodne '
  + 'nechces nebudes pujdu pujdes prijdes prijedu prijedes jdes musim musis nemusis myslim myslis vidim vidis cekam cekas cekej pisu pises koukam koukas '
  + 'hrajes chapu chapes libi nelibi rekni rekl rekla poslu posli mozna jasny dobry stejny spatny kazdy ted porad vazne neni muze kvuli vcera rano trosku chvili ctyri '
  + 'vedet videt delat clovek penize skola skoly skole skolu sef mesic cas casu').split(' '));

const EMOJI = /\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}]|\u200D\p{Extended_Pictographic})*/gu;
const hasEmoji = (t) => /\p{Extended_Pictographic}/u.test(t);
export const words = (t) => t.toLowerCase().match(/\p{L}+/gu) || [];
export const hasMarks = (t) => /[a-z]\p{M}/iu.test(t.normalize('NFD'));
const plain = (t) => String(t ?? '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();

/**
 * Kód jazyka od modelu. Češtinu občas napíše jako „cz“ nebo „Czech“ a úprava háčků se pak tiše vypnula: člověk, který háčky
 * nepíše, dostal „hole ti půjčím já“.
 */
const LANGS = {
  cs: ['cs', 'cz', 'ces', 'cze', 'czech', 'cestina', 'cesky'], sk: ['sk', 'slk', 'slo', 'slovak', 'slovencina', 'slovensky', 'slovenstina'],
  en: ['en', 'eng', 'english', 'anglictina', 'anglicky'], de: ['de', 'deu', 'ger', 'german', 'deutsch', 'nemcina', 'nemecky'],
};
export function langOf(v) {
  const k = plain(v).trim().replace(/[^a-z].*$/, '');
  return Object.keys(LANGS).find((code) => LANGS[code].includes(k)) || k.slice(0, 3) || 'cs';
}

/** Píše bez háčků a čárek? null = nejde poznat */
export function bare(texts) {
  const telling = texts.filter((t) => words(t).length >= 2 || hasMarks(t));
  if (telling.filter(hasMarks).length > telling.length * 0.15) return false;
  const all = texts.flatMap(words);
  return all.some((w) => BARE.has(w)) || all.length >= 8 ? true : null;
}

/** Začíná zprávy malým písmenem? null = jak kdy */
export function small(texts) {
  const first = texts.map((t) => t.match(/^\p{L}/u)?.[0]).filter(Boolean);
  if (!first.length) return null;
  const share = first.filter((c) => c === c.toLowerCase()).length / first.length;
  return share >= 0.8 ? true : share <= 0.2 ? false : null;
}

/** Nechává konec zprávy bez tečky? Dlouhé zprávy má model zkrácené, u nich se konec nepozná. */
export function open(texts) {
  const whole = texts.filter((t) => words(t).length && words(t).length < 10);
  return whole.length ? !whole.some((t) => /[^.]\.$/.test(t)) : null;
}

/** Nepíše čárky ve větě? Pozná se to jen na delších zprávách, v „jj jasny“ čárka chybět může i u toho, kdo je píše. null = nejde poznat */
export function noCommas(texts) {
  const long = texts.filter((t) => words(t).length >= 5);
  const used = texts.filter((t) => /,(?!\d)/.test(t)).length;
  if (used > long.length * 0.07) return false;
  return long.length >= 5 ? true : null;
}
/**
 * Čárku nechá po „ne“ („ne, přijdu“ znamená něco jiného než „ne přijdu“) a mezi čísly. V cizím jazyce i po „no“ a „nein“;
 * v češtině je „no“ jen vycpávka.
 */
const NOT = 'ne+|nn+|nene|nope|nie';
const commas = (not) => new RegExp(`(?<!(?:^|[\\s(])(?:${not}))(?<!\\d(?=, ?\\d)),(?=\\s|$)`, 'giu');
const COMMAS = { home: commas(NOT), abroad: commas(`${NOT}|no|nah|nein|nee|non|não|nej`) };
const dropCommas = (t, home) => t.replace(home ? COMMAS.home : COMMAS.abroad, '');

// Vycpávky, kterými AI začínala skoro každou druhou odpověď, i když tak ten člověk nezačíná nikdy.
const FILLER = /^(?:no|tak|hele|jako)(?=[\s,])/;
// Za vycpávkou zůstane, když by bez ní věta nedávala smysl („tak se stav“, „tak jsi…“) nebo znamenala něco jiného („tak co“, „no ne“).
const STAY = new Set('se si jsem jsi jsme jste bych bys by bychom byste mi ti mu ji ho je nam vam jim me te jo jj ne nn nic co ahoj cau cus nazdar zdar dobry dobrou fakt no tak hele jako teda'.split(' '));
/** Začíná zprávy rovnou, bez „no“, „tak“ a „hele“? null = nejde poznat */
export function plainStart(texts) {
  const long = texts.filter((t) => words(t).length >= 3);
  if (texts.filter((t) => FILLER.test(plain(t))).length > long.length * 0.06) return false;
  return long.length >= 12 ? true : null;
}
function dropFiller(t) {
  const m = FILLER.test(plain(t)) && t.match(/^\p{L}+[\s,]+/u);
  if (!m) return t;
  const rest = t.slice(m[0].length);
  const next = words(plain(rest));
  if (next.length < 3 || STAY.has(next[0])) return t;
  return /^\p{Lu}/u.test(t) ? rest.replace(/^\p{L}/u, (c) => c.toUpperCase()) : rest;
}

/**
 * Odstraní souhlas ze začátku („jo jasně, a v kolik?“ → „a v kolik?“), když za něj uživatel nic neřekl.
 * Jen když za ním následuje otázka, jinak by ze zprávy nic nezbylo.
 */
export function uncommit(reply) {
  const m = String(reply ?? '').match(/^(?:(?:jo+|jj+|ano|jasn[ěeýy]|jasn[áa]čka|určitě|urcite|jistě|jiste|asi jo|možná jo|mozna jo)(?=[\s,.!])[\s,.!]*)+/iu);
  const rest = m ? reply.slice(m[0].length) : '';
  if (!rest.includes('?') || words(rest).length < 2) return reply;
  return /^\p{Lu}/u.test(reply) ? rest.replace(/^\p{L}/u, (c) => c.toUpperCase()) : rest;
}

/**
 * reply = návrh od modelu, seen = jeho zprávy na snímku, samples = jeho zprávy z dřívějška (jen se zapnutým učením).
 * Do samples patří jen zprávy z podobných chatů (ownMessages v habits.mjs): zákazníkovi se nemá odepisovat jako kamarádovi.
 */
// lang = jazyk chatu. Háčky se ubírají jen v češtině a slovenštině: v němčině nebo španělštině by to změnilo význam slov.
// draft = co sám rozepsal do pole: emoji, které tam dal, v odpovědi zůstane.
export function fit(reply, seen = [], samples = [], lang = 'cs', draft = '') {
  seen = seen.filter((t) => !/^\[/.test(t)); // [fotka] a podobně
  if (!reply || !(seen.length + samples.length)) return reply;
  // přednost má tenhle chat: s různými lidmi se píše různě
  const judge = (test) => test(seen) ?? test(samples);
  let out = reply;
  const home = ['cs', 'sk'].includes(lang);
  const usesEmoji = hasEmoji(draft) || seen.some(hasEmoji) || samples.filter(hasEmoji).length > samples.length * 0.05;
  // emoji mezi větami bývá místo tečky: „Díky 😄 A ty?“ → „Díky. A ty?“
  if (!usesEmoji) out = out.replace(new RegExp(`([\\p{L}\\d])\\s*(?:${EMOJI.source}\\s*)+(?=\\p{Lu})`, 'gu'), '$1. ').replace(EMOJI, '').replace(/[^\S\n]+/g, ' ').trim() || reply; // samotné emoji necháme
  if (judge(open)) out = out.replace(/([^.])\.$/, '$1');
  if (home && judge(bare)) out = out.normalize('NFD').replace(/([a-z])\p{M}+/giu, '$1').normalize('NFC');
  if (judge(plainStart)) out = dropFiller(out);
  if (judge(noCommas)) out = dropCommas(out, home);
  const start = judge(small);
  // křik („TYVOLE GRATULUJU“) zůstane celý velkými, jinak by z něj bylo „tYVOLE“
  if (start !== null && !/^\p{Lu}{2}/u.test(out)) out = out.replace(/^\p{L}/u, (c) => (start ? c.toLowerCase() : c.toUpperCase()));
  return out;
}

// ---------- pojistka proti slibům za uživatele ----------
// Bez rozmyšlení předem si model občas domyslí, že uživatel věc má nebo termín bere („mám ho ještě“, „vyhovuje nám čtvrtek“).
// Když to v jeho zprávách není a mezi návrhy je jiný bez takového slibu, vezme se ten. Nic nového se nevymýšlí.
const CLAIMS = [
  /^(?:jo+|jj|ano|jasne|jasnacka|urcite|beru|plati|domluveno)\b(?![^.!]*\?)/, // souhlas hned na začátku, když za ním není otázka
  /\b(?:mam (?:ho|ji|je|to|jeste|porad)|(?:ho|ji|je|to) (?:jeste |porad )?mam|mame (?:ho|ji|je|to))\b/,
  /\b(?:muzu|zvladnu|stihnu|prijdu|prijedu|budu doma|budu tam|pujcim|vezmu (?:to|si to|te))\b/,
  /\b(?:vyhovuje|vyhovoval[aoy]? by|hodi se|sedi) (?:mi|nam)\b/,
];
const DAYS = /\b(?:pondeli|utery|streda|stredu|ctvrtek|patek|sobota|sobotu|nedele|nedeli|zitra|dnes|dneska|rano|dopoledne|odpoledne|vecer|\d{1,2}(?::\d\d|\.\d\d)?)\b/g;

/** Tvrdí odpověď za uživatele něco, co sám nenapsal? theirs = poslední zpráva druhé strany, mine = jeho zprávy. */
export function promises(reply, theirs = '', mine = []) {
  const r = plain(reply); const own = plain(mine.join(' '));
  const claimed = (re) => {
    const m = r.match(re);
    if (!m || own.includes(m[0].trim())) return false;
    // „mrknu, jestli ho mám“ ani „kdy můžu přijít?“ nic netvrdí
    return !/\b(?:jestli|zda|kdyz|kdyby|pokud|uvidim|zjistim|mrknu|podivam se|kdy|kde|v kolik|kolik|jak|co)\b[^.!?,]{0,20}$/.test(r.slice(0, m.index));
  };
  if (CLAIMS.some(claimed)) return true;
  // druhá strana nabídla dva termíny a odpověď jeden vybrala. Jen při vykání (řemeslník, doktor, úřad):
  // mezi kamarády je výběr drobnosti v pořádku a soudci ho pouštěli.
  const t = plain(theirs);
  if (/\bnebo\b/.test(t) && /\b(?:vam|vas|vami|vyhovuje vam|dekuji)\b/.test(`${t} ${r}`)) {
    const offered = [...new Set(t.match(DAYS) || [])];
    const named = offered.filter((w) => new RegExp(`\\b${w}\\b`).test(r));
    if (offered.length >= 2 && named.length === 1 && !own.includes(named[0])) return true;
  }
  return false;
}

/** Vybere návrh bez slibu za uživatele. Když žádný není, nechá odpověď, jak je. */
export function safer(reply, drafts = [], theirs = '', mine = []) {
  if (!promises(reply, theirs, mine)) return reply;
  return drafts.map((d) => String(d ?? '').trim()).find((d) => d && !promises(d, theirs, mine)) || reply;
}

/**
 * Rozepsaný text (draft) uživatele: model k němu u překladu občas přidal poděkování („Vielen Dank für Ihre Nachricht“)
 * nebo podpis („Cordialement“), které uživatel nenapsal. Tady se uberou, když nic takového v rozepsaném textu není.
 */
const THANKS_IN = /(d[ěe]kuj|d[íi]k|thank|thx|danke|dank|merci|gracias|grazie)/i;
const SIGN_IN = /(pozdrav|regards|gr[üu](ß|ss)e|cordialement|bien [àa] vous|saludos|cheers|best|thanks|d[íi]ky)/i;
const THANKS_OUT = /(?:^|(?<=[,.!?]))(\s*)(?:thank you|thanks|many thanks|vielen dank|danke|merci beaucoup|merci|d[ěe]kuji|d[íi]ky|gracias|grazie)(?: (?:so much|very much|beaucoup))? (?:for|f[üu]r|pour|za|por|per) (?:your|ihre|deine|votre|ta|tvou|va[šs]i|tvoji|su|la tua|vostro)? ?(?:message|email|e-mail|note|nachricht|mail|zpr[áa]vu|informaci|mensaje|messaggio)[^.!?\n]*[.!]?[ \t]*/giu;
const SIGN_LINE = /^(?:(?:best|kind|warm)\s+)?regards,?|^best,?|^cheers,?|^thanks,?|^(?:viele|liebe|beste)\s+gr[üu](?:ß|ss)e,?|^mit freundlichen gr[üu](?:ß|ss)en,?|^cordialement,?|^bien [àa] vous,?|^s pozdravem,?|^d[ěe]kuji,?|^saludos,?$/iu;
export function keepDraft(reply, draft) {
  let r = String(reply ?? '');
  const d = String(draft ?? '');
  if (!d.trim() || !r.trim()) return r;
  if (!THANKS_IN.test(d)) {
    // po uříznutí za čárkou („Hi Hannah, thank you… Sure“) pokračuje věta, takže první písmeno malé
    r = r.replace(THANKS_OUT, (m, space, off, all) => (/,\s*$/.test(all.slice(0, off)) && !space.includes('\n') ? `${space}\u0000` : space))
      .replace(/\u0000(\p{Lu})(?=\p{Ll})/gu, (m, c) => c.toLowerCase()).replace(/\u0000/g, '').replace(/\n{3,}/g, '\n\n');
  }
  if (!SIGN_IN.test(d)) {
    const lines = r.trimEnd().split('\n');
    while (lines.length > 1 && SIGN_LINE.test(lines.at(-1).trim()) && lines.at(-1).trim().length < 30) lines.pop();
    r = lines.join('\n');
  }
  r = r.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return r || String(reply);
}
