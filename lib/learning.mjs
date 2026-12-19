// Učení z chatů. Běží až po odeslání odpovědi, takže na něj nikdo nečeká:
//   1. snímek se přepíše do textu a zahodí se
//   2. jména, čísla, odkazy a e-maily se z textu smažou; citlivý chat se neuloží vůbec
//   3. z dalšího snímku stejného chatu se pozná, co člověk nakonec opravdu poslal
//   4. z jeho vlastních zpráv vznikne popis, jak píše, a ten dostane model ke každé další odpovědi
import { PROMPT_VERSION } from './prompt.mjs';

const JOBS = 3; // kolik chatů se zpracovává najednou
const QUEUE = 40; // kolik jich smí čekat (snímek je do té doby v paměti); víc se přeskočí
const TIMEOUT = 60000;
const SAMPLES = 40; // kolik posledních vlastních zpráv člověka si pamatuje
const FIRST = 8; // po kolika zprávách vznikne první popis stylu
const REFRESH = 10; // po kolika nových zprávách se obnoví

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

/** Jak moc jsou si dvě zprávy podobné: 0 až 1. start = porovnat jen začátky (jedna z nich je zkrácená). */
export function similarity(a, b, { start = false } = {}) {
  let [x, y] = [norm(a), norm(b)];
  if (!x || !y) return String(a).trim() === String(b).trim() ? 1 : 0; // samotné emoji
  if (start) { const n = Math.min(x.length, y.length); x = x.slice(0, n); y = y.slice(0, n); }
  return 1 - distance(x, y) / Math.max(x.length, y.length);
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
/** Zprávy, které na novém snímku přibyly po konci staršího přepisu. null = je to jiná konverzace. */
export function newSince(old, now) {
  const same = (a, b) => a.from === b.from && similarity(a.text, b.text) >= 0.85;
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
  const sent = run.join(' ');
  const score = Math.max(similarity(reply, run[0]), similarity(reply, sent));
  const close = score >= 0.5 || sameWords(reply, run[0]) || sameWords(reply, sent);
  return { sent, outcome: score >= 0.9 ? 'sent' : close ? 'edited' : 'own' };
}

/** Sedělo rychlé čtení (posledních pár zpráv) s pečlivým přepisem v tom, kdo co napsal? null = nejde porovnat. */
export function sidesOk(last, messages) {
  const checks = (last || []).flatMap((m) => {
    const hits = messages.filter((x) => similarity(m.text, x.text, { start: true }) >= 0.85);
    return hits.length ? [hits.some((x) => x.from === m.from)] : [];
  });
  return checks.length ? checks.every(Boolean) : null;
}

/** Přidá k ukázkám stylu nové vlastní zprávy člověka. Naše návrhy mezi ně nepatří, AI by se učila sama od sebe. */
function grow(style, messages, replies) {
  const samples = [...(style?.samples || [])];
  const known = new Set(samples.map(norm));
  let fresh = style?.fresh || 0;
  for (const m of messages) {
    const key = norm(m.text);
    if (m.from !== 'me' || key.length < 2 || known.has(key)) continue;
    if (/\[[^\]]+\]/.test(m.text)) continue; // [jméno], [fotka] a podobně: ať se taková značka nedostane do návrhu
    if (replies.some((r) => r && similarity(r, m.text) >= 0.9)) continue;
    samples.push(m.text.slice(0, 200));
    known.add(key);
    fresh += 1;
  }
  return { ...style, samples: samples.slice(-SAMPLES), fresh };
}

// ---------- práce na pozadí ----------
export function createLearning({ ai, phones, log, days }) {
  const isOn = async (phone) => { const row = await phones.get(phone); return row?.learn ? row : null; };

  async function learn({ phone, image, wide, reply, last, tone, whom }) {
    if (!(await isOn(phone))) return 'vypnuté';
    const seen = await ai.read({ image, reply, wide }, { signal: AbortSignal.timeout(TIMEOUT) });
    const tokens = `tokeny ${seen.usage?.input_tokens ?? '?'}/${seen.usage?.output_tokens ?? '?'}`;
    if (!['chat', 'skupina'].includes(seen.kind) || !seen.messages.length) return `na snímku nejsou zprávy, nic se neuložilo, ${tokens}`;
    if (seen.private) return `citlivý chat, nic se neuložilo, ${tokens}`;
    const row = await isOn(phone); // mezitím mohl člověk učení vypnout
    if (!row) return 'vypnuté';

    const messages = seen.messages.map((m) => ({ from: m.from, text: mask(m.text, seen.names) }));
    const suggested = mask(reply, seen.names);
    const recent = (await phones.chats.recent(phone, 10)).map((c) => ({ ...c, messages: fromText(c.chat) }));
    for (const c of recent) {
      if (c.outcome || !c.reply) continue;
      const added = newSince(c.messages, messages);
      const result = added && outcomeOf(c.reply, added);
      if (!result) continue;
      await phones.chats.update(c.id, result);
      Object.assign(c, result);
    }
    const ok = sidesOk(last, seen.messages);
    await phones.chats.add({
      phone, app: seen.app, kind: seen.kind, whom: whom || (seen.kind === 'skupina' ? 'skupina' : null), chat: toText(messages), reply: suggested, tone, sides_ok: ok, model: ai.model, prompt: PROMPT_VERSION,
    });

    let style = grow(row.style, messages, [suggested, ...recent.map((c) => c.reply)]);
    let note = '';
    if (style.fresh >= (style.text ? REFRESH : FIRST)) {
      try {
        const edits = recent.filter((c) => c.outcome === 'edited').slice(0, 5);
        const learned = await ai.style({ samples: style.samples, edits }, { signal: AbortSignal.timeout(TIMEOUT) });
        if (learned.text) {
          style = { ...style, text: learned.text, gender: learned.gender || style.gender || null, fresh: 0, at: new Date().toISOString() };
          note = ', styl obnovený';
        }
      } catch (e) {
        note = `, styl se nepovedl (${e.message})`; // zkusí se to znovu u dalšího chatu
      }
    }
    await phones.set(phone, { style });
    return `uložený přepis (${messages.length} zpráv, kdo co napsal ${ok === null ? 'neověřeno' : ok ? 'sedí' : 'NESEDÍ'})${note}, ${tokens}`;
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

  /** Zařadí chat ke zpracování a hned se vrátí. */
  function observe(job) {
    if (waiting >= QUEUE) { log('učení: je toho moc najednou, tenhle chat přeskakuju'); return; }
    waiting += 1;
    const work = (chains.get(job.phone) || Promise.resolve())
      .then(() => slot(() => learn(job)))
      .then((result) => log(`učení: ${result}`), (e) => log(`učení chyba: ${e.message}`))
      .finally(() => { waiting -= 1; if (chains.get(job.phone) === work) chains.delete(job.phone); });
    chains.set(job.phone, work);
  }

  /** Vypne učení a smaže všechno, co z něj je: přepisy i naučený styl. */
  async function forget(phone) {
    const wipe = async () => {
      await phones.set(phone, { style: null });
      await phones.chats.clear(phone);
    };
    await phones.set(phone, { learn: false, learn_at: null });
    await wipe();
    // kdyby se právě teď nějaký chat ukládal, smaže se hned po něm
    chains.get(phone)?.then(async () => { if (!(await isOn(phone))) await wipe(); }).catch((e) => log(`učení (mazání): ${e.message}`));
  }

  /** Jednou denně smaže přepisy starší než days dní. */
  function cleanup() {
    if (!(days > 0)) return;
    const run = () => phones.chats.purge(new Date(Date.now() - days * 86400e3).toISOString())
      .catch((e) => log(`učení (staré přepisy): ${e.message}`));
    setTimeout(run, 60e3).unref();
    setInterval(run, 86400e3).unref();
  }

  return { observe, forget, cleanup };
}
