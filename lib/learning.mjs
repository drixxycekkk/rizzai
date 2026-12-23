// Učení z chatů. Běží až po odeslání odpovědi, takže na něj nikdo nečeká:
//   1. snímek se přepíše do textu a zahodí se
//   2. jména, čísla, odkazy a e-maily se z textu smažou; citlivý chat se neuloží vůbec
//   3. z dalšího podržení se pozná, co se s naším návrhem stalo: poslal ho, upravil, napsal něco jiného, nebo chtěl jiný
//   4. z jeho vlastních zpráv a z toho, co s návrhy dělá, vznikne popis, jak píše, a ten dostane model ke každé další odpovědi
import { PROMPT_VERSION } from './prompt.mjs';
import { langOf } from './fit.mjs';
import { allMessages } from './habits.mjs';

const JOBS = 3; // kolik chatů se zpracovává najednou
const QUEUE = 120; // kolik jich smí čekat (snímek je do té doby v paměti); víc se přeskočí
const TIMEOUT = 60000;
const RETRY = Number(process.env.CODEPSAT_LEARN_RETRY) || 8000; // za jak dlouho se přepis zkusí znovu, když AI zrovna nestíhá (ms)
const RECENT = 30; // kolik posledních návrhů se kontroluje, jestli už je vidět, co se s nimi stalo
const REMEMBER = 15 * 60 * 1000; // jak dlouho je poslední přepis v paměti, kvůli dalšímu návrhu ve stejném chatu
const PER_KIND = 40; // kolik vlastních zpráv člověka si pamatuje pro jeden vztah (kamarádi, rande, práce…)
const TOTAL = 120; // a kolik dohromady
const OURS = 60; // kolik našich odeslaných vět si pamatuje, ať se z nich neučí, ani když se v chatu objeví po čase znovu
const SAMPLES = 40; // stejné zprávy bez vztahu pro starší verzi serveru (během nasazení chvíli běží obě)
const FIRST = 8; // po kolika zprávách vznikne první popis stylu
const REFRESH = 10; // po kolika nových zprávách nebo poznaných návrzích se obnoví
const CASES = 12; // kolik posledních návrhů a jejich osudů dostane popis stylu
const RULES = 3; // podle kterých pravidel se zprávy zapamatovaly; starší záznam se jednou přepočítá z uložených chatů
const STYLE_VERSION = 3; // popis psaný podle starších pravidel (vypisoval oblíbená slova a smích) se při dalším chatu napíše znovu
const RELEARN = 200; // kolik uložených chatů se projde znovu u zkratky se starším záznamem

// ---------- text ----------
/** Přepis jako čitelný text, jedna zpráva na řádek. */
export const toText = (messages) => messages.map((m) => `${m.from === 'me' ? 'já' : 'protějšek'}: ${m.text}`).join('\n');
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

/** Přidá k zapamatovaným zprávám nové vlastní zprávy člověka i s tím, komu je psal (whom). */
export function grow(style, messages, whom, rows) {
  const list = allMessages(style).map((m) => ({ ...m }));
  const keyOf = (t) => norm(t) || String(t).trim(); // samotné emoji k psaní taky patří
  const known = new Map(list.map((m) => [keyOf(m.t), m]));
  const here = (c) => !c.messages || Boolean(newSince(c.messages, messages)); // návrh ze stejného chatu
  const ours = [...(style?.nase || [])];
  let fresh = style?.fresh || 0;
  for (const m of messages) {
    const key = keyOf(m.text);
    if (m.from !== 'me' || key.length < 2) continue;
    if (/\[[^\]]+\]/.test(m.text)) continue; // [jméno], [fotka] a podobně: ať se taková značka nedostane do návrhu
    const old = known.get(key);
    if (old) { if (whom && !old.k) old.k = whom; continue; }
    if (ours.some((t) => similarity(t, m.text, { min: 0.85 }) >= 0.85)) continue;
    if (isOurs(m.text, rows, here)) { if (key.length >= LONG) ours.push(m.text.slice(0, 200)); continue; }
    const item = { k: whom || null, t: m.text.slice(0, 200) };
    list.push(item);
    known.set(key, item);
    fresh += 1;
  }
  // každý vztah má svoje místo, ať zprávy kamarádům nevytlačí těch pár do práce
  const counts = new Map();
  const kept = [...list].reverse().filter((m) => { const n = (counts.get(m.k) || 0) + 1; counts.set(m.k, n); return n <= PER_KIND; }).slice(0, TOTAL).reverse();
  return { ...style, zpravy: kept, samples: kept.slice(-SAMPLES).map((m) => m.t), nase: ours.slice(-OURS), fresh };
}

/** Osudy posledních návrhů pro popis stylu. Bez těch, u kterých nevíme, a bez samotných fotek a nálepek. rows = od nejnovějšího. */
export const casesOf = (rows) => rows
  .filter((c) => c.reply && c.outcome && (c.outcome === 'again' || !isMark(c.sent)))
  .slice(0, CASES)
  .map((c) => ({ outcome: c.outcome, reply: c.reply, sent: isMark(c.sent) ? null : c.sent || null, them: c.messages.findLast((m) => m.from === 'them')?.text.slice(0, 80) || null }));

/**
 * Projde uložené chaty jedné zkratky znovu od začátku (rows = od nejstaršího) a vrátí, co z nich jde vědět podle dnešních pravidel:
 * zapamatované zprávy a u kterých návrhů se změnilo, co se s nimi stalo. Co už z chatů poznat nejde, zůstane, jak je.
 */
export async function replay(rows) {
  const again = rows.map((r) => ({ ...r, outcome: null, sent: null }));
  let style = null;
  for (let i = 0; i < again.length; i += 1) {
    const recent = again.slice(Math.max(0, i - RECENT), i).reverse();
    if (again[i].sides_ok !== false) for (const c of resolve(recent, again[i].messages)) Object.assign(c.row, { outcome: c.outcome, sent: c.sent });
    if (again[i].sides_ok !== false) style = grow(style, again[i].messages, again[i].whom, [{ reply: again[i].reply }, ...recent]);
    if (i % 10 === 9) await new Promise(setImmediate); // ať mezitím server odpovídá
  }
  const changes = again.flatMap((r, i) => (r.outcome && (r.outcome !== rows[i].outcome || r.sent !== (rows[i].sent ?? null)) ? [{ id: r.id, outcome: r.outcome, sent: r.sent }] : []));
  return { style, changes, rows: again.map((r, i) => (r.outcome ? r : { ...r, outcome: rows[i].outcome ?? null, sent: rows[i].sent ?? null })) };
}

/** Proč AI odpověděla zrovna takhle: rozbor chatu, kolikátý návrh to byl, kudy šel a jak byl rychlý. Taky bez jmen. */
function details({ info, nth, route, ms, version }, hide) {
  const yes = (v) => String(v || '').toLowerCase() === 'ano' || undefined;
  const all = {
    situace: hide(info?.situace || '').slice(0, 200), tah: info?.tah, odkud: info?.odkud, jazyk: info ? langOf(info.lang) : undefined, na_rade: info?.turn,
    pauza: yes(info?.pauza), podvod: yes(info?.podvod), rozepsano: Boolean(String(info?.rozepsano || '').trim()) || undefined, // jen že něco rozepsal, ne co
    navrh: nth, cesta: route, ms, zkratka: version || undefined,
  };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined && v !== null && v !== ''));
}

// ---------- práce na pozadí ----------
// hit = počítadlo do přehledu: kolik chatů se uložilo, kolik bylo citlivých a kolik se nepovedlo
export function createLearning({ ai, phones, log, days, hit = () => {} }) {
  const isOn = async (phone) => { const row = await phones.get(phone); return row?.learn ? row : null; };

  // Poslední přepis každé zkratky (jen v paměti, pár minut). Když si člověk ve stejném chatu řekne o jiný návrh,
  // uloží se k němu bez dalšího čtení snímku.
  const latest = new Map(); // otisk zkratky → { id, at, … }
  setInterval(() => { for (const [phone, x] of latest) if (Date.now() - x.at > REMEMBER) latest.delete(phone); }, 60e3).unref();

  // přetížení nebo výpadek spojení: za chvilku to většinou projde, chyba v požadavku by se jen opakovala
  const PASSING = new Set(['rate_limit', 'network', 'api', 'aborted', 'bad_json']);
  async function transcript({ image, reply, wide }) {
    const read = () => slot(() => ai.read({ image, reply, wide }, { signal: AbortSignal.timeout(TIMEOUT) }));
    try { return await read(); } catch (e) {
      if (!PASSING.has(e.code)) throw e;
      await new Promise((ok) => setTimeout(ok, RETRY));
      return read();
    }
  }

  const withMessages = (rows) => rows.map((c) => ({ ...c, messages: fromText(c.chat) }));

  /** Zkratka se záznamem ze starší verze učení: jednou se projdou všechny její uložené chaty znovu. */
  async function relearn(phone, old) {
    const { style, changes, rows } = await replay(withMessages(await phones.chats.recent(phone, RELEARN)).reverse());
    for (const { id, ...result } of changes) await phones.chats.update(id, result);
    const known = style?.zpravy?.length || 0;
    log(`učení: starší záznam přepočítaný (chatů ${rows.length}, vlastních zpráv ${known}, doplněno návrhů ${changes.length})`);
    // popis stylu vznikl podle starých pravidel, takže se hned napíše znovu
    return { style: { ...style, text: old?.text || null, gender: old?.gender || null, fresh: known }, recent: rows.slice(-RECENT).reverse() };
  }

  async function learn(job) {
    const { phone, reply, last, tone } = job;
    if (!(await isOn(phone))) return 'vypnuté';
    let seen = latest.get(phone);
    const kept = Boolean(seen && job.id && seen.id === job.id);
    let tokens = 'přepis z minula';
    if (!kept) {
      const x = await transcript(job);
      tokens = `tokeny ${x.usage?.input_tokens ?? '?'}/${x.usage?.output_tokens ?? '?'}`;
      const why = !['chat', 'skupina'].includes(x.kind) || !x.messages.length ? 'na snímku nejsou zprávy' : x.private ? 'citlivý chat' : '';
      // z citlivého chatu nezůstane nic ani v paměti
      seen = { id: job.id, at: Date.now(), why, ...(why ? {} : { app: x.app, kind: x.kind, names: x.names, ok: sidesOk(last, x.messages), messages: x.messages.map((m) => ({ from: m.from, text: mask(m.text, x.names) })) }) };
      if (await isOn(phone)) latest.set(phone, seen);
      if (!why) job.onRead?.(x.messages, seen.ok); // další návrh ve stejném chatu pak zná celý snímek, ne jen poslední čtyři zprávy
    }
    if (!kept) hit(seen.why ? (seen.why === 'citlivý chat' ? 'uceni_citlive' : 'uceni_nic') : 'uceni_ok');
    if (seen.why) return `${seen.why}, nic se neuložilo, ${tokens}`;
    const row = await isOn(phone); // mezitím mohl člověk učení vypnout
    if (!row) return 'vypnuté';

    const { messages, names, ok } = seen;
    const more = (t) => maskMore(t, names);
    const suggested = kept ? more(reply) : mask(reply, names); // jména z dalšího návrhu v seznamu být nemusí
    let recent = withMessages(await phones.chats.recent(phone, RECENT));
    let style = row.style;
    let current = style?.v === RULES || !recent.length;
    if (!current) {
      try { ({ style, recent } = await relearn(phone, style)); current = true; } catch (e) { log(`učení (starší záznam): ${e.message}`); } // zkusí se to znovu u dalšího chatu
    }

    // Rychlé a pečlivé čtení se neshodly, kdo co napsal. Uloží se to s poznámkou, ale neučí se z toho: do stylu by se dostala cizí slova.
    const sure = ok !== false;
    if (!sure && !kept) hit('uceni_strany');
    const news = sure ? resolve(recent, messages) : [];
    for (const { row: c, outcome, sent } of news) {
      await phones.chats.update(c.id, { outcome, sent });
      Object.assign(c, { outcome, sent });
    }
    // komu píše, se ze snímku občas nepozná; u stejného chatu to platí i z minula
    const whom = job.whom || (seen.kind === 'skupina' ? 'skupina' : null) || recent.find((c) => c.whom && newSince(c.messages, messages))?.whom || null;
    await phones.chats.add({
      phone, app: seen.app, kind: seen.kind, whom, chat: toText(messages), reply: suggested, tone, sides_ok: ok, model: job.model || ai.model, prompt: PROMPT_VERSION, info: details(job, more),
    });

    style = { ...(sure ? grow(style, messages, whom, [{ reply: suggested }, ...recent]) : { fresh: 0, ...style }), ...(current ? { v: RULES } : {}) };
    if (style.text) style.fresh += news.length;
    let note = '';
    if (style.fresh >= (style.text ? REFRESH : FIRST) || (style.text && style.sv !== STYLE_VERSION)) {
      try {
        const learned = await slot(() => ai.style({ messages: style.zpravy, cases: casesOf(recent) }, { signal: AbortSignal.timeout(TIMEOUT) }));
        if (learned.text) {
          style = { ...style, text: learned.text, navrhy: learned.navrhy || null, gender: learned.gender || style.gender || null, sv: STYLE_VERSION, fresh: 0, at: new Date().toISOString() };
          note = ', styl obnovený';
        }
      } catch (e) {
        note = `, styl se nepovedl (${e.message})`; // zkusí se to znovu u dalšího chatu
      }
    }
    await phones.set(phone, { style });
    const fates = news.length ? `, poznané návrhy ${news.length}` : '';
    return `uložený přepis (${messages.length} zpráv, kdo co napsal ${ok === null ? 'neověřeno' : ok ? 'sedí' : 'NESEDÍ'})${fates}${note}, ${tokens}`;
  }

  // Chaty jedné zkratky jdou po sobě (ať si nepřepisují styl), různé zkratky nejvýš JOBS najednou.
  const chains = new Map();
  const line = [];
  let running = 0;
  let waiting = 0;
  async function slot(fn) {
    if (running >= JOBS) await new Promise((go) => line.push(go));
    running += 1;
    try { return await fn(); } finally { running -= 1; line.shift()?.(); }
  }

  /**
   * Zařadí chat ke zpracování a hned se vrátí.
   * id = číslo přepisu: další návrh ve stejném chatu má stejné jako ten první, takže se snímek nečte znovu.
   */
  function observe(job) {
    if (waiting >= QUEUE) { log('učení: je toho moc najednou, tenhle chat přeskakuju'); return; }
    waiting += 1;
    const work = (chains.get(job.phone) || Promise.resolve())
      .then(() => learn(job))
      .then((result) => log(`učení: ${result}`), (e) => { hit('uceni_chyba'); log(`učení chyba: ${e.message}`); })
      .finally(() => { waiting -= 1; if (chains.get(job.phone) === work) chains.delete(job.phone); });
    chains.set(job.phone, work);
  }

  /** Vypne učení a smaže všechno, co z něj je: přepisy i naučený styl. */
  async function forget(phone) {
    const wipe = async () => {
      await phones.set(phone, { style: null });
      await phones.chats.clear(phone);
    };
    latest.delete(phone);
    await phones.set(phone, { learn: false, learn_at: null });
    await wipe();
    // kdyby se právě teď nějaký chat ukládal, smaže se hned po něm
    chains.get(phone)?.then(async () => { if (!(await isOn(phone))) { latest.delete(phone); await wipe(); } }).catch((e) => log(`učení (mazání): ${e.message}`));
  }

  /** Jednou denně smaže přepisy starší než days dní. */
  function cleanup() {
    if (!(days > 0)) return;
    const run = () => phones.chats.purge(new Date(Date.now() - days * 86400e3).toISOString())
      .catch((e) => log(`učení (staré přepisy): ${e.message}`));
    setTimeout(run, 60e3).unref();
    setInterval(run, 86400e3).unref();
  }

  /** Až doběhne všechno rozepsané (při vypnutí serveru, ať se přepisy neztratí). */
  const drain = () => Promise.allSettled([...chains.values()]);

  return { observe, forget, cleanup, drain };
}
