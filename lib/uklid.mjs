// Lidé na /admin a úklid zkušebních zkratek.
// Než se blynkr začal dávat lidem, zkoušel se server naostro a zkoušky zůstaly v číslech jako lidi. Zkušební je zkratka,
// u které nikdy nebylo vidět žádné zařízení (to se ukládá od 23. 12. 2026 večer) a od 24. 12. ji nikdo nepoužil.
// Kdo blynkr používá teď, do úklidu se tedy nedostane, i kdyby měl učení vypnuté.
// Než se cokoli smaže, uloží se to do zálohy vedle snímků. Měsíc to jde vrátit, pak se záloha smaže sama.
import { headOf } from './learning.mjs';

export const SINCE = '2026-12-23T23:00:00.000Z'; // 24. 12. 2026 v Praze o půlnoci
const SHOWN = 60; // kolik lidí se na /admin vypíše
// čísla, která rostou s každou odpovědí: když se zkušební odpovědi odečtou, musí se zmenšit i ona, jinak by nevyšla rychlost ani cena
const WITH_REPLIES = /^(ms|mereni|nahrani|priprava|kb|stopky|cekani|telefon|cekalo|pamet|zaloha|podvod|pro_kamarada|orez_prekladu|dvojite_podrzeni|znovu|znovu_jinde)$|^(n|ms|v|t|ts|ts6|tx|cesta|uceni)_/;

export function createCleanup({ phones, pictures, tag, log, crowd = null }) {
  const dayOf = (t) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });
  const pays = (r) => Boolean(r.plus_until && new Date(r.plus_until) > new Date());
  const add = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };

  /** Totéž pro celý seznam, ale jen pár najednou, ať se databáze nezahltí. */
  async function each(list, fn, n = 8) {
    const out = [];
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => {
      while (next < list.length) { const i = next; next += 1; out[i] = await fn(list[i], i); }
    }));
    return out;
  }
  const again = async (fn) => { try { return await fn(); } catch { await new Promise((ok) => { setTimeout(ok, 400); }); return fn(); } };

  const look = (limit) => async (row) => {
    const chats = await again(() => phones.chats.recent(row.id, limit));
    return { row, chats, device: chats.map((c) => headOf(c.chat).device).find(Boolean) || null };
  };
  /** Všichni, kdo od 24. 12. neodpověděli: zkušební a ti, u kterých je vidět zařízení nebo předplatné. */
  async function older() {
    const all = await each(await phones.list({ before: SINCE }), look(1000));
    const test = all.filter((x) => !x.device && !pays(x.row));
    return { test, rest: all.filter((x) => !test.includes(x)) };
  }

  /** Co se má u kterého dne přičíst (záporná čísla), aby v přehledu nezůstaly odpovědi těchhle zkratek. */
  async function changes(gone, stay) {
    const minus = {};
    for (const { row, chats } of gone) {
      let left = row.replies;
      for (const c of chats) if (left > 0) { add(minus, dayOf(c.created_at)); left -= 1; }
      if (left > 0) add(minus, dayOf(row.created_at), left);
    }
    // pod počet uložených konverzací skutečných lidí se den nikdy nedostane
    const real = {};
    await each(stay, async (row) => { for (const c of await again(() => phones.chats.ids(row.id))) add(real, dayOf(c.created_at)); });
    const today = dayOf(Date.now());
    const days = Object.keys(minus).filter((d) => d < today).sort();
    if (!days.length) return [];
    const back = Math.ceil((Date.now() - new Date(`${days[0]}T00:00:00Z`)) / 86400e3) + 2;
    const counted = {};
    for (const { d, k, n } of (await again(() => phones.stats.summary(back, 1))).dny) (counted[d] ||= {})[k] = Number(n);
    return days.flatMap((den) => {
      const now = counted[den]?.odpoved || 0;
      const then = Math.max(Math.min(now, real[den] || 0), now - minus[den]);
      if (then >= now) return [];
      const zmena = { odpoved: then - now };
      for (const [k, n] of Object.entries(counted[den])) if (WITH_REPLIES.test(k)) { const x = Math.round((n * then) / now) - n; if (x) zmena[k] = x; }
      return [{ den, zmena }];
    });
  }

  let busy = Promise.resolve();
  const alone = (fn) => { const work = busy.then(fn); busy = work.catch(() => {}); return work; }; // dvojí klepnutí nic neudělá dvakrát

  return {
    /** Kdo blynkr používá, kolik je v číslech zkušebních zkratek a jestli jde poslední úklid vrátit. */
    async overview() {
      const [now, old, names] = await Promise.all([phones.list({ after: SINCE, limit: SHOWN }).then((l) => each(l, look(30))), older(), pictures.backup.list()]);
      const last = names.length ? await pictures.backup.open(names.at(-1)) : null;
      const day = (l, f) => l.map((x) => dayOf(f(x.row))).sort();
      return {
        people: [...now, ...old.rest].map(({ row, chats, device }) => ({ person: tag(row.id), id: chats[0]?.id || null, name: pictures.who(row.id), device, kind: crowd?.typeOf(row.id) || '', replies: row.replies, last: row.last_used_at, since: row.created_at, pays: pays(row) }))
          .sort((a, b) => String(b.last).localeCompare(String(a.last))),
        test: { n: old.test.length, replies: old.test.reduce((s, x) => s + x.row.replies, 0), from: day(old.test, (r) => r.created_at)[0] || null, to: day(old.test, (r) => r.last_used_at).at(-1) || null },
        done: last && !last.vraceno ? { name: names.at(-1), at: last.kdy, n: last.telefony.length } : null,
      };
    },

    /** Uklidí zkušební zkratky. count = kolik jich člověk viděl, když to potvrdil; když to mezitím nesedí, nic se nestane. */
    clean: (count) => alone(async () => {
      const { test, rest } = await older();
      if (!test.length || test.length !== count) return { changed: true, n: test.length };
      const stay = [...rest.map((x) => x.row), ...await phones.list({ after: SINCE })];
      const ids = new Set(test.map((x) => x.row.id));
      const name = `uklid-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}`;
      const file = (part, cisla) => ({
        kdy: new Date().toISOString(), telefony: part.map((x) => x.row), chaty: part.flatMap((x) => x.chats),
        pozvani: stay.filter((r) => ids.has(r.invited_by)).map((r) => [r.id, r.invited_by]), cisla,
      });
      // nejdřív záloha a kontrola, že je celá
      const all = file(test, []);
      await again(() => pictures.backup.save(name, all));
      const saved = await again(() => pictures.backup.open(name));
      if (saved?.telefony?.length !== test.length || saved.chaty.length !== all.chaty.length) throw new Error('úklid: záloha se neuložila celá, nic se nesmazalo');

      const gone = [];
      const failed = [];
      await each(test, async (x) => { try { await again(() => phones.remove(x.row.id)); crowd?.drop(x.row.id); gone.push(x); } catch (e) { failed.push(e.message); } });
      const shots = gone.flatMap((x) => x.chats).filter((c) => pictures.may(c));
      if (shots.length) await pictures.drop(shots).catch((e) => log(`úklid (snímky): ${e.message}`));
      const cisla = await changes(gone, stay);
      await again(() => pictures.backup.save(name, file(gone, cisla)));
      for (const { den, zmena } of cisla) await again(() => phones.stats.add(den, zmena));
      const replies = gone.reduce((s, x) => s + x.row.replies, 0);
      log(`přehled: uklizeno ${gone.length} zkušebních zkratek a ${replies} odpovědí, záloha ${name}${failed.length ? `, nepovedlo se ${failed.length} (${failed[0]})` : ''}`);
      return { n: gone.length, replies, failed: failed.length, name };
    }),

    /** Vrátí úklid zpátky ze zálohy. Snímky obrazovky se nevracejí, texty a čísla ano. */
    restore: (name) => alone(async () => {
      if (!/^uklid-[\dT-]+$/.test(String(name))) return null;
      const f = await pictures.backup.open(name);
      if (!f || f.vraceno) return null;
      // kdo koho pozval, až když jsou zpátky oba
      await each(f.telefony, ({ id, invited_by: _, ...fields }) => again(() => phones.set(id, fields)));
      await each([...f.telefony.filter((r) => r.invited_by).map((r) => [r.id, r.invited_by]), ...(f.pozvani || [])], ([id, host]) => again(() => phones.set(id, { invited_by: host })));
      await each(f.telefony, async ({ id: phone }) => {
        for (const { id: _, ...row } of f.chaty.filter((c) => c.phone === phone).sort((a, b) => a.id - b.id)) await again(() => phones.chats.add(row));
      });
      for (const { den, zmena } of f.cisla) await again(() => phones.stats.add(den, Object.fromEntries(Object.entries(zmena).map(([k, n]) => [k, -n]))));
      await pictures.backup.save(name, { ...f, vraceno: new Date().toISOString() });
      log(`přehled: úklid ${name} je vrácený`);
      return { n: f.telefony.length };
    }),
  };
}
