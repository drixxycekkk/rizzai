// Sběr dat a učení z chatů. Běží až po odeslání odpovědi, takže na něj nikdo nečeká:
//   1. snímek se přepíše do textu a uloží se celý přepis i se jmény, s kým a z jakého zařízení, a k němu snímek (lib/pictures.mjs).
//      Citlivý chat se neuloží vůbec
//   2. z dalšího podržení se pozná, co se s naším návrhem stalo: poslal ho, upravil, napsal něco jiného, nebo chtěl jiný
//   3. z jeho vlastních zpráv a z toho, co s návrhy dělá, vznikne popis, jak píše, a ten dostane model ke každé další odpovědi.
//      Do něj jména nepatří, AI by je pak psala i jiným lidem
//   4. až rozhovor skončí, zapíše se k člověku, se kterým si psal, pár věcí, na které jde příště navázat (lib/zapisnik.mjs)
//   5. spočítá se, co v jaké chvíli vychází: jak odpověděl a jak na to druhá strana reagovala (lib/podobni.mjs). Jen čísla, bez vět
// Co se ukládá, musí sedět s tím, co lidem říká web: /navod, /napsat, /nastaveni, otázky na úvodu a komentář ve zkratce.
import { PROMPT_VERSION } from './prompt.mjs';
import { langOf } from './fit.mjs';
import { allMessages } from './habits.mjs';
import { rowOf, maybeOf, maybeText, proven, writeRow, writeGoal, dropCil, sameHead, GONE } from './zapisnik.mjs';
import { isTable, tableOf, countIn, fateIn, echoTo, keysOf, whoIs } from './podobni.mjs';
import { joinTalk } from './talk.mjs';
import { makeSample, addSample, dropSample, hasSample, sampleFrom } from './vzory.mjs';
import { setGoal, dropGoal, hasGoal, goalsOnly, tidyGoal } from './cile.mjs';

const JOBS = 3; // kolik chatů se zpracovává najednou
const LAST_JOBS = 12; // a kolik, když se server vypíná a čeká se jen na ně
const QUEUE = 120; // kolik jich smí čekat (snímek je do té doby v paměti); víc se přeskočí
const TIMEOUT = 60000;
const RETRY = Number(process.env.CODEPSAT_LEARN_RETRY) || 8000; // za jak dlouho se přepis zkusí znovu, když AI zrovna nestíhá (ms)
const RECENT = 30; // kolik posledních návrhů se kontroluje, jestli už je vidět, co se s nimi stalo
const REMEMBER = 15 * 60 * 1000; // jak dlouho je poslední přepis v paměti, kvůli dalšímu návrhu ve stejném chatu
const CALM = Number(process.env.CODEPSAT_KLID) || 5 * 60 * 1000; // po jak dlouhém klidu v chatu se z něj napíšou poznámky (ms)
const OPEN = 300; // kolik rozhovorů na ně smí čekat (jejich snímky jsou do té doby v paměti); nad to se nejstarší dopíše hned
const PER_KIND = 40; // kolik vlastních zpráv člověka si pamatuje pro jeden vztah (kamarádi, rande, práce…)
const TOTAL = 120; // a kolik dohromady
const OURS = 60; // kolik našich odeslaných vět si pamatuje, ať se z nich neučí, ani když se v chatu objeví po čase znovu
const SAMPLES = 40; // stejné zprávy bez vztahu pro starší verzi serveru (během nasazení chvíli běží obě)
const FIRST = 8; // po kolika zprávách vznikne první popis stylu
const REFRESH = 10; // po kolika nových zprávách nebo poznaných návrzích se obnoví
const SETTLED = 0.5; // u toho, koho už známe, až po polovině zapamatovaných zpráv: popis se pak skoro nemění a píše ho dražší model
const CASES = 12; // kolik posledních návrhů a jejich osudů dostane popis stylu
const RULES = 4; // podle kterých pravidel se zprávy zapamatovaly; starší záznam se jednou přepočítá z uložených chatů
const STYLE_VERSION = 4; // popis psaný podle starších pravidel (bez toho, jak na co reaguje) se při dalším chatu napíše znovu
const RELEARN = 200; // kolik uložených chatů se projde znovu u zkratky se starším záznamem

// ---------- text ----------
/** Přepis jako čitelný text: nahoře s kým si píše a z jakého zařízení, pod tím jedna zpráva na řádek. */
export const toText = (messages, { who, device } = {}) => [
  who && `s kým: ${who}`, device && `zařízení: ${device}`, ...messages.map((m) => `${m.from === 'me' ? 'já' : 'protějšek'}: ${m.text}`),
].filter(Boolean).join('\n');
/** S kým a z jakého zařízení, z uloženého přepisu. U starších řádků chybí. */
export const headOf = (text) => {
  const line = (label) => String(text || '').match(new RegExp(`^${label}: (.*)$`, 'm'))?.[1] || null;
  return { who: line('s kým'), device: line('zařízení') };
};
export const fromText = (text) => String(text || '').split('\n').flatMap((line) => {
  const m = line.match(/^(já|protějšek): (.*)$/);
  return m ? [{ from: m[1] === 'já' ? 'me' : 'them', text: m[2] }] : [];
});

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Smaže z textu, podle čeho by šel někdo poznat: jména (seznam od modelu), e-maily, odkazy, profily a dlouhá čísla. */
export function mask(text, names = []) {
  let out = String(text ?? '')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[e-mail]')
    .replace(/\b(?:https?:\/\/|www\.)\S+|\b[\w-]+\.(?:cz|sk|com|net|org|eu|me|app|io)\/\S+/gi, '[odkaz]')
    .replace(/(^|[\s(])@[\p{L}\p{N}._]{2,}/gu, '$1[profil]')
    // telefon, číslo účtu nebo karty; čas a datum zůstanou
    .replace(/\+?\d[\d\s./-]{5,}\d/g, (n) => (n.replace(/\D/g, '').length >= 9 ? '[číslo]' : n));
  for (const name of [...names].sort((a, b) => b.length - a.length)) {
    if (name.length > 1) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(name)}(?![\\p{L}\\p{N}])`, 'giu'), '[jméno]');
  }
  return out;
}

// Slova, kde se jméno skloňuje jinak než koncovkou: Zuzka → Zuzce, Olga → Olze, Blanka → Blance.
const SOFTER = [['ka', 'ce'], ['ga', 'ze'], ['ha', 'ze'], ['cha', 'se']];
const ENDINGS = new Set(['a', 'e', 'i', 'o', 'u', 'y', 'ou', 'ovi', 'em', 'am', 'ami', 'ach', 'in', 'ina', 'ino', 'inu', 'iny', 'ine']);
/** Je slovo nějaký tvar jména? (Honza → Honzo, Honzovi; Marek → Markovi; Eva → Evu) */
function isName(word, name) {
  if (word === name) return true;
  if (name.length < 3 || word.length < name.length) return false;
  let same = 0;
  while (same < name.length && word[same] === name[same]) same += 1;
  const rest = word.slice(same);
  if (same >= 3 && same >= name.length - 1 && rest.length <= 4) return true;
  if (same === name.length - 1 && /[aeiouy]$/.test(name) && ENDINGS.has(rest)) return true;
  if (/e[^aeiouy]$/.test(name) && name.length >= 4 && word.startsWith(name.slice(0, -2) + name.slice(-1)) && word.length <= name.length + 3) return true;
  return SOFTER.some(([a, b]) => name.endsWith(a) && word === name.slice(0, -a.length) + b);
}
const flat = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Jako mask, a navíc smaže i jiné tvary jmen. Na texty, ke kterým seznam jmen přímo nevznikl: další návrh ve stejném chatu
 * a rozbor od AI. Radši smaže slovo navíc, než aby jméno prošlo.
 */
export function maskMore(text, names = []) {
  const parts = names.flatMap((n) => flat(n).split(/[^\p{L}\p{N}]+/u)).filter((n) => n.length > 1);
  return mask(text, names).replace(/(?<![[\p{L}\p{N}])[\p{L}\p{N}]+/gu, (w) => (parts.some((n) => isName(flat(w), n)) ? '[jméno]' : w));
}

/** Text jen na porovnání: malá písmena bez háčků, interpunkce a emoji. */
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 200);

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/**
 * Jak moc jsou si dvě zprávy podobné: 0 až 1. start = porovnat jen začátky (jedna z nich je zkrácená).
 * min = méně nikoho nezajímá: když se tolik liší už délkou, vrátí rovnou 0 a nepočítá dál.
 */
export function similarity(a, b, { start = false, min = 0 } = {}) {
  let [x, y] = [norm(a), norm(b)];
  if (!x || !y) return String(a).trim() === String(b).trim() ? 1 : 0; // samotné emoji
  if (start) { const n = Math.min(x.length, y.length); x = x.slice(0, n); y = y.slice(0, n); }
  if (x === y) return 1;
  const longer = Math.max(x.length, y.length);
  if (Math.min(x.length, y.length) < longer * min) return 0;
  return 1 - distance(x, y) / longer;
}

/** Mají dvě zprávy většinu slov společných, i když v jiném pořadí nebo je jedna zkrácená? */
function sameWords(a, b) {
  const rest = norm(b).split(' ');
  const mine = norm(a).split(' ');
  const shorter = Math.min(mine.length, rest.length);
  const same = mine.filter((w) => { const i = rest.indexOf(w); if (i >= 0) rest.splice(i, 1); return i >= 0; }).length;
  return same >= 3 && same / shorter >= 0.6;
}

// ---------- co se stalo po minulém návrhu ----------
export const isMark = (t) => /^(?:\s*\[[^\]]+\])+\s*$/.test(String(t ?? '')); // jen [fotka], [nálepka] a podobně

/**
 * Je to stejná zpráva ve dvou přepisech? Drobné překlepy nevadí. Obrázek model jednou zapíše jako [fotka] a podruhé jako
 * [příspěvek], a jméno občas smaže jen v jednom z nich („nee valina umi vysavat“ a „nee [jméno] umi vysavat“).
 */
function same(a, b) {
  if (a.from !== b.from) return false;
  if (isMark(a.text) && isMark(b.text)) return true;
  if (similarity(a.text, b.text, { min: 0.85 }) >= 0.85) return true;
  const [x, y] = [norm(a.text).split(' '), norm(b.text).split(' ')];
  return x.length === y.length && x.filter((w, i) => w === y[i]).length >= 2 && x.every((w, i) => w === y[i] || w === 'jmeno' || y[i] === 'jmeno');
}

/** Zprávy, které na novém snímku přibyly po konci staršího přepisu. null = je to jiná konverzace. */
export function newSince(old, now) {
  for (let i = old.length - 1; i >= Math.max(0, old.length - 3); i -= 1) {
    for (let j = now.length - 1; j >= 0; j -= 1) {
      if (!same(old[i], now[j])) continue;
      // „jj“ může být v každém chatu: musí sedět i zpráva před ní, nebo musí být dost dlouhá
      const sure = i > 0 && j > 0 ? same(old[i - 1], now[j - 1]) : norm(old[i].text).length >= 12;
      if (sure) return now.slice(j + 1);
    }
  }
  return null;
}

/** Co člověk po návrhu opravdu poslal a jestli to byl náš návrh. null = zatím nic neposlal. */
export function outcomeOf(reply, added) {
  const first = added.findIndex((m) => m.from === 'me');
  if (first < 0) return null;
  // jednu myšlenku lidi často pošlou ve víc bublinách za sebou
  const run = [];
  for (const m of added.slice(first)) { if (m.from !== 'me') break; run.push(m.text); }
  // porovnává se text: fotka nebo nálepka poslaná s ním návrh nemění
  const said = run.filter((t) => !isMark(t));
  const tries = [...said, said.join(' ')].filter(Boolean);
  const score = Math.max(0, ...tries.map((t) => similarity(reply, t)));
  const close = score >= 0.5 || tries.some((t) => sameWords(reply, t));
  return { sent: run.join(' '), outcome: score >= 0.9 ? 'sent' : close ? 'edited' : 'own', score };
}

/**
 * Co se stalo s dřívějšími návrhy, když je teď vidět nový přepis.
 * rows = dřívější návrhy od nejnovějšího { messages, reply, sent, outcome }. Vrací jen to, co se nově poznalo: [{ row, outcome, sent }].
 *   sent, edited, own = co po návrhu poslal
 *   again = chat stojí a řekl si o jiný návrh, nebo z několika našich návrhů poslal jiný
 */
export function resolve(rows, messages) {
  const found = [];
  const places = new Map(); // kolik zpráv od návrhu přibylo, tedy ke kterému místu v chatu patří → návrhy k němu
  for (const row of rows) {
    if (!row.reply || row.sent || (row.outcome && row.outcome !== 'again')) continue;
    const added = newSince(row.messages, messages);
    if (!added) continue;
    if (!added.length) { if (row.outcome !== 'again') found.push({ row, outcome: 'again', sent: null }); continue; }
    const result = outcomeOf(row.reply, added);
    if (!result) continue; // psal jen ten druhý, o našem návrhu to nic neříká
    if (!places.has(added.length)) places.set(added.length, []);
    places.get(added.length).push({ row, ...result });
  }
  const order = ['sent', 'edited', 'own'];
  for (const group of places.values()) {
    // Ke stejnému místu mohlo být návrhů víc: počítá se ten, který poslal. Když žádný, tak poslední, co dostal.
    group.sort((x, y) => order.indexOf(x.outcome) - order.indexOf(y.outcome) || (x.outcome === 'own' ? 0 : y.score - x.score));
    const [best, ...others] = group;
    found.push({ row: best.row, outcome: best.outcome, sent: best.sent });
    for (const x of others) found.push({ row: x.row, outcome: 'again', sent: best.sent });
  }
  return found;
}

/** Sedělo rychlé čtení (posledních pár zpráv) s pečlivým přepisem v tom, kdo co napsal? null = nejde porovnat. */
export function sidesOk(last, messages) {
  const checks = (last || []).flatMap((m) => {
    const hits = messages.filter((x) => similarity(m.text, x.text, { start: true }) >= 0.85);
    return hits.length ? [hits.some((x) => x.from === m.from)] : [];
  });
  return checks.length ? checks.every(Boolean) : null;
}

// Ukázkový chat z návodu (public/navod.html, krok 3). Podrží na něm každý nový člověk, ale jeho není: neuloží se a nic se z něj
// neučí. Jinak by každý od prvního dne „psal“ bez háčků a s „xd“.
const GUIDE = ['jak se dneska máš?', 'dneska uz toho mam fakt dost xd', 'to znám 😅 a co víkend, máš něco v plánu?'];
export const isGuide = (messages) => (messages || []).filter((m) => norm(m.text).length >= LONG && GUIDE.some((g) => similarity(m.text, g, { start: true }) >= 0.85)).length >= 2;

// ---------- co si z chatů pamatuje ----------
const LONG = 12; // od kolika znaků je shoda s naším návrhem jistá; „jj“ nebo „jasny“ píše každý sám
/** Je to náš návrh: celý, jeho kus, nebo náš návrh s něčím navíc? AI by se jinak učila sama od sebe. rows = naše poslední návrhy. */
function isOurs(text, rows, here) {
  const t = norm(text);
  if (!t) return false;
  const words = t.split(' ');
  return rows.some((c) => {
    const r = norm(c.reply);
    const ours = new Set(r.split(' '));
    const alike = (r && similarity(c.reply, text, { min: 0.75 }) >= 0.75)
      || (Math.min(t.length, r.length) >= LONG && (r.includes(t) || t.includes(r)))
      || (words.length >= 3 && words.every((w) => ours.has(w))) // jen z něj něco škrtl, slova jsou pořád naše
      || (c.outcome === 'sent' && ` ${norm(c.sent)} `.includes(` ${t} `)); // náš návrh poslaný po kouskách
    return alike && (t.length >= LONG || here(c));
  });
}

/**
 * Na co odpověděl: poslední zpráva druhé strany těsně před ním (i = místo jeho zprávy). Krátké „a?“ dostane i tu předchozí.
 * Jména a čísla ze značek zmizí, fotka nebo hlasovka zůstane: i na ty se nějak reaguje. null = začal sám nebo pokračuje.
 */
function answered(messages, i) {
  if (messages[i - 1]?.from !== 'them') return null;
  const clean = (m) => m.text.replace(/^\[jméno\]: /, '').replace(/\[(?:jméno|odkaz|profil|e-mail|číslo)\]/g, '').replace(/\s+/g, ' ').trim();
  const last = clean(messages[i - 1]);
  const before = messages[i - 2]?.from === 'them' && norm(last).length < LONG ? clean(messages[i - 2]) : '';
  return `${before} ${last}`.trim().slice(0, 120) || null;
}

/** Přidá k zapamatovaným zprávám nové vlastní zprávy člověka i s tím, komu je psal (whom) a na co odpovídaly. */
export function grow(style, messages, whom, rows) {
  const list = allMessages(style).map((m) => ({ ...m }));
  const keyOf = (t) => norm(t) || String(t).trim(); // samotné emoji k psaní taky patří
  const known = new Map(list.map((m) => [keyOf(m.t), m]));
  const here = (c) => !c.messages || Boolean(newSince(c.messages, messages)); // návrh ze stejného chatu
  const ours = [...(style?.nase || [])];
  let fresh = style?.fresh || 0;
  for (const [i, m] of messages.entries()) {
    const key = keyOf(m.text);
    if (m.from !== 'me' || key.length < 2) continue;
    if (/\[[^\]]+\]/.test(m.text)) continue; // [jméno], [fotka] a podobně: ať se taková značka nedostane do návrhu
    const old = known.get(key);
    const na = answered(messages, i);
    if (old) { if (whom && !old.k) old.k = whom; if (na && !old.na) old.na = na; continue; }
    if (ours.some((t) => similarity(t, m.text, { min: 0.85 }) >= 0.85)) continue;
    if (isOurs(m.text, rows, here)) { if (key.length >= LONG) ours.push(m.text.slice(0, 200)); continue; }
    const item = { k: whom || null, t: m.text.slice(0, 200), ...(na && { na }) };
    list.push(item);
    known.set(key, item);
    fresh += 1;
  }
  // každý vztah má svoje místo, ať zprávy kamarádům nevytlačí těch pár do práce
  const counts = new Map();
  const kept = [...list].reverse().filter((m) => { const n = (counts.get(m.k) || 0) + 1; counts.set(m.k, n); return n <= PER_KIND; }).slice(0, TOTAL).reverse();
  return { ...style, zpravy: kept, samples: kept.slice(-SAMPLES).map((m) => m.t), nase: ours.slice(-OURS), fresh };
}

/** Osudy posledních návrhů pro popis stylu. Bez těch, u kterých nevíme, bez samotných fotek a nálepek a bez „ano“, po kterém si člověk podržením řekl o „ne“: to není chyba návrhu. rows = od nejnovějšího. */
export const casesOf = (rows) => rows
  .filter((c) => c.reply && c.outcome && (c.outcome === 'again' ? c.info?.tah !== 'ano_ne' : !isMark(c.sent)))
  .slice(0, CASES)
  .map((c) => ({ outcome: c.outcome, reply: c.reply, sent: isMark(c.sent) ? null : c.sent || null, them: c.messages.findLast((m) => m.from === 'them')?.text.slice(0, 80) || null }));

/**
 * Projde uložené chaty jedné zkratky znovu od začátku (rows = od nejstaršího) a vrátí, co z nich jde vědět podle dnešních pravidel:
 * zapamatované zprávy a u kterých návrhů se změnilo, co se s nimi stalo. Co už z chatů poznat nejde, zůstane, jak je.
 * quiet = udělá z řádku řádek bez jmen; jen z něj se učí styl.
 */
export async function replay(rows, quiet = (r) => r) {
  const again = rows.map((r) => ({ ...r, outcome: null, sent: null }));
  const soft = again.map((r) => quiet(r));
  let style = null;
  for (let i = 0; i < again.length; i += 1) {
    const from = Math.max(0, i - RECENT);
    if (again[i].sides_ok !== false) {
      for (const c of resolve(again.slice(from, i).reverse(), again[i].messages)) {
        Object.assign(c.row, { outcome: c.outcome, sent: c.sent });
        soft[again.indexOf(c.row)] = quiet(c.row);
      }
      style = grow(style, soft[i].messages, soft[i].whom, [{ reply: soft[i].reply }, ...soft.slice(from, i).reverse()]);
    }
    if (i % 10 === 9) await new Promise(setImmediate); // ať mezitím server odpovídá
  }
  const changes = again.flatMap((r, i) => (r.outcome && (r.outcome !== rows[i].outcome || r.sent !== (rows[i].sent ?? null)) ? [{ id: r.id, outcome: r.outcome, sent: r.sent }] : []));
  return { style, changes, rows: again.map((r, i) => (r.outcome ? r : { ...r, outcome: rows[i].outcome ?? null, sent: rows[i].sent ?? null })) };
}

/** Proč AI odpověděla zrovna takhle a odkud to přišlo: rozbor chatu, kolikátý návrh to byl, kudy šel, jak byl rychlý a z jakého telefonu. */
function details({ info, nth, route, ms, version, agent, screen, second, arm }, names) {
  const yes = (v) => String(v || '').toLowerCase() === 'ano' || undefined;
  const all = {
    situace: String(info?.situace || '').slice(0, 200), tah: info?.tah, odkud: info?.odkud, jazyk: info ? langOf(info.lang) : undefined, na_rade: info?.turn,
    pauza: yes(info?.pauza), podvod: yes(info?.podvod), rozepsano: String(info?.rozepsano || '').trim().slice(0, 500),
    cil: info?.cil, // o co uživateli v chatu jde (lib/cile.mjs)
    druhy: String(second || '').slice(0, 300), rada: arm, // druhý nápad, který AI napsala a neposlala, a jestli dostala radu, co vychází podobným lidem
    navrh: nth, cesta: route, ms, zkratka: version || undefined, jmena: names.length ? names : undefined, agent, obrazovka: screen ? `${screen.w}x${screen.h}` : undefined,
  };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined && v !== null && v !== ''));
}

// ---------- práce na pozadí ----------
const CHATS = ['chat', 'skupina']; // z čeho se učí; ostatní (e-mail, chat kamaráda, profil, jiná obrazovka) se jen uloží

// hit = počítadlo do přehledu: kolik chatů se uložilo, kolik bylo citlivých a kolik se nepovedlo. crowd = co vychází všem (lib/podobni.mjs)
export function createLearning({ ai, phones, pictures, log, days, hit = () => {}, crowd = null }) {
  const isOn = async (phone) => { const row = await phones.get(phone); return row?.learn ? row : null; };

  // Poslední přepis každé zkratky (jen v paměti, pár minut). Když si člověk ve stejném chatu řekne o jiný návrh,
  // uloží se k němu bez dalšího čtení snímku.
  const latest = new Map(); // otisk zkratky → { id, at, … }
  setInterval(() => { for (const [phone, x] of latest) if (Date.now() - x.at > REMEMBER) latest.delete(phone); }, 60e3).unref();

  // přetížení nebo výpadek spojení: za chvilku to většinou projde, chyba v požadavku by se jen opakovala
  const PASSING = new Set(['rate_limit', 'network', 'api', 'aborted', 'bad_json']);
  async function patient(fn) {
    const go = () => slot(() => fn({ signal: AbortSignal.timeout(TIMEOUT) }));
    try { return await go(); } catch (e) {
      if (!PASSING.has(e.code)) throw e;
      await new Promise((ok) => setTimeout(ok, RETRY));
      return go();
    }
  }

  /** Uložené konverzace, ze kterých se dá učit. */
  const chatsOf = (rows) => rows.map((c) => ({ ...c, messages: fromText(c.chat) })).filter((c) => c.messages.length && (!c.kind || CHATS.includes(c.kind)));
  /** Řádek bez jmen a čísel, jen pro popis stylu. */
  const quiet = (c, names = []) => {
    const hide = (t) => (t ? maskMore(t, [...names, ...(c.info?.jmena || [])]) : t);
    return { ...c, reply: hide(c.reply), sent: hide(c.sent), messages: c.messages.map((m) => ({ ...m, text: hide(m.text) })) };
  };

  /** Uloží konverzaci a k ní snímek. Když snímek uložit nejde, text zůstane. */
  async function store(job, row) {
    const made = await phones.chats.add(row);
    if (!(await isOn(job.phone))) return;
    try { await pictures.save(made, job.image); hit('snimky'); } catch (e) { hit('snimky_chyba'); log(`snímek: ${e.message}`); return; }
    if (!(await isOn(job.phone))) await pictures.drop([made]).catch(() => {});
  }

  /** Co tomuhle člověku vychází. Kdo tabulku ještě nemá, tomu se jednou spočítá z uložených chatů. null = nepovedlo se, zkusí se to znovu u dalšího chatu. */
  async function tableFor(phone, style) {
    if (isTable(style?.vychazi)) return structuredClone(style.vychazi); // kopie: uloží se až na konci, a když se to nepovede, nezůstane napůl započítaná
    try { return tableOf(chatsOf(await phones.chats.recent(phone, RELEARN)).reverse()); } catch (e) { log(`co vychází: ${e.message}`); return null; }
  }

  /** Zkratka se záznamem ze starší verze učení: jednou se projdou všechny její uložené chaty znovu. */
  async function relearn(phone, old) {
    const { style, changes, rows } = await replay(chatsOf(await phones.chats.recent(phone, RELEARN)).reverse(), quiet);
    for (const { id, ...result } of changes) await phones.chats.update(id, result);
    const known = style?.zpravy?.length || 0;
    log(`učení: starší záznam přepočítaný (chatů ${rows.length}, vlastních zpráv ${known}, doplněno návrhů ${changes.length})`);
    // popis stylu vznikl podle starých pravidel, takže se hned napíše znovu
    return { ...style, text: old?.text || null, gender: old?.gender || null, fresh: known };
  }

  // Rozhovory, ze kterých se poznámky teprve napíšou. Dřív se psaly po každém podržení, i když si člověk psal pořád s jedním. Teď jednou,
  // až se v chatu pár minut nic neděje, nebo když přejde do jiného: stojí to zlomek a AI u toho vidí celý rozhovor.
  const talks = new Map(); // otisk zkratky → { seen, images, timer }

  /** Přidá chat k rozhovoru, který zrovna běží. Když je to jiný, z toho minulého se nejdřív napíšou poznámky. */
  async function follow({ phone, image, small }, seen) {
    const old = talks.get(phone);
    const goesOn = old && sameHead(old.seen, seen) && newSince(old.seen.messages, seen.messages);
    if (old && !goesOn) await settle(phone, old);
    if (!(await isOn(phone))) return;
    const messages = goesOn ? joinTalk(old.seen.messages, seen.messages) : seen.messages;
    const talk = {
      seen: { who: seen.who || (goesOn && old.seen.who) || '', app: seen.app === 'jina' && goesOn ? old.seen.app : seen.app, messages },
      // Den je napsaný jen na snímku. Co z obrazovky odjelo, to ukáže první snímek rozhovoru, zbytek poslední.
      images: [...(goesOn && messages.length > seen.messages.length ? [old.images[0]] : []), small || image],
    };
    clearTimeout(old?.timer);
    talks.set(phone, talk);
    rest(phone, talk);
    if (talks.size > OPEN) { const [first, x] = talks.entries().next().value; queue(first, () => settle(first, x)); }
  }
  /** Odpočet do poznámek. Každé podržení v tom samém chatu ho pustí znovu. */
  function rest(phone, talk = talks.get(phone)) {
    if (!talk) return;
    clearTimeout(talk.timer);
    talk.timer = setTimeout(() => queue(phone, () => settle(phone, talk)), CALM);
    talk.timer.unref?.();
  }
  const leave = (phone) => { clearTimeout(talks.get(phone)?.timer); talks.delete(phone); };

  /** Rozhovor skončil: napíšou se z něj poznámky. */
  async function settle(phone, talk) {
    if (talks.get(phone) !== talk) return; // mezitím se dopsal, nebo ho člověk smazal
    leave(phone);
    const row = await isOn(phone);
    const write = row && await jot(talk, row.style?.lide || []);
    const now = write && await isOn(phone); // zápis chvíli trval: v nastavení mohl mezitím někoho smazat, nebo učení vypnout
    if (!now) return;
    const { lide = [], ...style } = now.style || {};
    const people = write(lide);
    await phones.set(phone, { style: { ...style, ...(people.length && { lide: people }) } });
  }

  /**
   * Zápisník: co si z rozhovoru pamatovat o druhé straně, ať na to jde za pár dní navázat. Vrací, jak se to do něj zapíše,
   * nebo null, když není ke komu. Když to AI nezvládne, nic se neděje: zapíše se to z příštího chatu.
   */
  async function jot({ images, seen }, list) {
    const chat = { who: seen.who, app: seen.app, messages: seen.messages };
    const old = rowOf(list, chat);
    if (!seen.who && !old) return null; // nahoře není vidět jméno a podle zpráv to nikdo známý není
    const maybe = maybeOf(list, chat); // stejné jméno v jiné appce: může to být ten samý člověk
    const now = new Date();
    try {
      const x = await patient((o) => ai.note({ image: images, messages: seen.messages, who: seen.who, known: old?.veci || [], maybe: maybe && maybeText(maybe, now), now }, o));
      const same = proven(x, chat, maybe, list, now);
      hit('zapis');
      if (same) hit('zapis_spojeni');
      return (fresh) => {
        // mezitím ho člověk mohl v nastavení smazat, a to platí
        if ([old, maybe].some((r) => r && !fresh.some((f) => f.id === r.id))) return fresh;
        return writeRow(fresh, chat, x.veci, now, { maybe: maybe && fresh.find((f) => f.id === maybe.id), same, ne: x.stejny === 'ne' });
      };
    } catch (e) {
      hit('zapis_chyba');
      log(`zápisník: ${e.message}`);
      return null;
    }
  }

  async function learn(job) {
    const { phone, reply, last, tone } = job;
    if (job.ready) await job.ready; // první zapnutí učení v DB nesmí předběhnout čtení v isOn
    if (!(await isOn(phone))) return 'vypnuté';
    let seen = latest.get(phone);
    const kept = Boolean(seen && job.id && seen.id === job.id);
    let tokens = 'přepis z minula';
    if (!kept) {
      const x = await patient((o) => ai.read({ image: job.image, reply, wide: job.wide }, o));
      tokens = `tokeny ${x.usage?.input_tokens ?? '?'}/${x.usage?.output_tokens ?? '?'}`;
      const kind = job.only || x.kind; // e-mail a chat kamaráda pozná už odpověď
      const chat = CHATS.includes(kind) && x.messages.length > 0;
      // z citlivého chatu nezůstane nic ani v paměti
      seen = { id: job.id, at: Date.now(), private: x.private, ...(x.private ? {} : {
        app: x.app, kind, who: x.title, names: x.names, ok: chat ? sidesOk(last, x.messages) : null, messages: x.messages, chat,
      }) };
      if (await isOn(phone)) { // učení mohl mezitím vypnout, pak si server nesmí nechat nic ani v paměti
        latest.set(phone, seen);
        if (seen.chat) job.onRead?.(x.messages, seen.ok); // další návrh ve stejném chatu pak zná celý snímek, ne jen poslední čtyři zprávy
      }
      hit(x.private ? 'uceni_citlive' : seen.chat ? 'uceni_ok' : 'uceni_nic');
    }
    if (seen.private) return `citlivý chat, nic se neuložilo, ${tokens}`;
    const row = await isOn(phone); // mezitím mohl člověk učení vypnout
    if (!row) return 'vypnuté';

    const { messages, names, ok } = seen;
    const entry = {
      phone, app: seen.app, kind: seen.kind, whom: job.whom || null, chat: toText(messages, { who: seen.who, device: job.device }), reply, tone, sides_ok: ok,
      model: job.model || ai.model, prompt: PROMPT_VERSION, info: details(job, names),
    };
    if (!seen.chat) {
      await store(job, entry);
      return `uložené bez učení (${seen.kind}), ${tokens}`;
    }
    let recent = chatsOf(await phones.chats.recent(phone, RECENT));
    let style = row.style;
    let current = style?.v === RULES || !recent.length;
    if (!current) {
      try { style = await relearn(phone, style); recent = chatsOf(await phones.chats.recent(phone, RECENT)); current = true; } catch (e) { log(`učení (starší záznam): ${e.message}`); } // zkusí se to znovu u dalšího chatu
    }

    // Rychlé a pečlivé čtení se neshodly, kdo co napsal. Uloží se to s poznámkou, ale neučí se z toho: do stylu by se dostala cizí slova.
    const sure = ok !== false;
    if (!sure && !kept) hit('uceni_strany');
    const table = await tableFor(phone, row.style);
    const news = sure ? resolve(recent, messages) : [];
    for (const { row: c, outcome, sent } of news) {
      if (table) fateIn(table, c, outcome, { was: c.outcome, echo: echoTo(sent, { messages }) });
      await phones.chats.update(c.id, { outcome, sent });
      Object.assign(c, { outcome, sent });
    }
    // komu píše, se ze snímku občas nepozná; u stejného chatu to platí i z minula
    const whom = job.whom || (seen.kind === 'skupina' ? 'skupina' : null) || recent.find((c) => c.whom && newSince(c.messages, messages))?.whom || null;
    if (table && sure) countIn(table, { messages, whom, info: entry.info }, keysOf(recent));
    await store(job, { ...entry, whom });

    // odsud dál bez jmen: popis stylu dostane AI ke každé odpovědi, i když píše někomu jinému
    const mine = messages.map((m) => ({ ...m, text: mask(m.text, names) }));
    const suggested = kept ? maskMore(reply, names) : mask(reply, names); // jména z dalšího návrhu v seznamu být nemusí
    const known = recent.map((c) => quiet(c, names));
    style = { ...(sure ? grow(style, mine, whom, [{ reply: suggested }, ...known]) : { fresh: 0, ...style }), ...(current ? { v: RULES } : {}) };
    if (style.text) style.fresh += news.length;
    let note = '';
    const due = style.text ? Math.max(REFRESH, Math.round((style.zpravy?.length || 0) * SETTLED)) : FIRST;
    if (style.fresh >= due || (style.text && style.sv !== STYLE_VERSION)) {
      try {
        const learned = await slot(() => ai.style({ messages: style.zpravy, cases: casesOf(known) }, { signal: AbortSignal.timeout(TIMEOUT) }));
        if (learned.text) {
          style = { ...style, text: learned.text, navrhy: learned.navrhy || null, reakce: learned.reakce || null, gender: learned.gender || style.gender || null, sv: STYLE_VERSION, fresh: 0, at: new Date().toISOString() };
          note = ', styl obnovený';
        }
      } catch (e) {
        note = `, styl se nepovedl (${e.message})`; // zkusí se to znovu u dalšího chatu
      }
    }
    const now = await isOn(phone); // popis stylu chvíli trval: v nastavení mohl mezitím někoho smazat, nebo učení vypnout
    if (!now) return 'vypnuté';
    for (const own of ['lide', 'vzory', 'cile']) delete style[own];
    if (table) style.vychazi = { ...table, kdo: whoIs(style) };
    // Do pole napsal, o co mu v tomhle chatu jde: zapíše se to k člověku, se kterým chat je.
    let lide = now.style?.lide || [];
    if (job.goal && seen.kind === 'chat') {
      const set = writeGoal(lide, { who: seen.who || '', app: seen.app, messages: sure ? messages : [] }, job.goal.co);
      hit(set ? 'cil_v_chatu' : 'cil_neznamy');
      if (set) lide = set;
    }
    // poznámky o lidech, cíle a vlastní vzory se mohly mezitím změnit v nastavení: platí ty, co jsou teď uložené
    const { vzory = [], cile = [] } = now.style || {};
    await phones.set(phone, { style: { ...style, ...(lide.length && { lide }), ...(vzory.length && { vzory }), ...(cile.length && { cile }) } });
    if (table) crowd?.put(phone, style.vychazi);
    if (kept) rest(phone); // jen si řekl o jiný návrh, v chatu nic nepřibylo
    else if (seen.kind === 'chat' && sure) await follow(job, seen); // kde nesedí, kdo co napsal, by se poznámky zapsaly obráceně
    const fates = news.length ? `, poznané návrhy ${news.length}` : '';
    return `uložený přepis (${messages.length} zpráv, kdo co napsal ${ok === null ? 'neověřeno' : ok ? 'sedí' : 'NESEDÍ'})${fates}${note}, ${tokens}`;
  }

  // Chaty jedné zkratky jdou po sobě (ať si nepřepisují styl), různé zkratky nejvýš JOBS najednou.
  const chains = new Map();
  const line = [];
  let running = 0;
  let waiting = 0;
  let jobs = JOBS;
  async function slot(fn) {
    if (running >= jobs) await new Promise((go) => line.push(go));
    running += 1;
    try { return await fn(); } finally { running -= 1; line.shift()?.(); }
  }

  /**
   * Zařadí chat ke zpracování a hned se vrátí.
   * id = číslo přepisu: další návrh ve stejném chatu má stejné jako ten první, takže se snímek nečte znovu.
   * goal = { co }, když si do pole pro zprávu napsal, o co mu v tomhle chatu jde ('' = už o nic).
   */
  function observe(job) {
    if (waiting >= QUEUE) { log('učení: je toho moc najednou, tenhle chat přeskakuju'); return; }
    waiting += 1;
    queue(job.phone, () => learn(job).then((result) => log(`učení: ${result}`)).finally(() => { waiting -= 1; }));
  }
  function queue(phone, work) {
    const next = (chains.get(phone) || Promise.resolve())
      .then(work)
      .catch((e) => { hit('uceni_chyba'); log(`učení chyba: ${e.message}`); })
      .finally(() => { if (chains.get(phone) === next) chains.delete(phone); });
    chains.set(phone, next);
  }

  /** Člověk si otevřel nastavení: poznámky z rozdělaného rozhovoru se napíšou hned, ať je tam vidí. Vrací, jestli se zrovna píšou. */
  function hurry(phone) {
    const talk = talks.get(phone);
    if (talk) queue(phone, () => settle(phone, talk));
    return chains.has(phone);
  }

  /** Vymaže ze zápisníku jednoho člověka i s poznámkami o něm. */
  async function forgetOne(phone, id) {
    const drop = async () => {
      const row = await isOn(phone);
      const talk = talks.get(phone);
      if (talk && rowOf(row?.style?.lide || [], talk.seen)?.id === id) leave(phone); // z rozdělaného rozhovoru by se zapsal znovu
      if (row?.style?.lide?.some((r) => r.id === id)) await phones.set(phone, { style: { ...row.style, lide: row.style.lide.filter((r) => r.id !== id) } });
      ai.forget?.(phone);
    };
    await drop();
    chains.get(phone)?.then(drop).catch((e) => log(`zápisník (mazání): ${e.message}`)); // rozepsaný zápis by ho mohl vrátit
  }

  /**
   * Vlastní vzor z nastavení. navrh = číslo uloženého chatu, u kterého návrh nesedl (null = jeho první zpráva), drop = který vzor smazat.
   * Nečeká na učení, které zrovna běží. To si na konci vezme, co je uložené, ale mohlo to číst těsně předtím, proto se po něm vzor zkontroluje.
   * Vrací false, když ten chat není jeho.
   */
  async function sample(phone, { text, navrh = null, drop = null, more = null }) {
    if (more) { // odpovědi ze hry na /ty
      const list = more.map((m) => makeSample(m)).filter(Boolean);
      const add = async () => { const style = (await phones.get(phone))?.style || {}; if (list.every((m) => hasSample(style, m.id))) return; await phones.set(phone, { style: list.reduce(addSample, style) }); };
      await add();
      chains.get(phone)?.then(add).catch((e) => log(`vzory: ${e.message}`));
      return true;
    }
    let made = null;
    if (navrh) {
      const chat = (await phones.chats.recent(phone, 60)).find((c) => c.id === navrh);
      if (!chat) return false;
      made = makeSample(sampleFrom(chat, text));
    } else if (!drop) made = makeSample({ t: text, k: 'rande', kde: 'prvni' });
    const put = async () => {
      const style = (await phones.get(phone))?.style || {};
      if (drop ? !hasSample(style, drop) : hasSample(style, made.id)) return;
      await phones.set(phone, { style: drop ? dropSample(style, drop) : addSample(style, made) });
    };
    await put();
    chains.get(phone)?.then(put).catch((e) => log(`vzory: ${e.message}`));
    return true;
  }

  /**
   * Cíl z nastavení (lib/cile.mjs). chat = číslo uloženého chatu, cíl pak patří člověku, se kterým byl. k = druh chatu, kdyz = situace vlastními
   * slovy, id = který cíl přepsat, drop = který smazat (u člověka je to číslo jeho řádku v zápisníku).
   * Po učení, které zrovna běží, se to zkontroluje ještě jednou, stejně jako u vzorů. Vrací false, když není ke komu nebo k čemu ho uložit.
   */
  async function goal(phone, { co = '', chat = null, k = null, kdyz = '', id = null, drop = null }) {
    const text = tidyGoal(co);
    if (!drop && !text) return false;
    let seen = null;
    if (chat) {
      const row = (await phones.chats.recent(phone, 60)).find((c) => c.id === chat);
      seen = row && { who: headOf(row.chat).who || '', app: row.app || 'jina', messages: fromText(row.chat) };
      if (!seen?.who) return false;
    }
    const change = (style) => {
      const lide = style.lide || [];
      const at = (list) => ({ ...style, lide: list });
      if (drop) return hasGoal(style, drop) ? dropGoal(style, drop) : lide.some((r) => r.id === drop && r.cil) ? at(dropCil(lide, drop)) : style;
      const mine = seen ? rowOf(lide, seen) : id && lide.find((r) => r.id === id);
      if (mine?.cil === text) return style;
      if (seen) return at(writeGoal(lide, seen, text));
      if (mine) return at(lide.map((r) => (r === mine ? { ...r, cil: text } : r)));
      if ((style.cile || []).some((c) => c.co === text && (id ? c.id === id : k ? c.k === k : c.kdyz === kdyz))) return style;
      const was = (style.cile || []).find((c) => c.id === id);
      return setGoal(style, { k: was?.k || k, kdyz: was?.kdyz || kdyz, co: text, id: was ? id : null });
    };
    const put = async () => {
      const style = (await phones.get(phone))?.style || {};
      const next = change(style);
      if (next && next !== style) await phones.set(phone, { style: next });
      return Boolean(next);
    };
    const ok = await put();
    if (ok) chains.get(phone)?.then(put).catch((e) => log(`cíl: ${e.message}`));
    return ok;
  }

  /** Vypne učení a smaže všechno, co z něj je: přepisy, snímky, naučený styl i jméno, které telefonu dal majitel na /admin. Zůstanou jen cíle, které nejsou u lidí: to je nastavení. */
  async function forget(phone) {
    const wipe = async () => {
      await pictures.drop(await phones.chats.ids(phone)); // nejdřív snímky, bez řádků by k nim nevedla cesta
      await pictures.name(phone, '');
      await phones.chats.clear(phone);
      await phones.set(phone, { style: goalsOnly((await phones.get(phone))?.style) });
    };
    latest.delete(phone);
    leave(phone);
    ai.forget?.(phone);
    crowd?.drop(phone);
    await phones.set(phone, { learn: false, learn_at: null });
    // Nejde to smazat celé: učení zůstane zapnuté a člověk uvidí, že se to nepovedlo. Jinak by web tvrdil, že je smazáno.
    try { await wipe(); } catch (e) { await phones.set(phone, { learn: true, learn_at: new Date().toISOString() }).catch(() => {}); throw e; }
    // kdyby se právě teď nějaký chat ukládal, smaže se hned po něm
    chains.get(phone)?.then(async () => { if (!(await isOn(phone))) { latest.delete(phone); crowd?.drop(phone); await wipe(); } }).catch((e) => log(`učení (mazání): ${e.message}`));
  }

  /** Jednou denně smaže přepisy a snímky starší než days dní. */
  function cleanup() {
    if (!(days > 0)) return;
    const run = () => {
      const before = new Date(Date.now() - days * 86400e3).toISOString();
      for (const x of [phones.chats, pictures]) x.purge(before).catch((e) => log(`učení (stará data): ${e.message}`));
      // Kdo blynkr přestal používat, u toho nezůstanou ani poznámky o lidech. U ostatních staré maže každý další zápis.
      (async () => {
        for (const { id, style } of await phones.list({ before: new Date(Date.now() - GONE * 86400e3).toISOString() })) {
          if (!style?.lide) continue;
          const { lide, ...rest } = style;
          await phones.set(id, { style: rest });
        }
      })().catch((e) => log(`zápisník (stará data): ${e.message}`));
    };
    setTimeout(run, 60e3).unref();
    setInterval(run, 86400e3).unref();
  }

  /** Až doběhne všechno rozepsané a poznámky z rozdělaných rozhovorů (při vypnutí serveru, ať se to neztratí). */
  async function drain() {
    jobs = LAST_JOBS;
    do {
      for (const [phone, talk] of talks) queue(phone, () => settle(phone, talk));
      await Promise.allSettled([...chains.values()]);
    } while (talks.size);
  }

  return { observe, sample, goal, forget, forgetOne, hurry, cleanup, drain };
}
