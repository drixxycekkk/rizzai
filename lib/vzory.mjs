// Vlastní vzory: když návrh nesedl, člověk napíše, jak by to znělo od něj, a AI se toho příště drží. Mají přednost před vším, co se
// o jeho psaní naučila sama. Píšou se v nastavení (u posledních návrhů nebo jako první zpráva) a na stránce /ty.
// Ukládají se k naučenému stylu (style.vzory), takže je smaže i vypnutí učení. V databázi kvůli nim nic nepřibylo.
import crypto from 'node:crypto';
import { WHOM } from './prompt.mjs';
import { fromText, maskMore, isMark, similarity } from './learning.mjs';

export const MOST = 24; // kolik si jich pamatuje; nejstarší pak vypadne
const TO_AI = 12; // kolik jich dostane AI, od nejnovějších
const LONGEST = 200;
const SHOWN = 4; // kolik posledních návrhů jde v nastavení opravit

export const tidy = (text, most = LONGEST) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
const listOf = (style) => (Array.isArray(style?.vzory) ? style.vzory : []);

/** Na co návrh odpovídal: poslední zpráva druhé strany. '' = v chatu ještě nic nebylo nebo naposled psal on sám. */
const askedIn = (messages) => (messages.at(-1)?.from === 'them' ? tidy(messages.at(-1).text, 120) : '');
/** Co s návrhem bylo: první zpráva, další zpráva po vlastní, nebo odpověď. */
const placeOf = (messages) => (!messages.length ? 'prvni' : messages.at(-1).from === 'me' ? 'dalsi' : 'odpoved');

/** Uložený chat → vzor. Jména lidí se vynechají, jinak by je AI psala i jiným. */
export function sampleFrom(row, text) {
  const messages = fromText(row.chat);
  const hide = (s) => maskMore(s, row.info?.jmena || []);
  const na = askedIn(messages);
  return { na: na && !isMark(na) ? hide(na) : na, t: hide(tidy(text)), k: row.whom || null, kde: placeOf(messages) };
}

/** Hotový vzor i s číslem. null = není co uložit. */
export function makeSample({ na = '', t, k = null, kde = 'odpoved' }, now = new Date()) {
  const text = tidy(t);
  return text ? { id: crypto.randomBytes(5).toString('hex'), na: tidy(na, 120), t: text, k: Object.hasOwn(WHOM, String(k)) ? k : null, kde, kdy: now.toISOString() } : null;
}
/** Přidá vzor. Když už na stejnou zprávu jeden má, nový ho nahradí: dva protichůdné by AI jen zmátly. */
export function addSample(style, made) {
  if (!made) return style;
  const same = (v) => v.kde === made.kde && v.k === made.k && (made.na ? similarity(v.na || '', made.na) >= 0.85 : similarity(v.t, made.t) >= 0.85);
  return { ...style, vzory: [...listOf(style).filter((v) => !same(v)), made].slice(-MOST) };
}
export const hasSample = (style, id) => listOf(style).some((v) => v.id === id);
export const dropSample = (style, id) => ({ ...style, vzory: listOf(style).filter((v) => v.id !== id) });

const PLACE = { prvni: 'první zpráva', dalsi: 'další zpráva po vlastní' };
/** Vzory do zadání pro AI. whom = komu píše, když už se to ví: vzor do práce kamarádovi nepomůže. */
export function samplesText(style, formal = null) {
  const polite = (k) => ['prace', 'obchod', 'cizi'].includes(k);
  const list = listOf(style).filter((v) => formal === null || polite(v.k) === formal).slice(-TO_AI);
  if (!list.length) return '';
  const line = (v) => `- ${[v.k && WHOM[v.k].label.toLowerCase(), PLACE[v.kde]].filter(Boolean).join(', ') || 'odpověď'}: ${v.na ? `„${v.na}“ → ` : ''}„${v.t}“`;
  return `Vzory, které uživatel sám napsal, aby bylo jasné, jak to chce. Mají přednost před vším ostatním, i před radami, jak má zpráva vypadat: na podobnou zprávu odpověz stejným způsobem (stejný druh odpovědi, délka i nálada), na skoro stejnou klidně stejnými slovy. Co ve vzoru říká o jedné věci (film, den, peníze), o jiné neplatí. Vzor první zprávy ukazuje, jak začíná a jak dlouze: když je na obrazovce čeho se chytit, spoj to s tím. Jinde se podle vzorů drž jen toho, jak mluví, a obsah z nich nepřebírej:\n${list.map(line).join('\n')}`;
}

/** Otisk vzorů: když se změní, popis stylu v paměti API už neplatí. */
export const samplesTag = (style) => { const list = listOf(style); return list.length ? `${list.length}.${list.at(-1).kdy}` : ''; };

/** Co z toho ukázat v nastavení: vlastní vzory a poslední návrhy, které nesedly nebo o nich nevíme. rows = uložené chaty od nejnovějšího. */
export function samplesView(style, rows = []) {
  const seen = new Set();
  const navrhy = [];
  for (const r of rows) {
    if (navrhy.length >= SHOWN) break;
    if (!r.reply || r.outcome === 'sent' || (r.kind && !['chat', 'skupina', 'profil', 'jine'].includes(r.kind))) continue;
    const messages = fromText(r.chat);
    const na = askedIn(messages);
    const kde = placeOf(messages);
    const key = `${kde}|${na || messages.at(-1)?.text || r.id}`;
    if (seen.has(key)) continue; // víc návrhů ke stejné zprávě: stačí ten poslední
    seen.add(key);
    navrhy.push({ id: r.id, na: na || null, moje: kde === 'dalsi' ? tidy(messages.at(-1).text, 120) : null, prvni: kde === 'prvni', navrh: tidy(r.reply, 300), poslal: r.outcome === 'own' || r.outcome === 'edited' ? tidy(r.sent, 200) || null : null });
  }
  return { moje: listOf(style).map((v) => ({ id: v.id, na: v.na || null, text: v.t, prvni: v.kde === 'prvni' })).reverse(), navrhy };
}
