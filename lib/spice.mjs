// Koření zprávy: smích, emoji a oblíbená slova.
// Člověk je píše jen občas, ale AI je dávala skoro všude: „hh“ do poloviny odpovědí místo do každé páté, „tuff“ podle jediné zprávy.
// Z jedné odpovědi totiž nevidí ty minulé a „píše to často“ si přeloží jako „vždycky“. Proto o koření rozhoduje kód:
//   1. spočítá, v jaké části svých zpráv ho člověk má,
//   2. před každou odpovědí podle toho určí, jestli v ní smí být, a AI to řekne,
//   3. co AI přidá navíc, zase ubere.
import { words } from './fit.mjs';

const LAUGH = 'a?(?:ha){2,}h?|(?:he){2,}h?|(?:hi){2,}h?|h{2,}|x+d+|lo+l|lmao+|rofl|(?:ja){3,}|k{4,}|(?:ха){2,}|:-?d+';
const EMOJI = '\\p{Extended_Pictographic}(?:\\uFE0F|[\\u{1F3FB}-\\u{1F3FF}]|\\u200D\\p{Extended_Pictographic})*';
const SMILEY = '[:;]-?[)(*]+|<3+|\\^\\^';
const laughs = () => new RegExp(`(^|[\\s.,!?…])(?:${LAUGH})(?=$|[\\s.,!?…]|${EMOJI})`, 'giu');
const faces = () => new RegExp(`${EMOJI}|(?<=^|\\s)(?:${SMILEY})(?=$|\\s)`, 'giu');
export const hasLaugh = (t) => laughs().test(t);
/** Smích ve zprávě v základním tvaru: „hahahaha“ a „xdd“ jsou pořád „haha“ a „xd“. */
export const laughOf = (t) => t.match(laughs())?.[0].replace(/^[\s.,!?…]/, '').toLowerCase().replace(/^a?(ha|he|hi)\1+h?$/, '$1$1').replace(/^h{2,}$/, 'hh').replace(/^x+d+$/, 'xd').replace(/^:-?d+$/, ':D');
export const hasFace = (t) => faces().test(t);

const LEAST = 8; // z méně zpráv se nedá říct, jak často co píše
const KEEP = 8; // kolik posledních odpovědí se hlídá, ať se v nich neopakují stejná slova
const plain = (t) => String(t ?? '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();

// Obyčejná slova, která se opakovat můžou. Všechno ostatní, co se vrací z odpovědi do odpovědi, je tik.
export const COMMON = new Set(('a aby aha ahoj aj ale ani ano asi asik aspon at az ba bez bo bude budem budes budou budu by byl byla byli bylo bych bys byt cas cau ceka cekam celej cely chce chces chci chtel chtela co copak '
  + 'da dal dame dat dava den dik diky dlouho dneska dnes do dobra dobre dobrej dobry dolu doma domu dost dyt fakt fakticky hele hlavne hned hodne i ja jak jaka jake jaky jako jasne jasny je jeden jedna jeho jeji jen jenom jeste jestli ji jinak jindy jit jj jo jsem jsi jsme jsou jste '
  + 'k kam kazdej kazdy kde kdo kdy kdyz ke klidne kolik koukam ktera ktere kterej ktery ku kvuli libi ma mas me mel mela mi mit mne mnou moc moje moji mozna mrknu mu muj musi musim musis muze muzem muzes muzu my na nad nam napis nas ne nebo nebude nebyl neco nejak nejde nekde nekdo nekdy nema nemam nemas nemuzu nene neni nesel nestiham neumim nevadi nevim nez nic nikdo nikdy no nove novy nula '
  + 'o od odkdy ok on ona oni opravdu pak pani par po pod podle pohoda pohode porad potom potrebuju pred pres presne pri prijde prijdes prijdu pro proc prosim proste proto protoze prvni pry pujdem pujdu rad rada radsi rano rek reknu rikal rikala rovnou s sam se sem si snad spis spolu sranda stejne sto super ta tady tak taky takze tam te tebe teda ted tech ten tenhle tentokrat tezky ti to toho tohle tohodle tom tomu trochu trosku tu tvoje tvuj ty tyjo u uplne uz v vas vazne ve vecer vedet vic videt vim vis vlastne vsak vsechno vubec vzdycky z za zas zase zatim ze zejtra zitra zni zrovna '
  + 'the and you i it is im u ur to of in on for me my so that just yeah yes no not what when how are do dont can will be ok').split(' '));

/** V jaké části zpráv to člověk má. null = zpráv je málo. */
const share = (texts, has) => (texts.length < LEAST ? null : texts.filter(has).length / texts.length);

/**
 * Co smí být v téhle odpovědi.
 * texts = jeho vlastní zprávy podobným lidem, recent = co bylo v posledních odpovědích (viz usedIn), dice = náhoda (v testech pevná).
 */
export function spiceFor(texts = [], recent = [], dice = Math.random) {
  const may = (has, key) => {
    const s = share(texts, has);
    if (s === null) return !recent.slice(-2).some((r) => r[key]); // ještě ho neznáme: nejvýš v každé třetí
    if (s >= 0.5) return dice() < s;
    if (recent.at(-1)?.[key]) return false; // kdo to nepíše ani v každé druhé, nedostane to dvakrát po sobě
    return dice() < s / (1 - s); // o odpovědi, které to dostat nesměly, je potřeba šanci zvednout, ať to dohromady vyjde stejně často jako u něj
  };
  const seen = new Map();
  for (const r of recent.slice(-KEEP)) for (const w of new Set(r.words || [])) seen.set(w, (seen.get(w) || 0) + 1);
  const often = (w) => texts.length >= LEAST && texts.filter((t) => words(plain(t)).includes(w)).length / texts.length >= 0.15;
  return { laugh: may(hasLaugh, 'laugh'), face: may(hasFace, 'face'), avoid: [...seen].filter(([w, n]) => n >= 2 && !often(w)).map(([w]) => w).slice(0, 6) };
}

/** V práci, u zákazníků a cizích lidí smí být smích a emoji, jen když je tam člověk sám píše. own = jeho zprávy z chatu a podobným lidem. */
export const formalSpice = (spice, own = []) => spice && { ...spice, laugh: spice.laugh && own.some(hasLaugh), face: spice.face && own.some(hasFace) };

/** Co z koření v odpovědi zůstalo. Slova z chatu ani obyčejná slova se nepočítají, o těch je řeč. */
export function usedIn(reply, chat = []) {
  const there = new Set(chat.flatMap((t) => words(plain(t))));
  return { laugh: hasLaugh(reply), face: hasFace(reply), words: [...new Set(words(plain(reply.replace(laughs(), '$1'))))].filter((w) => w.length > 2 && !COMMON.has(w) && !there.has(w)) };
}

/** Pokyn k jedné odpovědi. Ukázka smíchu se dává jen tehdy, když v ní smí být. */
export function spiceNote(spice) {
  if (!spice) return '';
  const no = [!spice.laugh && 'smích (haha, xd, hh)', !spice.face && 'emoji ani smajlíka'].filter(Boolean).join(' ani ');
  return [
    no && `Do téhle odpovědi nedávej ${no}.`,
    spice.avoid?.length && `Tahle slova už byla v jeho posledních odpovědích, znovu je nepoužívej, leda by o nich byla řeč v tomhle chatu: ${spice.avoid.map((w) => `„${w}“`).join(', ')}.`,
  ].filter(Boolean).join(' ');
}

/** Ubere koření, které v odpovědi být nemá. Když je odpověď jen smích nebo jen emoji, zůstane: je to celá reakce. */
export function calm(reply, spice) {
  if (!spice || (spice.laugh && spice.face)) return reply;
  let out = reply;
  if (!spice.laugh) out = out.replace(laughs(), '$1');
  if (!spice.face) out = out.replace(faces(), '');
  if (out === reply) return reply;
  out = out.replace(/[^\S\n]+/g, ' ').replace(/ +([,.!?…])/g, '$1').replace(/([,.!?…])(?:\s*,)+/g, '$1').replace(/^[\s,.!…]+|[\s,]+$/g, '').trim();
  if (!words(out).length) return reply;
  return /^\p{Lu}/u.test(reply) ? out.replace(/^\p{L}/u, (c) => c.toUpperCase()) : out;
}

// Popis stylu psaný podle starších pravidel vypisoval oblíbená slova a smích („používáš slang: kamo, tuff“). Takové věty AI nedostane.
const LIST = /[„“”"(]|slang|zkratk|sm[íi]ch|sm[ěe]j|[úu]sm[ěe]v|smajl|emoji|srd[íi][čc]|pl[áa][čc]|obl[íi]ben|hl[áa][šs]k|\bxd\b|\bhh|haha/i;
// …a v tom, co na návrzích mění, má být jen podoba. O čem psát, rozhoduje chat: „vynech empatii“ nebo „neptej se“ odpovědi vyprázdnilo.
const ABOUT = /empati|soucit|povzbu|\brad[yu]?\b|ot[áa]z|pt[áa]/i;
const sentences = (t) => String(t || '').match(/[^.!?]+(?:[.!?]+|$)/g) || [];
export const calmText = (text, about = false) => sentences(text).filter((s) => !LIST.test(s) && !(about && ABOUT.test(s))).join('').replace(/\s+/g, ' ').trim();
