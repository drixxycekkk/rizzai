// Co si server pamatuje o každé zkratce: odpovědi zdarma, předplatné, nastavení, naučený styl a přepisy chatů.
// Naostro v Supabase (tabulky codepsat_phones a codepsat_chats, viz supabase/schema.sql),
// bez Supabase v souborech data/phones.json a data/chats.json.
// Soubory stačí na zkoušku. Na Railway se při každém nasazení smažou, takže tam patří Supabase.
import fs from 'node:fs/promises';
import path from 'node:path';

const clean = (v) => String(v ?? '').trim().replace(/^(['"])(.*)\1$/, '$2');

/** Adresa a tajný klíč Supabase, nebo null. */
export function supabaseAccess() {
  const url = clean(process.env.SUPABASE_URL).replace(/\/+$/, '');
  const key = clean(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY);
  return /^https?:\/\/\S+$/.test(url) && key ? { url, key } : null;
}

export async function createPhones({ dataDir }) {
  const access = supabaseAccess();
  return access ? supabaseStore(access.url, access.key) : fileStore(dataDir);
}

// ---------- Supabase (přes jeho REST API, bez knihovny) ----------
function supabaseStore(base, key) {
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  // starší klíč service_role je JWT a patří i do Authorization; nový sb_secret_… stačí v apikey
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;

  async function call(method, route, body, extra = {}) {
    const res = await fetch(`${base}/rest/v1/${route}`, {
      method,
      headers: { ...headers, ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Supabase ${res.status}: ${text.slice(0, 200)}`);
    if (extra.Prefer === 'count=exact') return Number(String(res.headers.get('content-range')).split('/')[1]) || 0; // „0-0/57“
    return text ? JSON.parse(text) : null;
  }

  let lacking = false; // databázi chybí nové sloupce
  const upsert = (phone, fields) => call('POST', 'codepsat_phones?on_conflict=id', { id: phone, ...fields }, { Prefer: 'resolution=merge-duplicates,return=minimal' });

  return {
    kind: 'supabase',
    /**
     * Odečte jednu odpověď. Vrací { ok, plus, left, tone, learn, style }: ok = smí odpovědět, left = kolik zdarma zbývá.
     * Když learn chybí, databáze je starší a přepisy ukládat neumí (stačí znovu spustit supabase/schema.sql).
     */
    take: (phone, free) => call('POST', 'rpc/codepsat_take', { p_id: phone, p_free: free }),
    /** Vrátí odpověď, která se nepovedla. */
    refund: (phone, plus) => call('POST', 'rpc/codepsat_refund', { p_id: phone, p_plus: plus }),
    /** Celý řádek zkratky pro stránku nastavení, nebo null. (select=* ať nespadne, když ve starší tabulce chybí sloupec) */
    get: async (phone) => (await call('GET', `codepsat_phones?id=eq.${phone}&select=*`))?.[0] || null,
    /** Zapíše údaje jedné zkratky (třeba tón). Když řádek ještě není, založí ho. */
    set: upsert,
    /** Zkratky, které už dostaly odpověď, od naposledy použité. before a after = kdy byly použité naposledy. */
    list: ({ before, after, limit = 1000 }) => call('GET', `codepsat_phones?replies=gt.0${after ? `&last_used_at=gt.${encodeURIComponent(after)}` : ''}${before ? `&last_used_at=lt.${encodeURIComponent(before)}` : ''}&select=*&order=last_used_at.desc&limit=${limit}`),
    /** Co komu vychází (lib/podobni.mjs), od naposledy použitých. Jen ta tabulka, ne celý řádek. */
    async tables(most = 3000) {
      const out = [];
      for (;;) {
        const part = await call('GET', `codepsat_phones?replies=gt.0&select=id,vychazi:style->vychazi&order=last_used_at.desc.nullslast,id&limit=1000&offset=${out.length}`);
        out.push(...part);
        if (part.length < 1000 || out.length >= most) return out.filter((r) => r.vychazi);
      }
    },
    /** Smaže zkratku i s jejími konverzacemi. */
    remove: (phone) => call('DELETE', `codepsat_phones?id=eq.${phone}`, undefined, { Prefer: 'return=minimal' }),
    /** Zapíše stav předplatného: podle otisku zkratky, nebo podle ID předplatného ve Stripu. */
    setPlan: (match, fields) => (match.phone
      ? upsert(match.phone, fields)
      : call('PATCH', `codepsat_phones?stripe_subscription=eq.${encodeURIComponent(match.subscription)}`, fields, { Prefer: 'return=minimal' })),
    /** Pozvánky (lib/invites.mjs). */
    invites: {
      ready: async () => { await call('GET', 'codepsat_phones?select=invited_by,invite_paid&limit=1'); return true; },
      claim: (phone, prefix, bonus) => call('POST', 'rpc/codepsat_claim', { p_id: phone, p_code: prefix, p_bonus: bonus }),
      settle: (phone, after, bonus, max) => call('POST', 'rpc/codepsat_settle', { p_id: phone, p_after: after, p_bonus: bonus, p_max: max }),
    },
    /** Čísla pro přehled (lib/stats.mjs). */
    stats: {
      add: (day, counts) => call('POST', 'rpc/codepsat_count', { p_day: day, p_counts: counts }),
      summary: (days, free) => call('POST', 'rpc/codepsat_souhrn', { p_days: days, p_free: free }),
    },
    /** Přepisy chatů (lib/learning.mjs). */
    chats: {
      /** Sloupce whom a info starší databáze nemá (chybí nové supabase/schema.sql): uloží se bez nich, učení kvůli tomu nesmí přestat. Vrací { id, created_at }. */
      async add(row) {
        const rest = { ...row };
        for (;;) {
          try { return (await call('POST', 'codepsat_chats?select=id,created_at', rest, { Prefer: 'return=representation' }))[0]; } catch (e) {
            const lacks = ['whom', 'info'].find((c) => c in rest && new RegExp(`['"]${c}['"]`).test(e.message.replace(/\\"/g, '"')));
            if (!lacks) throw e;
            lacking = true;
            delete rest[lacks];
          }
        }
      },
      /** Zahazuje se část údajů, protože databáze ještě nemá nové sloupce? */
      old: () => lacking,
      /** Čí je jedna konverzace a kdy vznikla. */
      one: async (id) => (await call('GET', `codepsat_chats?id=eq.${id}&select=id,phone,created_at&limit=1`))?.[0] || null,
      /** Čísla a data všech konverzací jedné zkratky (Supabase jich najednou vydá nejvýš tisíc). */
      async ids(phone) {
        const out = [];
        for (;;) {
          const part = await call('GET', `codepsat_chats?phone=eq.${phone}&id=gt.${out.at(-1)?.id || 0}&select=id,created_at&order=id.asc&limit=1000`);
          if (!part?.length) return out;
          out.push(...part);
        }
      },
      /** Konverzace pro /admin (lib/data.mjs). */
      page: (filter, before, limit) => call('POST', 'rpc/codepsat_data', { p_filter: filter, p_before: before, p_limit: limit }),
      remove: (id) => call('DELETE', `codepsat_chats?id=eq.${id}`, undefined, { Prefer: 'return=minimal' }),
      /** Poslední přepisy jedné zkratky, od nejnovějšího. */
      recent: (phone, limit) => call('GET', `codepsat_chats?phone=eq.${phone}&select=*&order=created_at.desc,id.desc&limit=${limit}`),
      update: (id, fields) => call('PATCH', `codepsat_chats?id=eq.${id}`, fields, { Prefer: 'return=minimal' }),
      count: (phone) => call('GET', `codepsat_chats?phone=eq.${phone}&select=id&limit=1`, undefined, { Prefer: 'count=exact' }),
      clear: (phone) => call('DELETE', `codepsat_chats?phone=eq.${phone}`, undefined, { Prefer: 'return=minimal' }),
      /** Smaže přepisy starší než dané datum. */
      purge: (before) => call('DELETE', `codepsat_chats?created_at=lt.${encodeURIComponent(before)}`, undefined, { Prefer: 'return=minimal' }),
    },
  };
}

// ---------- Soubory (zkoušení bez Supabase) ----------
/** JSON v souboru. Změny jdou jedna po druhé. */
function jsonFile(file, empty) {
  let data = null;
  let queue = Promise.resolve();
  async function load() {
    if (!data) {
      try { data = JSON.parse(await fs.readFile(file, 'utf8')); } catch { data = empty; }
    }
    return data;
  }
  async function save() {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(data, null, 1));
  }
  const locked = (fn) => (queue = queue.then(fn, fn));
  return {
    read: (fn) => locked(async () => fn(await load())),
    change: (fn) => locked(async () => { const out = fn(await load()); await save(); return out; }),
  };
}

function fileStore(dir) {
  const phones = jsonFile(path.join(dir, 'phones.json'), {});
  const chats = jsonFile(path.join(dir, 'chats.json'), []);
  const daily = jsonFile(path.join(dir, 'dny.json'), {});
  const row = (d, id) => (d[id] ||= {
    created_at: new Date().toISOString(), last_used_at: null, free_used: 0, replies: 0,
    stripe_customer: null, stripe_subscription: null, sub_status: null, plus_until: null,
    tone: null, learn: null, learn_at: null, style: null, about: null,
  });

  return {
    kind: 'file',
    take: (phone, free) => phones.change((d) => {
      const r = row(d, phone);
      r.last_used_at = new Date().toISOString();
      const settings = { tone: r.tone ?? null, learn: r.learn ?? null, style: r.style ?? null, about: r.about ?? null };
      if (r.plus_until && new Date(r.plus_until) > new Date()) {
        r.replies += 1;
        return { ok: true, plus: true, left: null, ...settings };
      }
      if (r.free_used >= free) return { ok: false, plus: false, left: 0, ...settings };
      r.free_used += 1;
      r.replies += 1;
      return { ok: true, plus: false, left: free - r.free_used, ...settings };
    }),
    get: (phone) => phones.read((d) => (d[phone] ? { id: phone, learn: null, style: null, ...d[phone] } : null)),
    set: (phone, fields) => phones.change((d) => { Object.assign(row(d, phone), fields); }),
    list: ({ before, after, limit = 1000 }) => phones.read((d) => structuredClone(Object.entries(d).map(([id, r]) => ({ id, ...r }))
      .filter((r) => r.replies > 0 && r.last_used_at && (!before || r.last_used_at < before) && (!after || r.last_used_at > after))
      .sort((a, b) => (a.last_used_at < b.last_used_at ? 1 : -1)).slice(0, limit))),
    tables: async () => (await phones.read((d) => structuredClone(Object.entries(d).map(([id, r]) => ({ id, at: r.last_used_at, vychazi: r.style?.vychazi })))))
      .filter((r) => r.vychazi).sort((a, b) => String(b.at).localeCompare(String(a.at))),
    remove: async (phone) => {
      await phones.change((d) => { delete d[phone]; for (const r of Object.values(d)) if (r.invited_by === phone) r.invited_by = null; });
      await chats.change((list) => { list.splice(0, list.length, ...list.filter((c) => c.phone !== phone)); });
    },
    refund: (phone, plus) => phones.change((d) => {
      const r = d[phone];
      if (!r) return;
      if (!plus) r.free_used -= 1; // pod nulou jsou odpovědi navíc za pozvánky
      r.replies = Math.max(0, r.replies - 1);
    }),
    invites: {
      ready: async () => true,
      claim: (phone, prefix, bonus) => phones.change((d) => {
        const r = d[phone];
        const host = Object.keys(d).find((id) => id.startsWith(prefix) && id !== phone);
        if (!r || !host || r.invited_by || r.stripe_subscription || Date.now() - new Date(r.created_at) > 30 * 86400e3 || r.created_at <= d[host].created_at) return false;
        r.invited_by = host;
        r.free_used -= bonus;
        return true;
      }),
      settle: (phone, after, bonus, max) => phones.change((d) => {
        const mine = Object.values(d).filter((r) => r.invited_by === phone);
        const before = mine.filter((r) => r.invite_paid).length;
        const now = mine.filter((r) => !r.invite_paid && r.replies >= after).slice(0, Math.max(0, max - before));
        for (const r of now) r.invite_paid = true;
        if (now.length) d[phone].free_used -= now.length * bonus;
        return { added: now.length, done: before + now.length, waiting: mine.length - before - now.length };
      }),
    },
    stats: {
      add: (day, counts) => daily.change((d) => { const x = (d[day] ||= {}); for (const [k, n] of Object.entries(counts)) x[k] = (x[k] || 0) + n; }),
      summary: async (days, free) => {
        const dayOf = (t) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });
        const from = dayOf(Date.now() - (days - 1) * 86400e3);
        const count = (list, f) => list.filter(f).length;
        const counted = await daily.read((d) => structuredClone(d));
        const people = await phones.read((d) => structuredClone(Object.values(d)));
        const written = await chats.read((list) => list.filter((c) => dayOf(c.created_at) >= from).map((c) => c.outcome));
        const used = people.filter((r) => r.replies > 0);
        const fresh = used.filter((r) => dayOf(r.created_at) >= from);
        const pays = (r) => Boolean(r.plus_until && new Date(r.plus_until) > new Date());
        const since = (r, n) => r.last_used_at && Date.now() - new Date(r.last_used_at) < n * 86400e3;
        const older = used.filter((r) => { const age = Date.now() - new Date(r.created_at); return age >= 14 * 86400e3 && age < 90 * 86400e3; });
        const news = {};
        for (const r of fresh) { const k = dayOf(r.created_at); news[k] = (news[k] || 0) + 1; }
        return {
          od: Object.keys(counted).sort()[0] || null,
          dny: Object.entries(counted).filter(([d]) => d >= from).flatMap(([d, x]) => Object.entries(x).map(([k, n]) => ({ d, k, n }))),
          nove: Object.entries(news).map(([d, n]) => ({ d, n })),
          lide: { celkem: used.length, aktivni: count(used, (r) => since(r, 7)), plati: count(people, pays), dluh: count(people, (r) => pays(r) && r.sub_status === 'past_due') },
          cesta: { prvni: fresh.length, dosly: count(fresh, (r) => r.free_used >= free), plati: count(fresh, pays) },
          vraci: { z: older.length, zpet: count(older, (r) => r.last_used_at && new Date(r.last_used_at) - new Date(r.created_at) >= 7 * 86400e3) },
          navrhy: { sent: count(written, (o) => o === 'sent'), edited: count(written, (o) => o === 'edited'), own: count(written, (o) => o === 'own'), again: count(written, (o) => o === 'again') },
          pozvanky: { prislo: count(people, (r) => r.invited_by), odmeneno: count(people, (r) => r.invite_paid) },
        };
      },
    },
    setPlan: (match, fields) => phones.change((d) => {
      if (match.phone) Object.assign(row(d, match.phone), fields);
      else for (const r of Object.values(d)) if (r.stripe_subscription === match.subscription) Object.assign(r, fields);
    }),
    chats: {
      add: (c) => chats.change((list) => {
        const made = { id: (list.at(-1)?.id || 0) + 1, created_at: new Date().toISOString(), sent: null, outcome: null, ...c };
        list.push(made);
        return { id: made.id, created_at: made.created_at };
      }),
      one: (id) => chats.read((list) => { const c = list.find((x) => x.id === id); return c ? { id, phone: c.phone, created_at: c.created_at } : null; }),
      ids: (phone) => chats.read((list) => list.filter((c) => c.phone === phone).map(({ id, created_at }) => ({ id, created_at }))),
      recent: (phone, limit) => chats.read((list) => list.filter((c) => c.phone === phone).slice(-limit).reverse().map((c) => ({ ...c }))),
      update: (id, fields) => chats.change((list) => { Object.assign(list.find((c) => c.id === id) || {}, fields); }),
      count: (phone) => chats.read((list) => list.filter((c) => c.phone === phone).length),
      clear: (phone) => chats.change((list) => { list.splice(0, list.length, ...list.filter((c) => c.phone !== phone)); }),
      page: (f, before, limit) => chats.read((list) => {
        const has = (c) => [c.chat, c.reply, c.sent].filter(Boolean).join('\n').toLowerCase().includes(f.q.toLowerCase());
        const hit = list.filter((c) => (!f.whom || (c.whom || 'nejasne') === f.whom) && (!f.outcome || (c.outcome || 'nevime') === f.outcome) && (!f.app || c.app === f.app) && (!f.q || has(c)));
        return structuredClone({
          celkem: list.length,
          lidi: new Set(list.map((c) => c.phone)).size,
          od: list[0]?.created_at || null,
          nalezeno: hit.length,
          appky: [...new Set(list.map((c) => c.app).filter(Boolean))],
          radky: hit.filter((c) => !before || c.id < before).sort((a, b) => b.id - a.id).slice(0, limit),
        });
      }),
      remove: (id) => chats.change((list) => { const i = list.findIndex((c) => c.id === id); if (i >= 0) list.splice(i, 1); }),
      purge: (before) => chats.change((list) => { list.splice(0, list.length, ...list.filter((c) => c.created_at >= before)); }),
    },
  };
}
