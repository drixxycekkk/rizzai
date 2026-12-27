// Co v jaké chvíli vychází. Stejný princip jako u TikToku: nehádá se, počítá se, co lidé doopravdy poslali a co se stalo pak.
//   1. kdo to je: komu se člověk podobá podle toho, jak píše (whoIs, near)
//   2. jak podobní lidé řeší podobnou chvíli a jak na to druhá strana reaguje (exchanges, odds)
//   3. krátká rada pro AI, než odpověď napíše (createCrowd → advice)
// Počítá to kód z přepisů, které už máme (lib/learning.mjs): nic to nestojí a nikdo na to nečeká. Mezi lidmi přecházejí jen počty,
// žádná věta, jméno ani nic jiného z chatů. Radit se začne, až bude dost lidí a rozdíl bude větší než náhoda. Půlku dní se pro srovnání
// neradí nic, takže jde poznat, jestli rada pomáhá, a když ne, sama se vypne.
import crypto from 'node:crypto';
import { words, hasMarks } from './fit.mjs';
import { hasLaugh, hasFace } from './spice.mjs';
import { allMessages, isFormal } from './habits.mjs';

const RULES = 1; // podle kterých pravidel se počítalo; starší tabulka se jednou spočítá znovu z uložených chatů
const PEOPLE = 5; // kolik dalších lidí musí být za tím, co se poradí
const KNOWN = 20; // z kolika zpráv jde říct, komu se člověk podobá
const MOST = 80; // kolik výměn v jedné chvíli se nejvýš počítá od jednoho člověka, ať jeden pilný nepřehlasuje ostatní
const SURE = 2.2; // kolikrát musí být rozdíl větší než jeho nejistota (vyzkoušené na vymyšlených lidech, tests/podobni.test.mjs)
const WORTH = 0.07; // a o kolik musí být reakce lepší, ať má rada smysl
const WHEN_TO = 3; // v kolika chvílích se nejvýš radí, ať AI nepíše podle návodu
const CROWD = 3000; // kolik lidí drží server v paměti
const CLOSEST = 300; // s kolika nejpodobnějšími se člověk porovnává: ať jich bude kolik chce, trvá to pár milisekund a dělá se to jednou denně

const plain = (t) => String(t ?? '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const isMark = (t) => /^(?:\s*\[[^\]]+\])+\s*$/.test(t); // jen [fotka], [hlasovka] a podobně
const size = (texts) => texts.reduce((n, t) => n + words(t.replace(/\[[^\]]+\]/g, ' ')).length, 0);

// ---------- co je to za chvíli, jak na ni odpověděl a jak to dopadlo ----------
const ASK = /\?|^(?:a |ty |hele |tak )?(?:kdo|co|kde|kdy|kedy|kam|jak|ako|jaky|jaka|jake|proc|preco|kolik|kolko|ktery|ktera|odkud|cim|cemu|mas|mate|budes|chces|vis|znas|muzes|pujdes|jdes|stihas|stihnes|nechces|nemas|who|what|where|when|why|how|are you|do you|did you)\b/;
const HELLO = /^(?:(?:a?ho+j(?:ky|da|ki)?|c(?:au|us|auko|usky|auves|auky)|zdar(?:ec)?|nazdar|hey+|he?j|hi+|hello|halo|yo+|cs|dobr[ey] (?:den|vecer|rano)|jak (?:se )?(?:mas|je|jde|vede|dari)|ako sa mas|co (?:delas|robis|ty|novyho|noveho)|how are (?:you|u)|ty|kamo|bro)[\s,.!?]*)+$/;
const WHEN = /\b(?:dnes(?:ka)?|zitra|zejtra|zajtra|pozitri|vecer|odpo(?:ledne)?|rano|dopo(?:ledne)?|vikend\w*|tyden|pondeli|utery|stred[ua]|ctvrtek|patek|sobot[ua]|nedel[ie]|v kolik|kdy|v \d{1,2}|na \d{1,2}|za (?:hodinu|chvili|pul)|\d{1,2}[:.]\d\d|tonight|tomorrow|today|weekend)\b/;
const MEET = /\b(?:sejd\w*|sraz\w*|vidim\w*|uvidi\w*|prijd\w*|prijed\w*|pujd\w*|jdes|jdem\w*|jedem\w*|jedes|pojd\w*|doraz\w*|stih\w*|muze[sm]\w*|mohl\w*|cas|volno|vezm\w*|pujc\w*|domluv\w*|zavola\w*|come|meet)\b/;
const AGREE = /^(?:jo+|jj+|jasn[ey]|ok(?:ay|ej)?|oki|dobr[ey]|plati|domluveno|super|cajk|v pohode|v poho|tak jo|urcite|tesim se|yes|yeah|sure)\b/;
const SAD = /\b(?:unaven\w*|vycerpan\w*|nemocn\w*|nachlazen\w*|smutn\w*|nastvan\w*|nasran\w*|zoufal\w*|hruza|na hovno|nahovno|k nicemu|je mi (?:\w+ )?(?:blbe|spatne|zle)|(?:je|byl[oay]?) (?:to |tam )?(?:hrozn|strasn)[yea](?=$|[.,!:;)]| a | ale | ze )|spatn[ye] den|bol[ie] (?:me|mi)|nemuzu spat|nespal\w*|nestiham|nezvladam|mam toho dost|uz nemuzu|stres\w*|brecim|brecel\w*|rozesel\w*|rozesli|vyhodili|nevysl[oa]|nepovedl[oa]|bohuzel|umrel\w*|ach jo|v haji|depka|tired|sick|sucks)\b/;
const GLAD = /\b(?:povedlo se|vyslo (?:to|mi)|zvladl\w*|mam radost|jsem (?:tak )?(?:rad|rada|stastn\w*)|vyhral\w*|konecne|skvel\w*|uzasn\w*|nadher\w*|parad\w*|bomba|pecka|jupi+|tesim se|se tesim|prijali|vzali me|slavim\w*|happy|amazing|awesome)\b/;
const FUNNY = /[\u{1F602}\u{1F923}\u{1F606}\u{1F605}\u{1F480}\u{1F62D}\u{1F639}]/u;
const WARM = /[\u2764\u{1F496}-\u{1F49F}\u{1F60D}\u{1F970}\u{1F618}\u{1F619}\u{1F61A}\u{1F525}]|<3|:\*/u;
const laughs = (t) => hasLaugh(t) || FUNNY.test(t);
const asks = (t) => ASK.test(plain(t));

export const MOMENTS = {
  povida: 'když něco oznámí nebo vypráví', kratka: 'když napíše jen pár slov', otazka: 'když se na něco zeptá', domluva: 'když se domlouvá, kdy a kde',
  smich: 'když se směje', smutne: 'když si stěžuje nebo má špatný den', radost: 'když má z něčeho radost', fotka: 'když pošle fotku nebo video', pozdrav: 'když jen pozdraví',
};
/** Co je to za chvíli: podle posledních zpráv druhé strany. */
export function momentOf(texts) {
  const all = plain(texts.join(' '));
  if (texts.every(isMark)) return 'fotka';
  if (HELLO.test(all)) return 'pozdrav';
  const asked = texts.some(asks);
  if ((WHEN.test(all) && (asked || MEET.test(all))) || (asked && MEET.test(all))) return 'domluva';
  if (asked) return 'otazka';
  if (texts.some(laughs)) return 'smich';
  if (SAD.test(all)) return 'smutne';
  if (size(texts) <= 2) return 'kratka';
  return GLAD.test(all) ? 'radost' : 'povida';
}
/** Jak na to odpověděl: k = do tří slov, s = jedna věta, d = víc; s otazníkem, když se na něco ptá. */
export const wayOf = (texts) => `${size(texts) <= 3 ? 'k' : size(texts) <= 9 ? 's' : 'd'}${texts.some(asks) ? '?' : ''}`;
/** Jak na to druhá strana reagovala: 1 = dobře (směje se, ptá se, rozepsala se, souhlasí s plánem), -1 = odbyla to, 0 = normálně. usual = kolik slov píše jindy ve stejném chatu. */
export function echoOf(texts, usual, plan = false) {
  const n = size(texts);
  if (texts.some((t) => laughs(t) || WARM.test(t)) || texts.some(asks) || n >= Math.max(4, usual * 1.3) || texts.length >= 3) return 1;
  if (plan && texts.some((t) => AGREE.test(plain(t)))) return 1;
  return n <= 2 && !texts.every(isMark) ? -1 : 0;
}

const start = (t) => plain(t).slice(0, 40);
/** Je na snímku poslední uživatelova zpráva a dlouho na ni nikdo neodepsal? Kdy to bylo, vidí jen AI, ta to píše do rozboru. */
const isGone = ({ messages, info }) => messages.at(-1)?.from === 'me' && info?.pauza === true;
/** Chat rozdělený na výměny: na co člověk odpověděl, jak, a co na to druhá strana. Jen ty, u kterých je vidět, jak to dopadlo. */
export function exchanges({ messages, info }) {
  const runs = [];
  for (const m of messages) { const last = runs.at(-1); if (last?.from === m.from) last.t.push(m.text); else runs.push({ from: m.from, t: [m.text] }); }
  const theirs = runs.filter((r) => r.from === 'them').map((r) => size(r.t));
  const total = theirs.reduce((a, b) => a + b, 0);
  const gone = isGone({ messages, info });
  return runs.flatMap((r, i) => {
    const [on, after] = [runs[i - 1]?.t.slice(-3), runs[i + 1]?.t];
    if (r.from !== 'me' || !on || (!after && !gone)) return [];
    const moment = momentOf(on);
    const said = start(r.t.join(' '));
    return [{ said, key: `${start(on.at(-1)).slice(0, 24)}|${said}`, moment, way: wayOf(r.t), echo: after ? echoOf(after, (total - size(after)) / (theirs.length - 1), moment === 'domluva' || MEET.test(plain(r.t.join(' ')))) : -1 }];
  });
}

// ---------- tabulka jednoho člověka, uložená u jeho stylu (style.vychazi) ----------
// v = pravidla, kdo = [kolik zpráv, rysy…] (whoIs)
// r = jeho výměny: { 'komu|chvíle|jak': [kolik, dobře, odbytě] }
// p = naše návrhy: { 'komu|chvíle|jak': [kolik, kolik jich poslal] }
// s = návrhy s radou („ano“) a bez ní („ne“): [kolik, poslal, dobře, odbytě]
const kindOf = (whom) => (whom === 'rande' ? 'r' : 'k');
const skip = (whom) => whom === 'skupina' || isFormal(whom); // do práce a cizím se neradí a ve skupině není poznat, kdo na co reaguje
const add = (box, key, list) => { const x = (box[key] ||= list.map(() => 0)); list.forEach((n, i) => { x[i] += n; }); };
export const isTable = (table) => table?.v === RULES;

/** Připočítá výměny z jednoho přepisu. seen = ty, které už se počítaly dřív: stejný kus chatu bývá na víc snímcích. */
export function countIn(table, row, seen) {
  if (skip(row.whom)) return;
  for (const x of exchanges(row)) {
    if (seen.has(x.key)) continue;
    seen.add(x.key);
    add(table.r, `${kindOf(row.whom)}|${x.moment}|${x.way}`, [1, x.echo > 0 ? 1 : 0, x.echo < 0 ? 1 : 0]);
  }
}
/** Připočítá, co člověk udělal s naším návrhem. was = co se o něm vědělo dřív (z „chtěl jiný“ se může stát „poslal“), echo = jak na něj druhá strana reagovala. */
export function fateIn(table, row, outcome, { was, echo } = {}) {
  if (!row.reply || !outcome || skip(row.whom) || row.messages.at(-1)?.from !== 'them' || row.info?.tah === 'ano_ne') return; // u ano/ne si člověk vybírá podržením
  const from = row.messages.findLastIndex((m) => m.from === 'me') + 1;
  const [first, took] = [was ? 0 : 1, ['sent', 'edited'].includes(outcome) ? 1 : 0];
  add(table.p, `${kindOf(row.whom)}|${momentOf(row.messages.slice(from).slice(-3).map((m) => m.text))}|${wayOf([row.reply])}`, [first, took]);
  if (['ano', 'ne'].includes(row.info?.rada)) add(table.s ||= {}, row.info.rada, [first, took, took && echo > 0 ? 1 : 0, took && echo < 0 ? 1 : 0]);
}
/** Jak druhá strana reagovala na to, co poslal (podle přepisu, kde už je to vidět). */
export const echoTo = (sent, row) => (sent ? exchanges(row).find((x) => x.said === start(sent))?.echo : undefined);
/** Výměny, které už jsou na starších snímcích. */
export const keysOf = (rows) => new Set(rows.filter((r) => r.sides_ok !== false).flatMap((r) => exchanges(r).map((x) => x.key)));

/** Celá tabulka z uložených chatů (rows = od nejstaršího) pro toho, kdo ji ještě nemá. */
export function tableOf(rows) {
  const table = { v: RULES, r: {}, p: {} };
  const seen = new Set();
  const sure = rows.filter((r) => r.sides_ok !== false);
  const echoes = new Map(sure.flatMap((r) => exchanges(r).map((x) => [x.said, x.echo])));
  for (const r of sure) countIn(table, r, seen);
  for (const r of rows) fateIn(table, r, r.outcome, { echo: r.sent ? echoes.get(start(r.sent)) : undefined });
  return table;
}

// ---------- kdo to je ----------
const TRAITS = [1.2, 1.2, 1, 0.6, 0.5, 0.8]; // jak moc na čem záleží: délka, otázky, smích, emoji, háčky, rande
const share = (list, has, times = 1) => Math.min(1, (list.filter(has).length / list.length) * times);
/** Jak člověk píše, v číslech od 0 do 1: [kolik zpráv, délka, jak často se ptá, směje, píše emoji, háčky, kolik toho je z rande]. */
export function whoIs(style) {
  const all = allMessages(style);
  if (!all.length) return [0];
  const texts = all.map((m) => m.t);
  const sizes = texts.map((t) => size([t])).sort((a, b) => a - b);
  const v = [Math.min(1, Math.log2(1 + sizes[Math.floor(sizes.length / 2)]) / 4), share(texts, asks, 2), share(texts, laughs, 2.5), share(texts, hasFace, 2.5), share(texts, hasMarks), share(all, (m) => m.k === 'rande')];
  return [all.length, ...v.map((x) => Math.round(x * 100) / 100)];
}
/** Jak moc jsou si dva lidé podobní, 0 až 1. Koho skoro neznáme, ten se nepodobá nikomu. */
export function near(a, b) {
  if (!(a?.[0] >= KNOWN) || !(b?.[0] >= KNOWN)) return 0;
  const d2 = TRAITS.reduce((sum, w, i) => sum + w * (a[i + 1] - b[i + 1]) ** 2, 0) / TRAITS.reduce((x, y) => x + y, 0);
  return Math.exp(-d2 / 0.045);
}
/** Totéž slovy, pro přehled. */
export function typeOf(who) {
  if (!(who?.[0] >= KNOWN)) return '';
  const [, len, ask, laugh, face] = who;
  return [
    len <= 0.5 ? 'píše krátce' : len < 0.8 ? 'píše jednou větou' : 'rozepisuje se',
    ask < 0.2 ? 'skoro se neptá' : ask > 0.5 && 'hodně se ptá',
    laugh > 0.4 ? 'hodně se směje' : laugh < 0.08 && 'nesměje se',
    face > 0.4 && 'píše emoji',
  ].filter(Boolean).join(', ');
}

// ---------- co vychází ----------
// Co se dá o odpovědi říct dopředu, AI to opravdu udělá a odpověď tím neztratí. Zkoušela se i délka (s tou rada nehnula, AI píše tak dlouze
// jako uživatel) a „stačí zareagovat, neptej se“ (odpovědi byly plošší). Tabulky to počítají dál, takže se to dá zkusit znovu, až bude víc lidí.
const CHOICES = [
  { yes: (w) => w.endsWith('?'), say: 'přidej krátkou otázku k tomu, co napsala' },
];
const least = (x, most) => (x[0] > most ? x.map((n) => (n * most) / x[0]) : x);
/** Jedna chvíle podle způsobu odpovědi: { jak: [kolik, dobře, špatně] }, od jednoho člověka nejvýš MOST. */
function cells(part, moment) {
  const out = {};
  for (const [key, [n, good, bad = n - good]] of Object.entries(part || {})) if (key.split('|')[1] === moment) add(out, key.split('|')[2], [n, good, bad]);
  const all = Object.values(out).reduce((n, x) => n + x[0], 0);
  return all > MOST ? Object.fromEntries(Object.entries(out).map(([w, x]) => [w, x.map((n) => (n * MOST) / all)])) : out;
}
/** Průměrný úspěch (dobře = 1, normálně = půl, odbyto = 0) a jeho nejistota na druhou. */
function mean([n, good, bad]) {
  const m = (good + (n - good - bad) / 2 + 1) / (n + 2);
  return { m, v: (good * (1 - m) ** 2 + (n - good - bad) * (0.5 - m) ** 2 + bad * m ** 2 + 0.5) / (n + 2) / n };
}
const gap = (a, b) => { const [x, y] = [mean(a), mean(b)]; return { m: x.m - y.m, v: x.v + y.v }; };
/** O kolik líp to dopadne, když se to udělá (yes), než když ne. list = [{ box, w }] po lidech. null = málo dat. */
function odds(list, yes) {
  const sum = [[0, 0, 0], [0, 0, 0]]; // když ano, když ne
  const people = [0, 0];
  for (const { box, w } of list) {
    const had = [0, 0];
    for (const [way, x] of Object.entries(box)) { const i = yes(way) ? 0 : 1; x.forEach((n, j) => { sum[i][j] += n * w; }); had[i] += x[0]; }
    had.forEach((n, i) => { if (n) people[i] += 1; });
  }
  return sum.some((x) => x[0] < 5) ? null : { ...gap(...sum), people: Math.min(...people), good: sum.map((x) => x[1] / x[0]) };
}
// Kolik se od sebe lidé liší: o tolik je zkušenost podobných nejistější než vlastní, a zkušenost všech ještě víc.
const APART = 0.08 ** 2;
const blend = (a, b) => (b ? { m: (a.m / a.v + b.m / b.v) / (1 / a.v + 1 / b.v), v: 1 / (1 / a.v + 1 / b.v) } : a);
const z = (x) => x.m / Math.sqrt(x.v);

/**
 * Zkušenost všech lidí v paměti serveru. Při startu se načte z databáze (load), pak ji drží čerstvou učení (put, drop).
 * on = jestli se smí radit, vypne to CODEPSAT_PODOBNI=0. today = dnešní datum: podle něj se střídají dny s radou a bez ní.
 */
export function createCrowd({ on = process.env.CODEPSAT_PODOBNI !== '0', today }) {
  const people = new Map(); // otisk zkratky → { who, r: { chvíle: … }, p: { chvíle: … }, s }
  const memo = new Map(); // otisk zkratky → { day, text, arm }

  function put(phone, table) {
    people.delete(phone); // znovu na konec: kdo psal naposled, vypadne poslední
    if (!isTable(table)) return;
    const parts = (part) => Object.fromEntries(Object.keys(MOMENTS).map((m) => [m, cells(part, m)]));
    people.set(phone, { who: table.kdo || [0], r: parts(table.r), p: parts(table.p), s: table.s });
    if (people.size > CROWD) people.delete(people.keys().next().value);
  }

  /** Co vychází tomuhle člověku: nejdřív podle všech, zpřesněné podle podobných a nakonec podle něj samotného. */
  function find(phone) {
    if (people.size <= PEOPLE) return [];
    const me = people.get(phone);
    const others = [...people].filter(([id]) => id !== phone).map(([, x]) => ({ ...x, w: near(me?.who, x.who) })).sort((a, b) => b.w - a.w).slice(0, CLOSEST);
    const groups = [[others.filter((x) => x.w < 0.5), () => 1], [others.filter((x) => x.w >= 0.5), (x) => x.w], [me ? [me] : [], () => 1]];
    const look = (part, moment, yes) => groups.reduce((e, [list, weight], i) => {
      const x = odds(list.map((p) => ({ box: p[part][moment], w: weight(p) })), yes);
      return blend(i ? { m: e.m, v: e.v + APART } : e, x && (i === 2 || x.people >= PEOPLE) ? x : null); // vlastní zkušenost stačí jednoho, cizí ne
    }, { m: 0, v: 0.15 ** 2 });
    return Object.keys(MOMENTS).flatMap((moment) => CHOICES.flatMap(({ yes, say }) => {
      const e = look('r', moment, yes);
      if (e.m < WORTH || z(e) < SURE) return [];
      return z(look('p', moment, yes)) < -1 ? [] : [{ moment, say, m: e.m, z: z(e) }]; // co lidé z návrhů neposílají, to nepomůže, ani když to jinak vychází
    })).sort((a, b) => b.z - a.z);
  }

  /** Dny s radou proti dnům bez ní u všech dohromady: [návrhů, poslaných, dobrých reakcí, odbytých]. */
  function trial() {
    const sum = { ano: [0, 0, 0, 0], ne: [0, 0, 0, 0] };
    for (const { s } of people.values()) for (const arm of ['ano', 'ne']) least(s?.[arm] || [0, 0, 0, 0], 4 * MOST).forEach((n, i) => { sum[arm][i] += n; });
    return sum;
  }
  /** V kolika dnech radit: půlku, dokud se neví; skoro všechny, když to pomáhá; žádný, když lidé návrhy s radou posílají míň. */
  function part() {
    const { ano, ne } = trial();
    if (ano[0] < 100 || ne[0] < 100) return 0.5;
    const sent = z(gap([ano[0], ano[1], ano[0] - ano[1]], [ne[0], ne[1], ne[0] - ne[1]]));
    const echo = ano[1] && ne[1] ? z(gap(ano.slice(1), ne.slice(1))) : 0;
    if (sent < -2) return 0;
    return Math.max(sent, echo) > 2 && Math.min(sent, echo) > -1 ? 0.9 : 0.5;
  }

  /** Rada jednou větou: všechny chvíle, kdy vychází totéž, dohromady. */
  function lineOf(phone) {
    const by = Map.groupBy(find(phone).slice(0, WHEN_TO), (x) => x.say);
    return [...by].map(([say, list]) => `${list.map((x) => MOMENTS[x.moment]).join(', nebo ')}: ${say}`).join('\n');
  }

  return {
    put,
    drop: (phone) => { people.delete(phone); memo.delete(phone); },
    /** rows = [{ id, vychazi }] od naposledy použitých. Koho mezitím naučilo učení, ten už v paměti je a novější. */
    load: (rows) => { for (const { id, vychazi } of [...rows].reverse()) if (!people.has(id)) put(id, vychazi); },
    find,
    /** Rada do zadání odpovědi: { arm, text }, nebo null, když není co poradit. arm „ne“ = dnes pro srovnání bez rady. Během dne se nemění, ať ji API může držet v paměti. */
    advice(phone) {
      if (!on || people.size <= PEOPLE) return null;
      const day = today();
      let x = memo.get(phone);
      if (x?.day !== day) {
        if (memo.size > CROWD) memo.clear();
        x = { day, text: lineOf(phone), arm: crypto.createHash('sha256').update(`${phone}|${day}`).digest()[0] / 256 < part() ? 'ano' : 'ne' };
        memo.set(phone, x);
      }
      return x.text ? { arm: x.arm, text: x.arm === 'ano' ? x.text : '' } : null;
    },
    typeOf: (phone) => typeOf(people.get(phone)?.who),
    /** Pro /admin: co se zatím ukázalo u všech dohromady. */
    overview() {
      const list = [...people.values()];
      const look = (moments) => { // jak druhá strana reaguje, když se jí člověk na něco zeptá, a jak, když ne
        const box = list.flatMap((x) => moments.map((m) => ({ box: x.r[m], w: 1 })));
        const ask = odds(box, CHOICES[0].yes);
        return { n: Math.round(box.reduce((sum, x) => sum + Object.values(x.box).reduce((a, c) => a + c[0], 0), 0)), ask: ask && { yes: ask.good[0], no: ask.good[1], sure: Math.abs(z(ask)) >= SURE } };
      };
      return {
        people: list.length, need: PEOPLE + 1, on, part: part(), trial: trial(), all: look(Object.keys(MOMENTS)),
        advised: [...memo.values()].filter((x) => x.day === today() && x.text).length, // jen z dneška: počítat to pro všechny by přehled zdrželo
        moments: Object.entries(MOMENTS).map(([id, label]) => ({ label, ...look([id]) })).filter((x) => x.n).sort((a, b) => b.n - a.n),
      };
    },
  };
}
