// Napodobenina Supabase REST API nad skutečným Postgresem (PGlite) se skutečným schema.sql. Dotazy běží v roli service_role.
import http from 'node:http';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

export async function database(...files) {
  const db = new PGlite();
  await db.exec('create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;');
  // Supabase dává nové tabulky ve schématu public automaticky i rolím anon a authenticated
  await db.exec('alter default privileges in schema public grant all on tables to anon, authenticated, service_role; alter default privileges in schema public grant execute on functions to anon, authenticated, service_role; grant usage on schema public to anon, authenticated, service_role;');
  for (const f of files) await db.exec(fs.readFileSync(f, 'utf8'));
  return db;
}

const ident = (s) => { if (!/^[a-z_]+$/.test(s)) throw new Error(`divný název ${s}`); return `"${s}"`; };
const readBody = (req) => new Promise((r) => { const b = []; req.on('data', (c) => b.push(c)); req.on('end', () => r(Buffer.concat(b))); });

/** Zkouška výpadku: wait = za kolik ms odpoví, after = zpoždění až po dotazu, fail = vrací chybu, only = jen u adres, které sedí. */
export const trouble = { wait: 0, after: 0, fail: false, only: null };

/** Úložiště souborů: složka, kterou je potřeba nejdřív založit, a v ní soubory. bearer = chce klíč i v Authorization. */
export const disk = { bucket: null, bearer: false, all: new Map() };
function storage(req, res, route, raw, send) {
  const no = (code, message) => send(400, { statusCode: String(code), error: message, message });
  if (disk.bearer && !req.headers.authorization) return no(400, "headers must have required property 'authorization'");
  if (route === 'bucket' && req.method === 'POST') {
    if (disk.bucket) return no(409, 'The resource already exists');
    disk.bucket = JSON.parse(raw);
    return send(200, { name: disk.bucket.name });
  }
  if (!disk.bucket) return no(404, 'Bucket not found');
  const [, list, name] = route.match(/^object\/(list\/)?snimky(?:\/(.+))?$/) || [];
  if (list) {
    const { prefix, limit, offset } = JSON.parse(raw);
    const inside = [...disk.all].filter(([k]) => !prefix || k.startsWith(`${prefix}/`)).map(([k, f]) => [prefix ? k.slice(prefix.length + 1) : k, f]);
    const dirs = [...new Set(inside.filter(([k]) => k.includes('/')).map(([k]) => k.split('/')[0]))].map((k) => ({ name: k, id: null, created_at: null, metadata: null }));
    const items = [...dirs, ...inside.filter(([k]) => !k.includes('/')).map(([k, f]) => ({ name: k, id: `id-${k}`, created_at: f.at, metadata: { size: f.bytes.length } }))].sort((a, b) => (a.name < b.name ? -1 : 1));
    return send(200, items.slice(offset, offset + Math.min(limit, 2))); // jen po dvou, ať se pozná, že se čte až do konce
  }
  if (req.method === 'DELETE') { for (const p of JSON.parse(raw).prefixes) disk.all.delete(p); return send(200, []); }
  if (req.method === 'POST') { disk.all.set(name, { bytes: raw, type: req.headers['content-type'], at: new Date().toISOString() }); return send(200, { Key: `snimky/${name}` }); }
  const f = disk.all.get(name);
  if (!f) return no(404, 'Object not found');
  res.writeHead(200, { 'content-type': f.type });
  return res.end(f.bytes);
}

export function supabase(db, port) {
  const seen = [];
  const server = http.createServer(async (req, res) => {
    const raw = await readBody(req);
    const url = new URL(req.url, 'http://x');
    const files = url.pathname.startsWith('/storage/v1/');
    const body = !files && raw.length ? JSON.parse(raw) : null;
    const prefer = req.headers.prefer || '';
    seen.push({ method: req.method, path: req.url, apikey: req.headers.apikey, auth: req.headers.authorization, prefer, body });
    const send = (s, o, h = {}) => { res.writeHead(s, { 'content-type': 'application/json', ...h }); res.end(o === undefined ? '' : JSON.stringify(o)); };
    if (!trouble.only || trouble.only.test(req.url)) {
      const { wait, fail } = trouble;
      if (wait) await new Promise((r) => setTimeout(r, wait));
      if (fail) return send(503, { message: 'databáze neběží' });
    }
    if (files) return storage(req, res, url.pathname.slice('/storage/v1/'.length), raw, send);
    try {
      const out = await db.transaction(async (tx) => {
        await tx.exec('set local role service_role');
        const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
        if (rpc) {
          const keys = Object.keys(body);
          const r = await tx.query(`select public.${ident(rpc[1])}(${keys.map((k, i) => `${ident(k)} => $${i + 1}`).join(', ')}) as r`, Object.values(body));
          return r.rows[0].r === null || r.rows[0].r === '' ? [204] : [200, r.rows[0].r];
        }
        const table = url.pathname.match(/^\/rest\/v1\/([a-z_]+)$/)?.[1];
        if (!table) return [404, { message: `mock nezná ${req.url}` }];
        const T = `public.${ident(table)}`;
        const where = []; const vals = [];
        for (const [k, v] of url.searchParams) {
          if (['select', 'order', 'limit', 'on_conflict'].includes(k)) continue;
          const m = v.match(/^(eq|lt|gt)\.(.*)$/);
          if (!m) return [400, { message: `neznámý filtr ${k}=${v}` }];
          vals.push(m[2]);
          where.push(`t.${ident(k)} ${{ eq: '=', lt: '<', gt: '>' }[m[1]]} $${vals.length}`);
        }
        const W = where.length ? ` where ${where.join(' and ')}` : '';
        if (req.method === 'GET') {
          const cols = url.searchParams.get('select');
          const list = cols === '*' ? 't.*' : cols.split(',').map((c) => `t.${ident(c)}`).join(', ');
          const order = url.searchParams.get('order')?.split(',').map((o) => { const [c, d] = o.split('.'); return `t.${ident(c)} ${d === 'desc' ? 'desc' : 'asc'}`; }).join(', ');
          const r = await tx.query(`select ${list} from ${T} t${W}${order ? ` order by ${order}` : ''}${url.searchParams.get('limit') ? ` limit ${Number(url.searchParams.get('limit'))}` : ''}`, vals);
          const h = {};
          if (prefer.includes('count=exact')) {
            const n = Number((await tx.query(`select count(*) as n from ${T} t${W}`, vals)).rows[0].n);
            h['content-range'] = r.rows.length ? `0-${r.rows.length - 1}/${n}` : `*/${n}`;
            return [r.rows.length < n ? 206 : 200, r.rows, h];
          }
          return [200, r.rows, h];
        }
        if (req.method === 'DELETE') {
          if (!where.length) return [400, { message: 'mazání bez filtru' }];
          await tx.query(`delete from ${T} t${W}`, vals);
          return [204];
        }
        const cols = Object.keys(body);
        if (req.method === 'POST') {
          const conflict = url.searchParams.get('on_conflict');
          const set = cols.filter((c) => c !== conflict).map((c) => `${ident(c)} = excluded.${ident(c)}`).join(', ');
          const back = prefer.includes('return=representation') ? url.searchParams.get('select').split(',').map(ident).join(', ') : null;
          const made = await tx.query(`insert into ${T} (${cols.map(ident).join(', ')}) select ${cols.map(ident).join(', ')} from json_populate_record(null::${T}, $1::json)`
            + (conflict && prefer.includes('merge-duplicates') ? ` on conflict (${ident(conflict)}) do ${set ? `update set ${set}` : 'nothing'}` : '') + (back ? ` returning ${back}` : ''), [JSON.stringify(body)]);
          return back ? [201, made.rows] : [201];
        }
        if (req.method === 'PATCH') {
          if (!where.length) return [400, { message: 'změna bez filtru' }];
          vals.push(JSON.stringify(body));
          await tx.query(`update ${T} t set ${cols.map((c) => `${ident(c)} = x.${ident(c)}`).join(', ')} from json_populate_record(null::${T}, $${vals.length}::json) x${W}`, vals);
          return [204];
        }
        return [405, {}];
      });
      const after = (!trouble.only || trouble.only.test(req.url)) ? trouble.after : 0;
      if (after) await new Promise((r) => setTimeout(r, after));
      send(...out);
    } catch (e) {
      send(400, { code: e.code, message: e.message });
    }
  }).listen(port);
  return { seen, server };
}
