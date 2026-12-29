// Snímky obrazovky k uloženým konverzacím a jména, která majitel na /admin dal telefonům.
// Vedle nich leží i zálohy úklidu (lib/uklid.mjs).
// Naostro v uzavřeném úložišti Supabase (složku si server založí sám), bez Supabase ve složce data/snimky.
// Cesta je den a číslo konverzace, třeba 2026-12-23/415: podle dne se pozná, co je staré a co smazat, když dojde místo.
import fs from 'node:fs/promises';
import path from 'node:path';
import { imageType } from './image.mjs';
import { supabaseAccess } from './phones.mjs';

const BUCKET = 'snimky';
const NAMES = 'jmena.json'; // otisk zkratky → jméno člověka
const BACKUPS = 'zaloha'; // složka se zálohami úklidu; do místa na snímky se nepočítají a nemažou se kvůli němu
const BACKUP_DAYS = 30;
// Supabase dává zdarma 1 GB souborů a za překročení může omezit celý projekt, tedy i odpovědi. Radši se smažou nejstarší snímky.
const LIMIT = (Number(process.env.CODEPSAT_SNIMKY_MB) || 800) * 1e6;

// ---------- kam se ukládá ----------
/** Supabase Storage přes jeho REST API, bez knihovny. */
function storage({ url, key }) {
  let bearer = key.startsWith('eyJ'); // starší klíč patří i do Authorization; nový stačí v apikey, a kdyby ne, pošle se i tam
  async function call(method, route, { body, type, headers } = {}) {
    for (;;) {
      const both = bearer; // jiný dotaz to mezitím mohl přepnout
      const res = await fetch(`${url}/storage/v1/${route}`, {
        method,
        body,
        headers: { apikey: key, ...(both ? { Authorization: `Bearer ${key}` } : {}), ...(type ? { 'Content-Type': type } : {}), ...headers },
        signal: AbortSignal.timeout(20000),
      });
      if (res.ok) return res;
      const why = await res.text();
      if (!both && /authoriz|jwt|jws/i.test(why)) { bearer = true; continue; }
      throw Object.assign(new Error(`úložiště Supabase ${res.status}: ${why.slice(0, 160)}`), { missing: /not[ _]?found/i.test(why) });
    }
  }
  const json = (data) => ({ body: JSON.stringify(data), type: 'application/json' });
  const upload = (name, bytes, type) => call('POST', `object/${BUCKET}/${name}`, { body: bytes, type, headers: { 'x-upsert': 'true' } });
  const nothing = (e) => { if (!e.missing) throw e; return null; };
  return {
    async put(name, bytes, type) {
      try { await upload(name, bytes, type); } catch (e) {
        nothing(e);
        // poprvé: založí se uzavřená složka, z webu do ní nikdo nemůže, jen server
        await call('POST', 'bucket', json({ id: BUCKET, name: BUCKET, public: false })).catch((x) => { if (!/exist|duplicate/i.test(x.message)) throw x; });
        await upload(name, bytes, type);
      }
    },
    get: (name) => call('GET', `object/${BUCKET}/${name}`).then(async (r) => Buffer.from(await r.arrayBuffer()), nothing),
    async list(dir) {
      const out = [];
      for (;;) {
        const part = await call('POST', `object/list/${BUCKET}`, json({ prefix: dir, limit: 1000, offset: out.length, sortBy: { column: 'name', order: 'asc' } })).then((r) => r.json(), nothing);
        if (!part?.length) return out;
        out.push(...part.map((x) => ({ name: dir ? `${dir}/${x.name}` : x.name, size: Number(x.metadata?.size) || 0, dir: !x.id })));
      }
    },
    async remove(names) {
      for (let k = 0; k < names.length; k += 100) await call('DELETE', `object/${BUCKET}`, json({ prefixes: names.slice(k, k + 100) })).catch(nothing);
    },
  };
}

/** Totéž v obyčejné složce, na zkoušení bez Supabase. */
function folder(root) {
  const at = (name) => path.join(root, name);
  const nothing = (e) => { if (e.code !== 'ENOENT') throw e; return null; };
  return {
    async put(name, bytes) { await fs.mkdir(path.dirname(at(name)), { recursive: true }); await fs.writeFile(at(name), bytes); },
    get: (name) => fs.readFile(at(name)).catch(nothing),
    list: async (dir) => Promise.all((await fs.readdir(at(dir)).catch(nothing) || []).map(async (n) => {
      const name = dir ? `${dir}/${n}` : n;
      const s = await fs.stat(at(name));
      return { name, size: s.size, dir: s.isDirectory() };
    })),
    remove: (names) => Promise.all(names.map((n) => fs.rm(at(n), { force: true }))),
  };
}

// ---------- snímky a jména ----------
export function createPictures({ dataDir, log, limit = LIMIT }) {
  const access = supabaseAccess();
  const store = access ? storage(access) : folder(path.join(dataDir, 'snimky'));
  const dayOf = (date) => new Date(date).toISOString().slice(0, 10);
  const fileOf = (row) => `${dayOf(row.created_at)}/${row.id}`;
  const newest = (all) => (all[0] ? all[0].name.slice(0, 10) : null);
  let names = {};
  let size = null; // kolik místa snímky zabírají (null = ještě se to neví)
  let first = null; // ze kterého dne je nejstarší snímek
  let trouble = null; // proč se poslední snímek nepovedlo uložit, ať je to vidět na /admin

  /** Všechny snímky od nejstaršího. Zároveň přeměří, kolik zabírají. */
  async function survey() {
    const days = (await store.list('')).filter((x) => x.dir && /^\d{4}-\d\d-\d\d$/.test(x.name)).map((x) => x.name).sort();
    const all = [];
    for (const day of days) all.push(...(await store.list(day)).sort((a, b) => a.name.length - b.name.length || (a.name < b.name ? -1 : 1)));
    size = all.reduce((n, f) => n + f.size, 0);
    first = newest(all);
    return all;
  }

  /** Smaže snímky od nejstaršího, dokud platí drop(snímek). Texty konverzací zůstávají. */
  async function trim(drop) {
    const all = await survey();
    const gone = [];
    while (all.length && drop(all[0])) { const f = all.shift(); size -= f.size; gone.push(f.name); }
    if (gone.length) await store.remove(gone);
    first = newest(all);
    return gone.length;
  }
  let freeing = null;
  const makeRoom = () => (freeing ||= trim(() => size > limit * 0.9)
    .then((n) => log(`snímky: došlo místo, smazáno ${n} nejstarších`))
    .finally(() => { freeing = null; }));

  let loading = null;
  const load = () => (loading ||= store.get(NAMES).then((b) => { names = b ? JSON.parse(b.toString('utf8')) : {}; }).catch((e) => { loading = null; throw e; }));
  (function start(wait) {
    Promise.all([load(), survey()]).catch((e) => { log(`snímky: ${e.message}`); setTimeout(start, wait, Math.min(wait * 2, 3600e3)).unref(); });
  }(60e3));

  /** Zálohy úklidu: uklid-2026-12-27T09-12-03. Smazat je jde jen časem (purge). */
  const backup = {
    save: (name, data) => store.put(`${BACKUPS}/${name}.json`, Buffer.from(JSON.stringify(data)), 'application/json'),
    open: async (name) => { const b = await store.get(`${BACKUPS}/${name}.json`); return b && JSON.parse(b.toString('utf8')); },
    list: async () => (await store.list(BACKUPS)).map((f) => f.name.match(/\/(uklid-[\dT-]+)\.json$/)?.[1]).filter(Boolean).sort(),
  };

  let queue = Promise.resolve();
  return {
    /** Jak se jmenuje člověk, kterému telefon patří, když ho majitel pojmenoval. */
    who: (phone) => (Object.hasOwn(names, phone) ? names[phone] : null),
    /** Pojmenuje telefon; prázdné jméno ho zase smaže. Když se to neuloží, platí dál to staré. */
    name(phone, name) {
      const work = queue.then(async () => {
        await load();
        if (!name && !Object.hasOwn(names, phone)) return;
        const { [phone]: before, ...next } = names;
        if (name) next[phone] = name;
        await store.put(NAMES, Buffer.from(JSON.stringify(next, null, 1)), 'application/json');
        names = next;
      });
      queue = work.catch(() => {});
      return work;
    },
    trouble: () => trouble,
    /** Může k téhle konverzaci být snímek? Starší než první uložený ho mít nemůže. */
    may: (row) => first !== null && dayOf(row.created_at) >= first,
    /** Uloží snímek ke konverzaci { id, created_at }. */
    async save(row, { type, data }) {
      try {
        const bytes = Buffer.from(data, 'base64');
        if (size === null) await survey();
        if (size + bytes.length > limit) await makeRoom();
        await store.put(fileOf(row), bytes, type);
        size += bytes.length;
        first ||= dayOf(row.created_at);
        trouble = null;
      } catch (e) { trouble = e.message; throw e; }
    },
    /** Snímek ke konverzaci: { type, bytes }, nebo null. */
    async open(row) {
      const bytes = await store.get(fileOf(row));
      return bytes && { type: imageType(bytes) || 'application/octet-stream', bytes };
    },
    /** Smaže snímky k těmhle konverzacím. */
    drop: (rows) => store.remove(rows.map(fileOf)),
    backup,
    files: { put: store.put, get: store.get, list: store.list, remove: store.remove }, // hry ze stránky /ty (lib/ty.mjs), složka hra
    /** Smaže snímky starší než dané datum a zálohy starší než měsíc. */
    async purge(before) {
      const old = (await backup.list()).filter((name) => name.slice(6, 16) < dayOf(Date.now() - BACKUP_DAYS * 86400e3));
      if (old.length) await store.remove(old.map((name) => `${BACKUPS}/${name}.json`));
      return trim((f) => f.name.slice(0, 10) < dayOf(before));
    },
  };
}
