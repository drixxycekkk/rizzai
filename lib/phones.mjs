// Kolik odpovědí zdarma už zkratka použila a do kdy má předplatné.
// Naostro v Supabase (tabulka codepsat_phones, viz supabase/schema.sql), bez Supabase v souboru data/phones.json.
// Soubor stačí na zkoušku. Na Railway se při každém nasazení smaže, takže tam patří Supabase.
import fs from 'node:fs/promises';
import path from 'node:path';

const clean = (v) => String(v ?? '').trim().replace(/^(['"])(.*)\1$/, '$2');

export async function createPhones({ dataDir }) {
  const url = clean(process.env.SUPABASE_URL).replace(/\/+$/, '');
  const key = clean(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY);
  if (/^https?:\/\/\S+$/.test(url) && key) return supabaseStore(url, key);
  return fileStore(path.join(dataDir, 'phones.json'));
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
    return text ? JSON.parse(text) : null;
  }

  const upsert = (phone, fields) => call('POST', 'codepsat_phones?on_conflict=id', { id: phone, ...fields }, { Prefer: 'resolution=merge-duplicates,return=minimal' });

  return {
    kind: 'supabase',
    /** Odečte jednu odpověď. Vrací { ok, plus, left, tone }: ok = smí odpovědět, left = kolik zdarma zbývá. */
    take: (phone, free) => call('POST', 'rpc/codepsat_take', { p_id: phone, p_free: free }),
    /** Vrátí odpověď, která se nepovedla. */
    refund: (phone, plus) => call('POST', 'rpc/codepsat_refund', { p_id: phone, p_plus: plus }),
    /** Celý řádek zkratky pro stránku účtu, nebo null. (select=* ať nespadne, když ve starší tabulce chybí sloupec) */
    get: async (phone) => (await call('GET', `codepsat_phones?id=eq.${phone}&select=*`))?.[0] || null,
    /** Zapíše údaje jedné zkratky (třeba tón). Když řádek ještě není, založí ho. */
    set: upsert,
    /** Zapíše stav předplatného: podle otisku zkratky, nebo podle ID předplatného ve Stripu. */
    setPlan: (match, fields) => (match.phone
      ? upsert(match.phone, fields)
      : call('PATCH', `codepsat_phones?stripe_subscription=eq.${encodeURIComponent(match.subscription)}`, fields, { Prefer: 'return=minimal' })),
  };
}

// ---------- Soubor (zkoušení bez Supabase) ----------
function fileStore(file) {
  let data = null;
  let queue = Promise.resolve();
  const locked = (fn) => (queue = queue.then(fn, fn)); // jedna změna po druhé
  async function load() {
    if (!data) {
      try { data = JSON.parse(await fs.readFile(file, 'utf8')); } catch { data = {}; }
    }
    return data;
  }
  async function save() {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(data, null, 1));
  }
  const row = (d, id) => (d[id] ||= {
    created_at: new Date().toISOString(), last_used_at: null, free_used: 0, replies: 0,
    stripe_customer: null, stripe_subscription: null, sub_status: null, plus_until: null, tone: null,
  });

  return {
    kind: 'file',
    take: (phone, free) => locked(async () => {
      const r = row(await load(), phone);
      r.last_used_at = new Date().toISOString();
      let out;
      if (r.plus_until && new Date(r.plus_until) > new Date()) {
        r.replies += 1;
        out = { ok: true, plus: true, left: null };
      } else if (r.free_used >= free) {
        out = { ok: false, plus: false, left: 0 };
      } else {
        r.free_used += 1;
        r.replies += 1;
        out = { ok: true, plus: false, left: free - r.free_used };
      }
      await save();
      return { ...out, tone: r.tone ?? null };
    }),
    get: (phone) => locked(async () => {
      const r = (await load())[phone];
      return r ? { id: phone, ...r } : null;
    }),
    set: (phone, fields) => locked(async () => {
      Object.assign(row(await load(), phone), fields);
      await save();
    }),
    refund: (phone, plus) => locked(async () => {
      const r = (await load())[phone];
      if (!r) return;
      if (!plus) r.free_used = Math.max(0, r.free_used - 1);
      r.replies = Math.max(0, r.replies - 1);
      await save();
    }),
    setPlan: (match, fields) => locked(async () => {
      const d = await load();
      if (match.phone) Object.assign(row(d, match.phone), fields);
      else for (const r of Object.values(d)) if (r.stripe_subscription === match.subscription) Object.assign(r, fields);
      await save();
    }),
  };
}
