// Nasbírané konverzace pro záložku Data na /admin: listování, hledání, filtry a stažení.
// Otisk zkratky ven nejde. Místo něj je tu jméno, které telefonu dal majitel, nebo krátká značka, podle které jde jen poznat,
// které konverzace patří ke stejnému člověku.
import crypto from 'node:crypto';
import { WHOM } from './prompt.mjs';
import { fromText, headOf } from './learning.mjs';

const PAGE = 30;
const CHUNK = 400; // po kolika řádcích se stahuje
export const OUTCOMES = { sent: 'Poslali beze změny', edited: 'Upravili si ho', own: 'Napsali něco jiného', again: 'Chtěli jiný návrh', nevime: 'Nevíme' };
export const APPS = { instagram: 'Instagram', whatsapp: 'WhatsApp', messenger: 'Messenger', imessage: 'iMessage', snapchat: 'Snapchat', tinder: 'Tinder', bumble: 'Bumble', badoo: 'Badoo', hinge: 'Hinge', telegram: 'Telegram', viber: 'Viber', linkedin: 'LinkedIn', slack: 'Slack', teams: 'Teams', sms: 'SMS', discord: 'Discord', tiktok: 'TikTok', jina: 'Jiná appka' };
const whomLabel = (k) => WHOM[k]?.label || 'Nepoznáno';
const pick = (v, list) => (typeof v === 'string' && Object.hasOwn(list, v) ? v : undefined);

export function createData({ phones, pictures, secret }) {
  const key = secret || crypto.randomBytes(32);
  const person = (phone) => crypto.createHmac('sha256', key).update(`data.${phone}`).digest('hex').slice(0, 8);

  const nameOf = (phone) => pictures.who(phone) || person(phone);
  const shot = (r, site = '') => (pictures.may(r) ? `${site}/api/admin/data/${r.id}/snimek` : null);

  /** Filtry z adresy. Co server nezná, zahodí. */
  const filterOf = (q) => {
    const f = {
      whom: pick(q.get('whom'), { ...WHOM, nejasne: 1 }),
      outcome: pick(q.get('outcome'), OUTCOMES),
      app: pick(q.get('app'), APPS),
      q: String(q.get('q') || '').trim().slice(0, 80) || undefined,
    };
    return JSON.parse(JSON.stringify(f));
  };

  async function* all(filter) {
    let before = null;
    for (;;) {
      const { radky } = await phones.chats.page(filter, before, CHUNK);
      for (const r of radky) yield r;
      if (radky.length < CHUNK) return;
      before = radky.at(-1).id;
    }
  }

  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // Excel by to jinak spustil jako vzorec
    return `"${s.replace(/"/g, '""')}"`;
  };
  const COLUMNS = [
    ['datum', (r) => new Date(r.created_at).toLocaleString('sv-SE', { timeZone: 'Europe/Prague' })], ['clovek', (r) => nameOf(r.phone)], ['zarizeni', (r) => headOf(r.chat).device], ['s_kym', (r) => headOf(r.chat).who],
    ['komu', (r) => whomLabel(r.whom)], ['appka', (r) => APPS[r.app] || ''], ['konverzace', (r) => r.chat], ['codepsat_navrhl', (r) => r.reply],
    ['clovek_poslal', (r) => r.sent], ['vysledek', (r) => OUTCOMES[r.outcome] || OUTCOMES.nevime], ['zadani', (r) => r.prompt], ['model', (r) => r.model],
    // jak AI chat pochopila a kudy odpověď šla (od 23. 12. 2026, u starších řádků je prázdné)
    ['situace', (r) => r.info?.situace], ['cil', (r) => r.info?.cil], ['tah', (r) => r.info?.tah], ['odkud', (r) => r.info?.odkud], ['jazyk', (r) => r.info?.jazyk],
    ['kolikaty_navrh', (r) => r.info?.navrh], ['cesta', (r) => r.info?.cesta], ['ms', (r) => r.info?.ms], ['verze_zkratky', (r) => r.info?.zkratka],
    ['rozepsano', (r) => r.info?.rozepsano], ['jmena', (r) => r.info?.jmena?.join(', ')], ['druh', (r) => r.kind], ['snimek', shot],
  ];

  return {
    tag: person, // krátká značka, podle které jde poznat, které konverzace patří ke stejnému člověku
    /** Jak návrhy sedí podle verze zadání, od nejnovější. Počítá se z posledních 1200 konverzací. */
    async versions() {
      const by = new Map();
      let n = 0;
      for await (const r of all({})) {
        n += 1;
        if (n > 1200) break;
        if (!r.prompt || !r.outcome) continue;
        if (!by.has(r.prompt)) by.set(r.prompt, { version: r.prompt, known: 0, sent: 0 });
        const x = by.get(r.prompt);
        x.known += 1;
        x.since = r.created_at;
        if (r.outcome === 'sent') x.sent += 1;
      }
      return [...by.values()].sort((a, b) => (a.since < b.since ? 1 : -1));
    },
    async page(query) {
      const before = Number(query.get('before')) || null;
      const d = await phones.chats.page(filterOf(query), before, PAGE);
      return {
        total: d.celkem, people: d.lidi, since: d.od, found: d.nalezeno,
        apps: d.appky.filter((a) => APPS[a]).map((a) => ({ id: a, label: APPS[a] })).sort((a, b) => a.label.localeCompare(b.label, 'cs')),
        whom: [...Object.entries(WHOM).map(([id, w]) => ({ id, label: w.label })), { id: 'nejasne', label: 'Nepoznáno' }],
        outcomes: Object.entries(OUTCOMES).map(([id, label]) => ({ id, label })),
        trouble: pictures.trouble(), old: phones.chats.old?.() || false,
        rows: d.radky.map((r) => ({
          person: person(r.phone), name: pictures.who(r.phone), ...headOf(r.chat), kind: r.kind, picture: shot(r),
          id: r.id, at: r.created_at, whom: whomLabel(r.whom), app: APPS[r.app] || '', messages: fromText(r.chat), reply: r.reply, sent: r.sent, outcome: r.outcome || 'nevime', why: r.info?.situace || null, goal: r.info?.cil || null,
        })),
        next: d.radky.length === PAGE ? d.radky.at(-1).id : null,
      };
    },
    async remove(id) {
      const row = await phones.chats.one(id);
      if (row) await pictures.drop([row]); // nejdřív snímek, bez řádku by k němu nevedla cesta
      await phones.chats.remove(id);
    },
    /** Snímek ke konverzaci: { type, bytes }, nebo null. */
    async picture(id) {
      const row = await phones.chats.one(id);
      return row && pictures.open(row);
    },
    /** Pojmenuje člověka, kterému patří tahle konverzace. false = konverzace neexistuje. */
    async name(id, name) {
      const row = await phones.chats.one(id);
      if (row) await pictures.name(row.phone, String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40));
      return Boolean(row);
    },
    /** Soubor ke stažení po kouscích: csv do tabulky, jsonl pro práci s AI. */
    async* file(type, query, site) {
      if (type === 'csv') yield `\uFEFF${COLUMNS.map(([name]) => cell(name)).join(';')}\r\n`;
      for await (const r of all(filterOf(query))) {
        yield type === 'csv'
          ? `${COLUMNS.map(([, f]) => cell(f(r, site))).join(';')}\r\n`
          : `${JSON.stringify({ datum: r.created_at, clovek: nameOf(r.phone), zarizeni: headOf(r.chat).device, s_kym: headOf(r.chat).who, snimek: shot(r, site), komu: r.whom || null, appka: r.app, zpravy: fromText(r.chat).map((m) => ({ od: m.from === 'me' ? 'ja' : 'protejsek', text: m.text })), navrh: r.reply, poslal: r.sent, vysledek: r.outcome, ton: r.tone, zadani: r.prompt, model: r.model, rozbor: r.info || null })}\n`;
      }
    },
  };
}
