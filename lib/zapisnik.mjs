// Zápisník o lidech: ke každému, s kým si uživatel píše, pár věcí, na které jde za pár dní navázat (pohovor v pondělí, domluvené
// kino, slíbená vrtačka). Bez něj AI ví jen to, co je zrovna na snímku. Píše ho levný model až po odeslání odpovědi (NOTE
// v lib/prompt.mjs), takže na něj nikdo nečeká. Leží u naučeného stylu (style.lide): jen se zapnutým učením a maže se s ním.
// Z citlivých chatů, ze skupin a z chatů kamarádů se nezapisuje nic.
//
// Nejhorší, co se může stát, je splést dva lidi. Stejný člověk je to proto jen tehdy, když sedí uživatelské jméno, jméno z kontaktů,
// jméno i příjmení, nebo je v chatu vidět jeho poslední známá zpráva. Dvě Terezy ze seznamky mají každá svůj řádek.
//
// Jeden člověk může být ve víc appkách (seznamka → Instagram → WhatsApp). Spojí se, jen když dal svoje uživatelské jméno, nebo když je
// v novém chatu zpráva, která to dokazuje. Podle samotného jména, stylu psaní ani emoji ne. Spojuje se jen uvnitř zápisníku jednoho
// uživatele, nikdy mezi uživateli, a k anonymnímu účtu se jméno nehledá.
//
// Řádek: { id, kde: [{ app, kdo, konec }], veci: [{ co, den }], cil, ig, jinam, jak, zkus, at }
// cil = o co uživateli u tohohle člověka jde (lib/cile.mjs). Zadal ho sám, takže řádek s cílem zůstane, i když o něm není co zapsat.
// Lidé ze seznamky, o kterých není co zapsat, tu pár týdnů zůstanou bez poznámek: aby se vědělo, že Kláry jsou dvě.
import { similarity } from './learning.mjs';

const PEOPLE = 40; // o kolika lidech nejvýš
const PLACES = 3; // v kolika appkách nejvýš
const THINGS = 4; // kolik věcí ke každému
const LENGTH = 90; // jedna věc je krátká poznámka, ne opsaná zpráva
export const GONE = 60; // po kolika dnech bez chatu člověk ze zápisníku zmizí
const BARE = 21; // a po kolika, když o něm není nic zapsané
const BARES = 30; // kolik takových nejvýš
const MOVED = 10; // „to jsem ja z tinderu“ píše někdo, s kým sis psal teď, ne před měsícem
const PASSED = 7; // kolik dní po události má ještě smysl se na ni zeptat
const ROOM = 2600; // kolik znaků zápisníku dostane AI k jedné odpovědi: asi 25 lidí, i s pokyny nejvýš 4,5 haléře
const SURE = 12; // od kolika písmen je zpráva tak zvláštní, že se podle ní pozná chat; „jj“ píše každý
const TRIES = 3; // kolikrát se zkusí, jestli je nový člověk někdo známý odjinud. Čím víc pokusů, tím spíš by se jednou spletly.
const DAY = 24 * 60 * 60 * 1000;

const APPS = {
  instagram: 'Instagram', whatsapp: 'WhatsApp', messenger: 'Messenger', imessage: 'Zprávy', sms: 'Zprávy', snapchat: 'Snapchat', tinder: 'Seznamka', bumble: 'Seznamka', badoo: 'Seznamka',
  hinge: 'Seznamka', telegram: 'Telegram', viber: 'Viber', linkedin: 'LinkedIn', slack: 'Slack', teams: 'Teams', discord: 'Discord', tiktok: 'TikTok',
};
// Tady je nahoře jméno z kontaktů. To si každý píše sám, takže dvě stejná nemívá.
const CONTACTS = new Set(['whatsapp', 'imessage', 'sms', 'viber']);

const flat = (s) => String(s ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const letters = (s) => flat(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const alike = (s) => letters(s).replace(/[l1|]/g, 'i').replace(/0/g, 'o'); // při čtení ze snímku se pletou: „Vlk“ a „VIk“
/** Začátek textu do daného počtu znaků, ale celá slova. */
const short = (t, max) => (t.length <= max ? t : t.slice(0, max + 1).replace(/\s+\S*$/, '') || t.slice(0, max));

// ---------- kdo je kdo ----------
/** Uživatelské jméno: jedno slovo s podtržítkem, s tečkou uprostřed nebo s číslicí. „Ing.“ ani „24“ ne. */
const isNick = (s) => /\p{L}{2}/u.test(s) && (/_/.test(s) || /[.\d]/.test(s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')));

/** Z hlavičky chatu („Viktorie, viki_x“) jméno a uživatelské jméno. */
export function nameOf(title, app) {
  const parts = String(title ?? '').split(/[,|>\n]+/).map((s) => s.trim()).filter(Boolean);
  let nick = parts.flatMap((s) => s.split(/\s+/)).find(isNick) || '';
  // „Honza, honzavot“: v téhle dvojici je druhé vždycky uživatelské jméno, i bez teček a čísel
  if (!nick && parts.length > 1 && !CONTACTS.has(app)) nick = parts.slice(1).find((s) => /^(?!(?:online|offline|active|typing)$)[a-z][a-z0-9]{3,}$/.test(s)) || '';
  return { nick, name: parts.find((s) => !s.split(/\s+/).includes(nick)) || '' };
}
const nickKey = (s) => alike(s).replace(/ /g, '');
/** Může to být podle hlavičky ten samý chat? Když v jedné jméno vidět není, nevadí to. */
export function sameHead(a, b) {
  if (!a.who || !b.who) return true;
  const [x, y] = [nameOf(a.who, a.app), nameOf(b.who, b.app)];
  return Boolean((x.nick && nickKey(x.nick) === nickKey(y.nick)) || (x.name && alike(x.name) === alike(y.name)));
}
/**
 * Zprávy a SMS jsou jedna appka. Seznamky taky: čtení si je plete a stejný chat pojmenovalo při třech podrženích po sobě pokaždé jinak.
 */
const kin = (app) => (app === 'sms' ? 'imessage' : APPS[app] === 'Seznamka' ? 'seznamka' : app);
const unknown = (app) => !app || app === 'jina'; // čtení snímku appku nepoznalo
/** Není v rozporu? */
const fits = (a, b) => kin(a) === kin(b) || unknown(a) || unknown(b);
/** Totéž, když jde o jmenovce. Nepoznaná appka bývá seznamka, leda že je nahoře uživatelské jméno: to ukazuje Instagram. */
const field = (app, kdo) => (!unknown(app) ? kin(app) : nameOf(kdo, app).nick ? 'instagram' : 'seznamka');
/** Jméno i příjmení. */
const isFull = (name) => letters(name).split(' ').filter((w) => /\p{L}{2}/u.test(w)).length > 1;
const FAMILY = /^(?:mam(?:a|ka|inka|ca)|tat(?:a|ka|inek)|brach(?:a|acek)|bratr|bratricek|segra|sestra|sestricka|babi|babicka|deda|dedecek|teta|stryc|strejda)$/;
/** Stačí na poznání člověka jeho jméno, nebo se tak může jmenovat víc lidí? „Brácha“ je jen jeden, ať si ho tak přejmenoval kdekoliv. */
const isUnique = (name, app) => Boolean(name) && (CONTACTS.has(app) || isFull(name) || FAMILY.test(letters(name)));

// „ahoj jak se mas“, „jsem z Prahy a ty“ ani „vesele vanoce“ chat neprozradí, to píše každý. Stačí začátky slov.
const PLAIN = /^(?:ahoj|cauk|nazd|hello|dela|dobr|rano|vecer(?:[ay]|em)?$|tady|diky|deku|super$|fajn|pohod|celk|tebe|hezk|krasn|viken|jaky|jaka|jake|dnes|vcer|zitr|prav[eid]|jsem|taky|jasn|rada$|pozna[vt]|tesi|odkud|kolik|plan[uy]?$|vesel[eyo]|vanoc|svatk|stastn|novy$|noveh|roku|preju|prejem|vsec|vsem|nejl|hodn|stest|zdravi$|lask|naroz|bylo|byla|mate$|nejak|jest|neco|stud|prac|bydl|hled|prah|praz|brna$|brne$|mluv|pises|pisu|psal|napi[sš]|insta|snap|whats|cisl|promin|sorry|odpov|haha|hehe|doml)/;
const telling = (text) => letters(text).split(' ').some((w) => w.length > 3 && !PLAIN.test(w));
/** Poslední zpráva druhé strany, podle které se tenhle chat pozná. */
export function lastSign(messages) {
  const m = (messages || []).slice(-8).findLast((x) => x.from === 'them' && !/^\s*\[/.test(x.text) && letters(x.text).length >= SURE && telling(x.text));
  return m ? short(m.text.replace(/\s+/g, ' ').trim(), 40) : '';
}
const showsSign = (sign, messages) => Boolean(sign) && (messages || []).some((m) => m.from === 'them' && similarity(m.text, sign, { start: true }) >= 0.85);

// ---------- stejný člověk v jiné appce ----------
const IG = /(?<![\p{L}\p{N}])(?:ig|insta\p{L}*)(?![\p{L}\p{N}])/iu;
/** O které jiné appce byla řeč: „dej mi ig“, „hodis mi cislo?“, „radsi whatsapp“. */
const ELSEWHERE = [
  [IG, 'Instagram'], [/(?<![\p{L}\p{N}])(?:whats?\s?app\p{L}*|wapp|wats?ap\p{L}*|(?:tel(?:efonn[ií])?\.?\s+)?[cč][ií]slo)(?![\p{L}\p{N}])/iu, 'WhatsApp nebo SMS'],
  [/(?<![\p{L}\p{N}])(?:messenger\p{L}*|fb|facebook\p{L}*)(?![\p{L}\p{N}])/iu, 'Messenger'], [/(?<![\p{L}\p{N}])snap(?:chat\p{L}*)?(?![\p{L}\p{N}])/iu, 'Snapchat'],
];
export const elsewhere = (messages) => { const t = (messages || []).slice(-12).map((m) => m.text).join('\n'); return ELSEWHERE.find(([re]) => re.test(t))?.[1] || ''; };

/**
 * Instagram, který druhá strana v chatu sama dala („muj ig je klar.ka“). Ze seznamky se píše dál tam a podle uživatelského jména
 * jde poznat jistě. Musí být v její zprávě právě jedno a řeč musí být o Instagramu, jinak to může být kdokoli.
 */
export function handleOf(messages) {
  const list = messages || [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (list[i].from !== 'them' || !(IG.test(list[i].text) || (list[i - 1]?.from === 'me' && IG.test(list[i - 1].text)))) continue;
    const found = list[i].text.split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}_]+$/gu, '')).filter((w) => /^@\p{L}/u.test(w) || (isNick(w) && !/^(?:https?|www)/i.test(w)));
    if (found.length === 1) return found[0].replace(/^@/, '').slice(0, 40);
  }
  return '';
}
/** Nejde jedno jméno proti druhému? „Klára“ a „Klárka N.“ ano, „Klára“ a „Petr“ ne. */
const near = (a, b) => { const [x, y] = [a, b].map((s) => alike(s).split(' ')[0]); return !x || !y || x.slice(0, 3) === y.slice(0, 3); };

/** Jak druhá strana píše, pár slovy. Jen pomůcka pro AI, když posuzuje, jestli je to někdo známý odjinud. */
export function writing(messages) {
  const l = (messages || []).filter((m) => m.from === 'them' && !/^\s*\[/.test(m.text)).map((m) => m.text);
  const all = l.join('\n');
  if (l.length < 3 || letters(all).length < 40) return '';
  const count = {};
  for (const e of all.match(/\p{Extended_Pictographic}/gu) || []) count[e] = (count[e] || 0) + 1;
  const emoji = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([e]) => e).join('');
  const laugh = all.match(/(?<!\p{L})(?:(?:ha){2,}|(?:he){2,}|h{2,}|xd+|lol)(?!\p{L})/iu)?.[0].toLowerCase().slice(0, 4);
  return [/[ěščřžýáíéúůťďňó]/i.test(all) ? 's háčky' : 'bez háčků', l.filter((t) => /^\p{Lu}/u.test(t)).length > l.length / 2 ? 'velká písmena na začátku' : 'malá písmena', laugh && `směje se „${laugh}“`, emoji && `emoji ${emoji}`].filter(Boolean).join(', ');
}

// ---------- hledání v zápisníku ----------
/** Je tohle místo (appka a jméno) stejné jako to, co je na snímku? */
function samePlace(place, now, app, messages) {
  const was = nameOf(place.kdo, place.app);
  if (was.nick && now.nick) return nickKey(was.nick) === nickKey(now.nick);
  const same = was.name && now.name ? alike(was.name) === alike(now.name) : null;
  // pokračuje v chatu, který známe. Jen když jméno neříká nic jiného: stejné přání k svátkům chodí všem.
  if (showsSign(place.konec, messages)) return same !== false && fits(place.app, app);
  return same === true && kin(place.app) === kin(app) && isUnique(now.name, app);
}
const placeOf = (row, { who, app, messages }) => { const now = nameOf(who, app); return row.kde.find((p) => samePlace(p, now, app, messages)) || null; };
const byHandle = (row, { who, app }) => { const now = nameOf(who, app); return Boolean(row.ig && now.nick && fits(app, 'instagram') && nickKey(row.ig) === nickKey(now.nick) && row.kde.every((p) => near(nameOf(p.kdo, p.app).name, now.name))); };

/** Řádek zápisníku o člověku, se kterým je tenhle chat. null = ještě v něm není, nebo to nejde říct jistě. seen = { who, app, messages } */
export const rowOf = (list, seen) => (list || []).find((row) => placeOf(row, seen) || byHandle(row, seen)) || null;

/**
 * Kdo by to mohl být z jiné appky, když tenhle člověk v zápisníku ještě není: stejné křestní jméno. Rozhodne až
 * AI podle zpráv (NOTE_SAME v lib/prompt.mjs) a jen s důkazem.
 */
export function maybeOf(list, seen) {
  const mine = rowOf(list, seen);
  if (mine && !(mine.zkus > 0 && mine.zkus < TRIES)) return null;
  const { name } = nameOf(seen.who, seen.app);
  if (letters(name).length < 3) return null;
  const same = (list || []).filter((r) => r !== mine && r.veci?.length && !r.kde.some((p) => field(p.app, p.kdo) === field(seen.app, seen.who)) && r.kde.some((p) => nameOf(p.kdo, p.app).name && near(nameOf(p.kdo, p.app).name, name)));
  const only = (l) => (l.length === 1 ? l[0] : null);
  // víc jmenovců: ten, o jehož věcech je tady řeč, nebo ten, se kterým se domlouvalo, že si napíšou jinde
  const said = (seen.messages || []).map((m) => m.text).join('\n').replace(NAMES, ' ');
  return only(same) || only(same.filter((r) => traces(said, [r]))) || only(same.filter((r) => r.jinam));
}
/** Co o něm AI řekneme, aby mohla posoudit, jestli je to on. */
export const maybeText = (row, now = new Date()) => ({ jmeno: nameOf(row.kde[0].kdo, row.kde[0].app).name, kde: [...new Set(row.kde.map((p) => APPS[p.app] || 'nejspíš seznamka'))].join(' a '), veci: things(row, now), jinam: row.jinam || '', jak: row.jak || '' });
// Názvy appek bývají i v poznámkách („napíšeš jí na Instagram“), ale nic o člověku neříkají.
const NAMES = /\S*(?:tind|bumb|bad[ou]|hing|seznam|insta|whats|snap|messen|faceb)\S*|(?<![\p{L}\p{N}])(?:ig|fb)(?![\p{L}\p{N}])/giu;
const firstOf = (kdo, app) => alike(nameOf(kdo, app).name).split(' ')[0];
/**
 * Je to on? Důkaz musí být skutečná zpráva ze snímku, ne domněnka. Když se v ní mluví o věci, kterou o něm víme (stejný pes, stejná
 * zkouška), stačí. „to jsem ja z tinderu“ může napsat kterákoli Klára odtamtud: platí jen u stejného jména, a když byla řeč o tom, že si
 * napíšou jinde, nebo když je z poslední doby jediná.
 */
export function proven(answer, seen, row, list, now = new Date()) {
  const said = letters(answer?.dukaz);
  if (!row || answer?.stejny !== 'ano' || said.length < 6) return false;
  if (!(seen.messages || []).some((m) => similarity(m.text, answer.dukaz, { start: true }) >= 0.8 || (said.length >= 10 && letters(m.text).includes(said)))) return false;
  if (traces(answer.dukaz.replace(NAMES, ' '), [row])) return true;
  const name = firstOf(seen.who, seen.app);
  if (!row.kde.some((p) => firstOf(p.kdo, p.app) === name)) return false;
  const others = (list || []).filter((r) => r !== row && r.kde.some((p) => firstOf(p.kdo, p.app) === name && row.kde.some((q) => field(q.app, q.kdo) === field(p.app, p.kdo))));
  const days = (now - new Date(row.at)) / DAY;
  return row.jinam ? days < 3 * MOVED && !others.some((r) => r.jinam) : days < MOVED && !others.length;
}

// ---------- co v něm je ----------
const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit' });
/** Den v Praze jako RRRR-MM-DD. */
export const dayOf = (at) => iso.format(new Date(at));
const daysTo = (den, now) => Math.round((new Date(`${den}T12:00:00Z`) - new Date(`${dayOf(now)}T12:00:00Z`)) / DAY);
const shift = (den, days) => new Date(new Date(`${den}T12:00:00Z`).getTime() + days * DAY).toISOString().slice(0, 10);
const WEEKDAY = new Intl.DateTimeFormat('cs-CZ', { timeZone: 'UTC', weekday: 'long' });
const weekday = (den) => WEEKDAY.format(new Date(`${den}T12:00:00Z`));
const NEAR = { '-2': 'předevčírem', '-1': 'včera', 0: 'dnes', 1: 'zítra', 2: 'pozítří' };
/** „dnes“, „zítra, pondělí“, „už bylo, včera“, „čtvrtek 31. 12.“: s daty počítá kód, AI se v nich plete. */
export function dayLabel(den, now) {
  const n = daysTo(den, now);
  const [, m, d] = den.split('-').map(Number);
  if (n < 0) return `už bylo, ${NEAR[n] || `před ${-n} dny`}`;
  return n < 3 ? `${NEAR[n]}${n ? `, ${weekday(den)}` : ''}` : `${n < 7 ? `${weekday(den)} ` : ''}${d}. ${m}.`;
}

// „zítra“ by zítra už byla lež a datum patří do svého pole.
const DATED = /(?<![\p{L}\p{N}])(?:dnes(?:ka)?|zítra|zitra|zejtra|zejtřka|pozítří|pozitri|včera|vcera|předevčírem|predevcirem|(?:příští|pristi|tento|tenhle|minulý|minuly) (?:týden|tyden|víkend|vikend|měsíc|mesic))(?![\p{L}\p{N}])[,\s]*/giu;
const STAMP = /(?:,?\s*(?:dne|do|od|na|v)?\s*)?\b\d{4}-\d\d-\d\d\b/gi;
const WEEK = /(?<![\p{L}\p{N}])(?:v|ve|na|do|od)\s+(?:pondělí|úterý|středu|středy|čtvrtek|čtvrtka|pátek|pátku|sobotu|soboty|neděli|neděle|pondeli|utery|stredu|ctvrtek|patek|nedeli)(?![\p{L}\p{N}])[,\s]*/giu;
/** „Kája: má zkoušku“ → „má zkoušku“. Uprostřed věty se jméno nahradí: v řádku, kde nestačí k poznání, ho AI nesmí vidět. */
function unname(co, kdo, app) {
  const { nick, name } = nameOf(kdo, app);
  for (const n of [name, nick].filter((x) => letters(x).length > 2)) {
    const safe = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    co = co.replace(new RegExp(`^${safe}(?![\\p{L}\\p{N}_])[\\s:,–-]*`, 'iu'), '').replace(new RegExp(`(?<![\\p{L}\\p{N}_.])${safe}(?![\\p{L}\\p{N}_]|\\.\\p{L})`, 'giu'), 'druhá strana');
  }
  return co;
}
/** „dělá keramiku, insta bara.keramika“ → „dělá keramiku“: její Instagram si kód pamatuje zvlášť (handleOf). */
const unhandle = (co) => (IG.test(co) ? co.split(/[,;]\s*/).filter((part) => !(IG.test(part) && part.split(/\s+/).some((w) => isNick(w.replace(/^@/, ''))))).join(', ') : co);
/** Datum, které AI nechala v textu („jede 26. na závod“): nejbližší takový den dopředu, u toho, co už bylo, dozadu. */
function spelled(v, now) {
  const [, d, m] = String(v?.co ?? '').match(/(?<![\d.:])(\d{1,2})\.(?:\s?(\d{1,2})\.)?(?=$|[,;)]|\s(?:na|v|ve|do|od|s|se|k|ke|u|z|ze|a|o|po)\s)/) || [];
  if (!d || !['bude', 'bylo'].includes(v.kdy)) return '';
  const days = Array.from({ length: 62 }, (_, i) => shift(dayOf(now), v.kdy === 'bude' ? i : -i));
  return days.find((x) => +x.slice(8) === +d && (!m || +x.slice(5, 7) === +m)) || '';
}
/**
 * Datum od AI. Dny opisuje z kalendáře a u „v úterý“ si občas vybere to špatné: co teprve bude, nemůže být v minulosti, a naopak.
 * U toho, co platí pořád (má štěně), datum nemá co dělat: za týden by se taková věc zahodila.
 */
function dateOf(v, now) {
  let den = String(v?.den ?? '').trim() || spelled(v, now);
  const day = /^\d{4}-\d\d-\d\d$/.test(den) ? new Date(`${den}T12:00:00Z`) : null;
  if (!day || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== den || v.kdy === 'plati') return '';
  const n = daysTo(den, now);
  if (v.kdy === 'bude' && n < 0 && n >= -7) den = shift(den, 7);
  if (v.kdy === 'bylo' && n > 0 && n <= 7) den = shift(den, -7);
  return daysTo(den, now) >= -60 && daysTo(den, now) <= 400 ? den : '';
}
/** Věci od AI → jak se uloží: krátké, bez jména a slov, která zestárnou, a s datem, které existuje. who = hlavička chatu, known = co v zápisníku už bylo */
export function tidyThings(veci, now, { who, app, known = [] } = {}) {
  const out = [];
  for (const v of Array.isArray(veci) ? veci : []) {
    let co = unhandle(unname(String(v?.co ?? '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim(), who, app)).replace(DATED, '').replace(STAMP, '').replace(/\(\s*\)/g, '');
    const same = known.find((k) => k.den && k.den === v?.den && similarity(k.co, co, { min: 0.8 }) >= 0.8); // opsaná beze změny: datum už je ověřené
    const den = same ? same.den : dateOf(v, now);
    if (den) co = co.replace(WEEK, '').replace(new RegExp(`(?<![\\d.])${+den.slice(8)}\\.(?:\\s?${+den.slice(5, 7)}\\.)?(?!\\d)`, 'g'), '');
    co = short(co.replace(/\s+/g, ' ').replace(/^[\s,;:.–-]+|[\s,;:.–-]+$/g, ''), LENGTH);
    if (/(?:\d[\s-]?){8,}|\S@\S+\.\S|^píše (?:bez|s) háčk/i.test(co)) continue; // telefon, účet, e-mail ani to, jak druhá strana píše, do zápisníku nepatří
    const was = known.find((k) => (!k.den || !den || [den, v.den].includes(k.den)) && inside(co, k.co)); // jen jinak řečeno: platí, co už víme
    if (was) co = was.co;
    if (letters(co).length < 4 || out.some((x) => similarity(x.co, co, { min: 0.8 }) >= 0.8)) continue;
    const at = was ? was.den : den;
    out.push({ co, ...(at && { den: at }) });
    if (out.length === THINGS) break;
  }
  return out;
}

/** Co z toho ještě platí: co se stalo před víc než pár dny, na to se už nikdo neptá. */
const current = (row, now) => (row.veci || []).filter((v) => !v.den || daysTo(v.den, now) >= -PASSED);
const things = (row, now) => current(row, now).map((v) => (v.den ? `${v.co} (${dayLabel(v.den, now)})` : v.co)).join('; ');

// v chatu padlo, že z toho nic nebude, nebo že už je to vyřízené: pak o poznámkách rozhoduje jen AI
const OFF = /(?<!\p{L})(?:zru[sš]|odpad|nekon[aá]|nebud|nejd[ue]|nejed|nep[uů]jd|p[rř]elo[zž]|nakonec|rozmysl|posl[aá]n|poslal|vr[aá]til|zaplac|zaplatil|hotov|vy[rř][ií]zen|p[rř]i[sš]l[oay]|dorazil|dopadl|d[ií]k[yu]?(?!\p{L})|d[eě]kuj)/iu;
const isBare = (r) => !r.veci?.length && !r.zkus && !r.cil;
/**
 * Zápisník po přečtení dalšího chatu. Vrací nový seznam.
 * veci = co v něm o tomhle člověku má být teď (prázdné = nic). maybe = kdo by to mohl být odjinud (maybeOf), same = jestli je to on.
 */
export function writeRow(list, seen, veci, now = new Date(), { maybe = null, same = false, ne = false } = {}) {
  const mine = rowOf(list, seen);
  const old = same && maybe ? maybe : mine;
  const said = (seen.messages || []).map((m) => m.text);
  // Není jisté, že je to on: co AI opsala z jeho starších poznámek a v tomhle chatu to nezaznělo, sem nesmí.
  const fresh = tidyThings(veci, now, { who: seen.who || old?.kde[0].kdo, app: seen.app, known: old?.veci }).filter((v) => !maybe || same || !traces(v.co, [maybe], said));
  // U spojeného člověka si AI na jeho starší poznámky nemusí vzpomenout, a právě kvůli nim se spojoval. A když v tom samém chatu podržíš
  // potřetí, občas zahodí i to, co je pořád na snímku a nic se na tom nezměnilo.
  const stays = same && maybe ? current(maybe, now) : OFF.test(said.join('\n')) ? [] : current(mine || {}, now).filter((v) => covers(said.join(' '), v.co));
  const moved = [...fresh, ...stays.filter((v) => !covers(fresh.map((f) => f.co).join(' '), v.co))].slice(0, THINGS);
  const rest = (list || []).filter((r) => r !== old && r !== mine && now - new Date(r.at) < (isBare(r) ? BARE : GONE) * DAY);
  const zkus = maybe && !same ? (ne ? TRIES : (mine?.zkus || 0) + 1) : 0;
  const cil = mine?.cil || old?.cil || '';
  // o kom není co zapsat, z toho zůstane jen jméno a poslední zpráva, a to jen ze seznamky: jinde jde lidi poznat podle jména
  const bare = !moved.length && !zkus && !cil;
  if (bare && (field(seen.app, seen.who) !== 'seznamka' || !lastSign(seen.messages))) return rest;
  const place = old && placeOf(old, seen);
  // hlavička někdy uživatelské jméno neukazuje („Aktivní teď“), nebo ji překryje oznámení: co už víme, zůstane
  const kdo = place && (!seen.who || (nameOf(place.kdo, place.app).nick && !nameOf(seen.who, seen.app).nick)) ? place.kdo : seen.who;
  if (!kdo) return (moved.length || cil) && old ? [{ ...old, veci: moved, at: new Date(now).toISOString() }, ...rest] : rest;
  const here = { app: (seen.app !== 'jina' && seen.app) || place?.app || 'jina', kdo: kdo.slice(0, 80), konec: lastSign(seen.messages) || place?.konec || '' };
  const ig = (seen.app !== 'instagram' && handleOf(seen.messages)) || old?.ig || '';
  const jinam = elsewhere(seen.messages) || old?.jinam || '';
  const jak = writing(seen.messages) || old?.jak || '';
  const row = {
    id: old?.id || Math.random().toString(36).slice(2, 8), kde: [here, ...(old?.kde || []).filter((p) => p !== place)].slice(0, PLACES), veci: moved,
    ...(cil && { cil }), ...(ig && { ig }), ...(jinam && { jinam }), ...(jak && { jak }), ...(zkus && { zkus }), at: new Date(now).toISOString(),
  };
  return few([row, ...rest]);
}
/** Kolik lidí se vejde. Ti, u kterých má uživatel cíl, nevypadnou nikdy: zadal ho sám. */
function few(list) {
  let [people, bares] = [PEOPLE, BARES];
  return list.filter((r) => Boolean(r.cil) || (isBare(r) ? bares-- : people--) > 0);
}

/**
 * Cíl u člověka, se kterým je tenhle chat. co = '' ho zruší. Kdo v zápisníku ještě není, tomu řádek vznikne.
 * Vrací nový seznam, nebo null, když z chatu nejde poznat, s kým je (nahoře není vidět jméno a podle zpráv to nikdo známý není).
 */
export function writeGoal(list, seen, co, now = new Date()) {
  const old = rowOf(list, seen);
  if (old) return few((list || []).map((r) => { if (r !== old) return r; const { cil, ...rest } = r; return co ? { ...rest, cil: co, at: new Date(now).toISOString() } : rest; }));
  if (!co) return list || [];
  if (!seen.who) return null;
  const row = { id: Math.random().toString(36).slice(2, 8), kde: [{ app: seen.app || 'jina', kdo: seen.who.slice(0, 80), konec: lastSign(seen.messages) }], veci: [], cil: co, at: new Date(now).toISOString() };
  return few([row, ...(list || [])]);
}
/** Zruší cíl u řádku s tímhle číslem. */
export const dropCil = (list, id) => (list || []).map((r) => { if (r.id !== id) return r; const { cil, ...rest } = r; return rest; });

// ---------- co z něj dostane AI ----------
/** Podle čeho AI pozná, že je chat s tímhle člověkem. named = napsat i samotné křestní jméno (u cílů, viz goalRows). '' = není ho podle čeho poznat. */
function whoText(r, named = false) {
  const places = r.kde.map((p) => {
    const { nick, name } = nameOf(p.kdo, p.app);
    const sure = [nick, (named || isUnique(name, p.app)) && name].filter(Boolean).join(' nebo ');
    // Instagram místo uživatelského jména často ukazuje „Aktivní teď“, proto i u něj začátek poslední zprávy
    const sign = !isUnique(name, p.app) && p.konec ? `v chatu „${short(p.konec, 26)}“` : '';
    const more = [APPS[p.app], sign].filter(Boolean).join(', ');
    return { sure: Boolean(sure), text: sure || sign ? `${sure || 'někdo'}${more ? ` (${more})` : ''}` : '' };
  }).filter((x) => x.text);
  if (r.ig && !r.kde.some((p) => kin(p.app) === 'instagram')) places.unshift({ sure: true, text: `${r.ig} (Instagram)` });
  return (places.some((x) => x.sure) ? places.filter((x) => x.sure) : places.slice(0, 1)).map((x) => x.text).join(' nebo ');
}

/**
 * Lidé, u kterých má uživatel cíl, od toho, s kým si psal naposledy: [{ row, who }]. Tady je i samotné křestní jméno: ze seznamky je to často
 * to jediné, co je vidět, a poslední známá zpráva mohla mezitím z obrazovky odjet. Jestli to opravdu sedí, rozhodne claimed.
 */
export const goalRows = (list, now = new Date()) => (list || []).filter((r) => r.cil && now - new Date(r.at) < GONE * DAY)
  .sort((a, b) => new Date(b.at) - new Date(a.at)).map((row) => ({ row, who: whoText(row, true) })).filter((x) => x.who);

/**
 * Řádky pro AI: nejdřív lidi, u kterých se něco děje právě teď, pak podle toho, s kým si psal naposledy.
 * U každého stojí jen to, podle čeho ho jde na snímku poznat jistě. Samotné křestní jméno k tomu nestačí, takže tam není vůbec:
 * když u něj AI viděla napsané „Viktorie“, brala jeho poznámky i pro jinou Viktorii, i když měla v zadání, že nesmí.
 * Kdo je ve víc appkách, má na řádku jen ty, kde ho jde poznat podle jména: ze seznamky se zpátky skoro nepíše.
 */
export function linesOf(list, now = new Date()) {
  const hot = (row) => Math.max(0, ...current(row, now).map((v) => { const n = v.den ? daysTo(v.den, now) : 99; return n >= -3 && n <= 1 ? 2 : n < 8 ? 1 : 0; }));
  const rows = (list || []).filter((r) => now - new Date(r.at) < GONE * DAY && current(r, now).length)
    .sort((a, b) => hot(b) - hot(a) || new Date(b.at) - new Date(a.at));
  const out = [];
  let room = ROOM;
  for (const r of rows) {
    const who = whoText(r);
    if (!who) continue; // není ho podle čeho poznat
    const line = `- ${who}: ${things(r, now)}`;
    if (line.length > room) break;
    room -= line.length;
    out.push(line);
  }
  return out;
}

/**
 * Smí odpověď použít zápisník? AI napíše, koho vidí nahoře na snímku („Klára, Tinder“), a jestli to sedí, rozhodne kód.
 * last = pár posledních zpráv z rychlého čtení, earlier = co v tomhle chatu zaznělo před chvílí (server si ho pamatuje podle obrázku).
 * Vrací { row }, nebo null, když to ten člověk není nebo to nejde říct jistě.
 */
export function claimed(list, kdo, last, earlier) {
  const parts = String(kdo || '').split(/[,|]/).map((s) => s.trim()).filter(Boolean);
  const app = appOf(parts.at(-1));
  const who = (app ? parts.slice(0, -1) : parts).join(', ');
  const row = rowOf(list, { who, app, messages: [...(earlier || []), ...(last || [])] });
  const useful = (r) => Boolean(r.veci?.length || r.cil);
  if (row) return useful(row) ? { row } : null; // o tomhle člověku nic nevíme, takže poznámky jsou o někom jiném
  // Jen křestní jméno: zpráva, podle které se chat pozná, může být na snímku výš, než kam sahá rychlé čtení (čtyři zprávy).
  // AI jméno v zápisníku nevidí, takže se podle něj splést nemohla. Když je zpráv míň, je vidět celý chat a ta zpráva v něm není.
  const { name } = nameOf(who, app);
  if (!name) return null;
  // Appku AI občas nenapíše. U celého jména a u rodiny („Brácha“) to nevadí: takový je v zápisníku jen jeden.
  if (!app && (isFull(name) || FAMILY.test(letters(name)))) {
    const known = (list || []).filter((r) => r.kde.some((p) => alike(nameOf(p.kdo, p.app).name) === alike(name)));
    if (known.length === 1) return useful(known[0]) ? { row: known[0] } : null;
  }
  const whole = (last || []).length < 4; // je vidět celý chat
  // U cíle stačí jméno i v krátkém chatu, když od toho člověka ještě žádnou zprávu, podle které by šel poznat, neznáme.
  const loose = (r) => (p) => { const x = nameOf(p.kdo, p.app); return !x.nick && !isUnique(x.name, p.app) && (whole ? r.cil && !p.konec : p.konec || r.cil) && fits(p.app, app) && alike(x.name) === alike(name); };
  const same = (list || []).filter((r) => r.kde.some(loose(r)));
  return same.length ? { row: same.length === 1 ? same[0] : null } : null;
}
const appOf = (s) => { const t = letters(s); return /^(imessage|sms|zpravy|messages)$/.test(t) ? 'imessage' : Object.keys(APPS).find((k) => t === k || t === letters(APPS[k])) || ''; };

// Slova, která jsou v poznámkách i odpovědích pořád a nic neprozradí.
const COMMON = new Set('uziv spol bude budu jest neco nebo kdyz jsou jako jeho jeji svuj svoj svou dnes zitr vcer pond uter stre ctvr pate sobo nede rano vece hodi protr toho tomu tohl tady taky trod dobr mame mate chce chci muze muzu musi jede jedu prij prid dora pred moje moji tvoj tvuj vase nase jaky jaka kter kolik koli kdyb jenz proto prot aspo hned teda tedy vlas porad pora zase zas nemu nejd velk mala maly nova novy prvn posl nejl jina jiny druh stra'.split(' '));
// Slova, která jsou pořád v odpovědích: „co uděláš“ ani „jsem doma“ není stopa po poznámce „uděláš grafy“ nebo „budeš doma“.
const CHATTER = new Set('jsem tebe nech klid pris rads fakt hlav nevi bylo pros dela zati bych dost neja napi doma vede dlou kouk prez pres potr vezm mrzi nebu jedn zavo mist zkus nema chte muse prom prip prac udel rika vypa vide drzi neni poho fotk spis plat beru kone podi stac dals chyb konc proc zept hled hodn spat pozd chod zaci kole stal hroz jezd koup leps chvi pujd stoj stav vidi pomo hezk kafe svat vzit nove hraj byla zpra naps nosi rekl prob bere poci cast cely kazd proj plan voln ukaz pivo'.split(' '));
// Důležitá slova, která začínají stejně jako běžná: v pohodě × pohovor, konec × koncert, svátky × svatba, zavolat × závod, večer × večeře
const LONGER = /^(?:pohov|koncer|zavod|svatb|prezen|promoc|mistr|faktur|koste|kosty|strech|prijim|predna|predstave|muzeu|kolec|koleg)/;
const stem = (w) => (/^vecer./.test(w) ? 'večeře' : w.match(LONGER)?.[0] || w.slice(0, 4));
const stems = (s) => new Set(letters(s).split(' ').filter((w) => w.length > 3 || /^\d{2,}$/.test(w)).map(stem).filter((w) => !COMMON.has(w)));
/** Říká nová poznámka totéž co ta starší? („pohovor v lékárně dopadl“ × „má pohovor v lékárně“) */
const covers = (fresh, old) => { const [a, b] = [stems(fresh), [...stems(old)]]; return b.length ? b.filter((w) => a.has(w)).length >= b.length / 2 : similarity(fresh, old) >= 0.8; };
const denials = (s) => letters(s).split(' ').filter((w) => /^(?:ne\S{2}|zrus|odpad)/.test(w)).length;
/** Neříká nová poznámka nic navíc proti té starší? AI ji pak jen přeformulovala, a u toho občas prohodí, kdo komu co. */
const inside = (fresh, old) => { const [a, b] = [[...stems(fresh)], stems(old)]; return a.length > 0 && a.every((w) => b.has(w)) && denials(fresh) === denials(old); };
// Slova, která v poznámkách nic neprozradí, i když je v nich mívá každý: „kvůli tomu“, „třetí“, „stane se“.
const TELLS_NOTHING = /^(?:kvuli|treti\w?|zivot\w{0,3}|nejho\w+|nejhu\w+|stane|stanes|stanou|pis[eui]s?|pisou|ceka[ms]?|dava[ms]?|vola[ms]?)$/;
const ENDING = /^(?:|a|e|i|o|u|y|em|ou|um|im|ym|am|ech|ach|ich|ych|ami|emi|imi|ovi|ove|ek|ku|ky|ka|ce|cich|ho|mu)$/;
const SHORT_ENDING = /^(?:|a|e|i|o|u|y|ou|em|am)$/;
/** Je to jistě stejné slovo, jen jinak skloňované? „jízdy“ × „jízdu“ ano, „fotíš“ × „fotku“ a „padalo“ × „padákem“ ne: to jsou jen stejná první písmena. */
function sameWord(a, b) {
  let n = 0;
  while (n < a.length && a[n] === b[n]) n += 1;
  if (n === 3 && Math.max(a.length, b.length) < 6) return SHORT_ENDING.test(a.slice(3)) && SHORT_ENDING.test(b.slice(3)); // „lama“ × „lamu“
  if (n < 4) return false;
  return (n >= 6 && Math.max(a.length, b.length) - n <= 3) || (ENDING.test(a.slice(n)) && ENDING.test(b.slice(n)));
}
const words = (s) => letters(s).split(' ').filter((w) => (w.length > 3 || /^\d{2,}$/.test(w)) && !COMMON.has(stem(w)) && !TELLS_NOTHING.test(w));
/** Je v popisu situace křestní jméno člověka ze zápisníku, i skloňované? („prázdný chat s Eliškou“ × Eliška) */
function mentions(scene, r) {
  const said = letters(scene).split(' ');
  return r.kde.some((p) => {
    const name = letters(nameOf(p.kdo, p.app).name).split(' ')[0];
    return name.length > 2 && said.some((w) => w.startsWith(name.slice(0, Math.max(3, name.length - 2))) && w.length <= name.length + 3);
  });
}
/**
 * Je v odpovědi něco ze zápisníku, co jinak není nikde vidět? known = texty, které AI smí použít (chat, údaje z nastavení).
 * Stačí jedno jistě stejné slovo, nebo dvě, která stejně začínají, u téhož člověka. Jedno podobné nestačí: s 25 lidmi v paměti to
 * označilo každou osmou nevinnou větu, vybraný nápad se zahodil a odešel ten horší.
 * strict = stačí i jedno podobné (když už se u toho druhého nápadu něco našlo).
 * scene = co AI na obrazovce bez zpráv vidí (profil, příběh). Jeho slova nejsou stopa, leda by v něm byl jmenovec toho, o kom poznámka je.
 */
export function traces(text, list, known = [], { strict = false, scene = '' } = {}) {
  const seen = stems(known.join(' '));
  const shown = stems(scene);
  const mine = words(text).filter((w) => !CHATTER.has(stem(w)) && !seen.has(stem(w)));
  return mine.length > 0 && (list || []).some((r) => {
    const book = words((r.veci || []).map((v) => v.co).join(' '));
    const free = shown.size && !mentions(scene, r) ? mine.filter((w) => !shown.has(stem(w))) : mine;
    const near = free.filter((w) => book.some((b) => stem(b) === stem(w) || sameWord(w, b)));
    return new Set(near.map(stem)).size > (strict ? 0 : 1) || near.some((w) => book.some((b) => sameWord(w, b)));
  });
}

// ---------- profil, který měl otevřený před chvílí ----------
const DATING = /tinder|bumble|badoo|hinge|seznamk|happn|facebook dating/;
const NO_APP = /profil|appk|aplik|nezn|chat|pribeh|jin[ae]/; // appku AI nepoznala
/** „Soňa, Tinder: kaktus má vlastní židli / krmí lamu“ → kdo, kde a co. Bez dvojtečky se nepozná nic. */
export function lookOf(text) {
  const m = String(text || '').match(/^\s*([^:]{1,60}):\s*([^]*)$/);
  if (!m) return null;
  const [name, ...rest] = m[1].split(',').map((x) => letters(x).trim());
  const app = rest.at(-1) || '';
  return { name, app: DATING.test(app) ? 'seznamka' : NO_APP.test(app) ? '' : app, co: m[2].trim() };
}
/** Je prázdný chat na snímku s tím samým člověkem, jehož profil měl otevřený předtím? Jméno musí sedět celé: „Teta Sylva“ není „Sylva“. */
export function sameLook(a, b) {
  const [x, y] = [lookOf(a), lookOf(b)];
  return Boolean(x && y && x.name && x.name === y.name && (x.app === y.app || !x.app || !y.app));
}
/** Dostalo se do textu něco z profilu někoho jiného? */
export const fromLook = (text, looked, known = []) => (looked || []).some((x) => traces(text, [{ kde: [], veci: [{ co: lookOf(x.co)?.co || x.co }] }], known));

/** Je v zápisníku někdo, s kým by se tenhle člověk dal splést (stejné nebo podobné jméno)? kdo = co AI opsala z hlavičky („Klára, Tinder“). */
export function hasNamesake(list, kdo) {
  const parts = String(kdo || '').split(/[,|]/).map((s) => s.trim()).filter(Boolean);
  const { nick, name } = nameOf((appOf(parts.at(-1)) ? parts.slice(0, -1) : parts).join(', '), '');
  if (letters(name).length < 3) return true;
  return (list || []).some((r) => r.kde.some((p) => { const x = nameOf(p.kdo, p.app); return (x.name && near(x.name, name)) || (nick && x.nick && nickKey(nick) === nickKey(x.nick)); }));
}

/** Jeden řádek pro AI, když už se ví jistě, že je chat s tímhle člověkem (další návrh píše jen z textu, jméno nevidí). */
export const lineOf = (row, now = new Date()) => (row ? things(row, now) : '');

// ---------- nastavení ----------
const nameFor = (r) => r.kde.map((p) => nameOf(p.kdo, p.app).name).find(Boolean) || r.kde[0].kdo;
const appsOf = (r) => [...new Set(r.kde.map((p) => APPS[p.app] || (r.kde.length > 1 && 'jiná appka')).filter(Boolean))];
/** Lidé s cílem pro nastavení. */
export const peopleGoals = (list, now = new Date()) => goalRows(list, now).map(({ row }) => ({ id: row.id, komu: nameFor(row), kde: appsOf(row).join(' a '), clovek: true, co: row.cil }));
/**
 * Komu jde v nastavení cíl zadat: s kým si psal naposledy, každý jednou. chats = uložené chaty od nejnovějšího [{ id, who, app, whom, messages }].
 * Kdo už cíl má, ten tu není, ten je v seznamu cílů.
 */
export function recentPeople(chats, list, most = 8) {
  const out = [];
  for (const c of chats) {
    if (!c.who || out.length >= most) continue;
    const row = rowOf(list, c);
    if (row?.cil) continue;
    const now = nameOf(c.who, c.app);
    // Když čtení appku jednou nepoznalo, „Mamka“ nebo „Jan Dub“ bude pořád ten samý: platí ten s appkou.
    if (isFull(now.name) || FAMILY.test(letters(now.name))) {
      const isHim = (kdo, app) => (unknown(app) || unknown(c.app)) && alike(nameOf(kdo, app).name) === alike(now.name);
      if ((list || []).some((r) => r.cil && r.kde.some((p) => isHim(p.kdo, p.app)))) continue;
      const twin = out.find((x) => isHim(x.who, x.app));
      if (twin) { if (unknown(twin.app)) Object.assign(twin, { id: c.id, app: c.app, who: c.who, row }); continue; }
    }
    if (out.some((x) => (row && x.row === row) || (kin(x.app) === kin(c.app) && samePlace({ app: x.app, kdo: x.who, konec: x.sign }, now, c.app, c.messages)))) continue;
    out.push({ id: c.id, app: c.app, who: c.who, whom: c.whom, sign: lastSign(c.messages), row, said: (c.messages || []).findLast((m) => m.from === 'them' && letters(m.text))?.text || '' });
  }
  const called = (who, app) => { const { name, nick } = nameOf(who, app); return name || nick || who; };
  // dvě Kláry vedle sebe rozliší až to, co která napsala naposledy
  const twin = (x) => out.some((y) => y !== x && alike(called(y.who, y.app)) === alike(called(x.who, x.app))) || (list || []).some((r) => r.cil && alike(nameFor(r)) === alike(called(x.who, x.app)));
  return out.map((x) => ({ chat: x.id, komu: called(x.who, x.app), kde: [APPS[x.app], twin(x) && x.said && `„${short(x.said, 24)}${x.said.length > 24 ? '…' : ''}“`].filter(Boolean).join(', '), k: x.whom || null }));
}
/** Koho si pamatuje a co o něm ví. */
export const peopleView = (list, now = new Date()) => (list || []).filter((r) => current(r, now).length).map((r) => ({
  id: r.id,
  kdo: nameFor(r),
  // když je spojený z víc míst, musí to být vidět i u appky, kterou čtení nepoznalo: jinak by nešlo poznat, že se spletl
  kde: appsOf(r),
  veci: current(r, now).map((v) => { if (!v.den) return v.co; const [, m, d] = v.den.split('-').map(Number); return `${v.co} (${weekday(v.den)} ${d}. ${m}.)`; }),
}));
