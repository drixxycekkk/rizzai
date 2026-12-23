// Peníze a zneužití: snímky poslané naráz, zavěšení uprostřed, odmítnuté chaty, pomalá databáze, falešné pozvánky, dvojí
// platba a ztracené zprávy ze Stripu. Claude, Stripe i Supabase jsou napodobeniny, server se spouští naostro.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { database, supabase, trouble } from './supabase-mock.mjs';
import { chatScreen } from './obrazovka.mjs';
import { shortly } from './tvar.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'blynkr-penize-'));
const CLAUDE = 4240, STRIPE = 4241, SUPA = 4242;
let bad = 0;
const ok = (label, cond, extra) => { if (!cond) bad += 1; console.log(cond ? 'ok   ' : 'CHYBA', label, cond ? '' : JSON.stringify(extra)?.slice(0, 700)); };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (test, ms = 5000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(25)) if (await test()) return true; return false; };
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const readBody = async (req) => { let b = ''; for await (const c of req) b += c; return b; };

// ---------- Claude ----------
// Co má udělat, stojí za obrázkem: { reply, delay, how: 'refusal' | 'busy' | 'unreadable', last }
const asked = []; // odpovědi, o které si server řekl (každá stojí peníze)
const reads = []; // přepisy na učení
http.createServer(async (req, res) => {
  const body = JSON.parse(await readBody(req));
  const props = body.output_config.format.schema.properties;
  const image = body.messages.flatMap((m) => (Array.isArray(m.content) ? m.content : [])).find((x) => x.type === 'image');
  const raw = image ? Buffer.from(image.source.data, 'base64').toString('latin1') : '';
  const plan = JSON.parse(Buffer.from(raw.match(/PLAN:([A-Za-z0-9+/=]+);/)?.[1] || 'e30=', 'base64').toString('utf8'));
  const entry = { at: Date.now(), plan, model: body.model, image: Boolean(image), closed: false };
  (props.names ? reads : asked).push(entry);
  res.on('close', () => { entry.closed = !res.writableEnded; });
  if (plan.delay && !props.names) await sleep(plan.delay);
  if (res.destroyed) return;
  if (plan.how === 'busy') { res.writeHead(429, { 'content-type': 'application/json' }); res.end(JSON.stringify({ type: 'error', error: { type: 'rate_limit_error', message: 'pomalu' } })); return; }
  const last = plan.last || [['L', 'jdem nekam?']];
  const data = props.names ? { kind: 'chat', app: 'instagram', messages: last.map(([s, text]) => ({ side: s === 'P' ? 'vpravo' : 'vlevo', from: s === 'P' ? 'me' : 'them', text })), names: [], private: false, title: '' }
    : props.za_uzivatele ? { za_uzivatele: 'nic', reply: 'jiny napad' }
      : plan.how === 'unreadable' ? shortly({ kind: 'jine', problem: 'Na obrazovce je plocha.' })
        : shortly({ last: last.map(([s, t]) => `${s}: ${t}`).join('\n'), reply: plan.reply || 'jo, kam?' });
  const text = JSON.stringify(data);
  const ev = (type, x) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...x })}\n\n`);
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  ev('message_start', { message: { id: 'msg_x', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 2000, output_tokens: 1 } } });
  if (plan.how !== 'refusal') {
    ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text } });
    ev('content_block_stop', { index: 0 });
  }
  ev('message_delta', { delta: { stop_reason: plan.how === 'refusal' ? 'refusal' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 60 } });
  ev('message_stop', {});
  res.end();
}).listen(CLAUDE);

// ---------- Stripe ----------
const calls = [];
const subs = new Map(); // jak Stripe právě vidí předplatná
let creditDown = 0; // kolikrát se sleva nepovede
let sessions = 0;
const soon = Math.floor(Date.now() / 1000) + 30 * 86400;
const past = Math.floor(Date.now() / 1000) - 5 * 86400;
http.createServer(async (req, res) => {
  const form = Object.fromEntries(new URLSearchParams(await readBody(req)));
  calls.push({ method: req.method, path: req.url, form, once: req.headers['idempotency-key'] });
  const send = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.url.startsWith('/v1/prices/')) return send({ id: 'price_test', object: 'price', unit_amount: 1000, currency: 'czk', recurring: { interval: 'month', interval_count: 1 } });
  if (req.url === '/v1/checkout/sessions' && req.method === 'POST') { await sleep(120); sessions += 1; return send({ id: `cs_${sessions}`, object: 'checkout.session', status: 'open', url: `https://platba.test/cs_${sessions}` }); }
  if (req.url.startsWith('/v1/checkout/sessions/')) { const id = req.url.split('/').at(-1); return send({ id, object: 'checkout.session', status: 'open', url: `https://platba.test/${id}` }); }
  const id = req.url.match(/^\/v1\/subscriptions\/([\w-]+)/)?.[1];
  if (id) return subs.has(id) ? send(subs.get(id)) : send({ error: { message: 'takové není' } }, 404);
  if (/\/balance_transactions$/.test(req.url)) { if (creditDown > 0) { creditDown -= 1; return send({ error: { type: 'invalid_request_error', message: 'teď ne' } }, 400); } return send({ id: 'cbtxn_1', object: 'customer_balance_transaction' }); }
  if (req.url.startsWith('/v1/billing_portal/configurations')) return send({ object: 'list', data: [{ id: 'bpc_1' }], has_more: false });
  if (req.url === '/v1/billing_portal/sessions') return send({ id: 'bps_1', object: 'billing_portal.session', url: 'https://portal.test/p' });
  return send({ error: { message: 'neznám' } }, 404);
}).listen(STRIPE);
const paid = () => calls.filter((x) => x.path === '/v1/checkout/sessions' && x.method === 'POST');
const sub = (id, phone, status, end, customer = 'cus_1') => ({ id, object: 'subscription', status, customer, cancel_at_period_end: false, metadata: { phone }, items: { object: 'list', data: [{ current_period_end: end }] } });

// ---------- databáze a servery ----------
const db = await database(`${APP}/supabase/schema.sql`);
supabase(db, SUPA);
const rowOf = async (id) => (await db.query('select * from public.codepsat_phones where id = $1', [sha(id)])).rows[0];
const base = {
  ANTHROPIC_API_KEY: 'sk-test-nic', ANTHROPIC_BASE_URL: `http://127.0.0.1:${CLAUDE}`, CODEPSAT_WARM: '0', CODEPSAT_MODEL: 'claude-sonnet-5-5', RAILWAY_ENVIRONMENT: 'test',
  STRIPE_SECRET_KEY: 'sk_test_nic', STRIPE_PRICE: 'price_test', STRIPE_WEBHOOK_SECRET: 'whsec_test', STRIPE_API_BASE: `http://127.0.0.1:${STRIPE}`,
  CODEPSAT_SECRET: 'tajne-na-test', CODEPSAT_ADMIN_PASSWORD: 'dlouhe-heslo-na-test', CODEPSAT_PER_IP: '0', CODEPSAT_NEW_PER_IP: '0', CODEPSAT_CREDIT_RETRY: '60',
};
const inBase = { SUPABASE_URL: `http://127.0.0.1:${SUPA}`, SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test' };
const logs = {}; const running = [];
async function start(name, port, env) {
  const srv = spawn('node', ['server.mjs'], { cwd: APP, env: { ...process.env, ...base, PORT: String(port), CODEPSAT_DATA_DIR: path.join(SCRATCH, name), ...env } });
  running.push(srv);
  logs[name] = '';
  for (const s of [srv.stdout, srv.stderr]) s.on('data', (c) => { logs[name] += c; });
  await until(() => fetch(`http://127.0.0.1:${port}/api/status`).then(() => true, () => false), 10000);
  return { port, name, stop: () => srv.kill() };
}
const over = (e) => { console.log('PÁD TESTU', e?.stack || e); for (const [k, v] of Object.entries(logs)) console.log(`--- log ${k}:\n${v.slice(-1500)}`); running.forEach((s) => s.kill()); process.exit(1); };
process.on('uncaughtException', over); process.on('unhandledRejection', over);

/** Snímek chatu s pokynem pro napodobeninu Claude. Každé číslo n dá jiný obrázek, stejné n úplně stejný. */
const shots = new Map();
function shot(plan = {}, n = 0) {
  const key = JSON.stringify([plan, n]);
  if (!shots.has(key)) {
    // pokyn jde do komentáře JPEG: server snímek nezmenšuje, když je malý, takže k AI projde beze změny
    const j = chatScreen([`zprava cislo ${n}`, '>jasne', `konec ${n}`], { w: 200, h: 430, gap: 40 });
    const text = Buffer.from(`PLAN:${Buffer.from(JSON.stringify(plan)).toString('base64')};`);
    const com = Buffer.alloc(4); com[0] = 0xff; com[1] = 0xfe; com.writeUInt16BE(text.length + 2, 2);
    shots.set(key, Buffer.concat([j.subarray(0, 2), com, text, j.subarray(2)]));
  }
  return shots.get(key);
}
/** Jedno podržení. quit = po kolika ms telefon zavěsí (pak vrací null). */
const press = (srv, { id, plan, n, ip = '198.51.100.1', quit, version = '5', body = shot(plan, n) } = {}) => new Promise((resolve, reject) => {
  const q = http.request({ host: '127.0.0.1', port: srv.port, path: '/api/reply', method: 'POST', headers: { 'content-type': 'image/jpeg', 'content-length': body.length, 'x-real-ip': ip, 'x-codepsat-verze': version, ...(id ? { 'x-codepsat-id': id } : {}) } }, async (res) => { try { resolve(JSON.parse(await readBody(res))); } catch (e) { if (quit === undefined) reject(e); else resolve(null); } });
  q.on('error', (e) => { if (quit === undefined) reject(e); else resolve(null); });
  q.end(body);
  if (quit !== undefined) setTimeout(() => q.destroy(), quit);
});
/** Totéž s hlídačem: když se odpověď nedočká, vrátí 'čeká'. */
const pressIn = (ms, ...a) => Promise.race([press(...a), sleep(ms).then(() => 'čeká')]);
const idFor = (x) => `cislo-zkratky-na-test-${x}`;
const post = async (srv, p, body, headers = {}) => { const r = await fetch(`http://127.0.0.1:${srv.port}${p}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': '203.0.113.9', ...headers }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null), cookie: r.headers.get('set-cookie') }; };
const ticket = async (srv, id) => (await post(srv, '/api/link', {}, { 'x-codepsat-id': id })).body.t;
const account = async (srv, id, code) => (await post(srv, '/api/account', { t: await ticket(srv, id) }, code ? { cookie: `codepsat_p=${code}` } : {})).body;
const pay = async (srv, id) => post(srv, '/api/checkout', { t: await ticket(srv, id) });
/** Zpráva ze Stripu o předplatném. */
const tell = async (srv, o, type = 'customer.subscription.updated') => {
  subs.set(o.id, o);
  const payload = JSON.stringify({ id: `evt_${Math.random()}`, object: 'event', type, data: { object: o } });
  const t = Math.floor(Date.now() / 1000);
  return (await fetch(`http://127.0.0.1:${srv.port}/api/stripe/webhook`, { method: 'POST', headers: { 'stripe-signature': `t=${t},v1=${crypto.createHmac('sha256', 'whsec_test').update(`${t}.${payload}`).digest('hex')}` }, body: payload })).status;
};
const problems = async (srv) => {
  const { cookie } = await post(srv, '/api/admin/login', { password: 'dlouhe-heslo-na-test' });
  const r = await (await fetch(`http://127.0.0.1:${srv.port}/api/admin?days=7`, { headers: { cookie: cookie.split(';')[0], 'x-real-ip': '203.0.113.9' } })).json();
  return r.errors.map((e) => e.code);
};
const count = (list, f) => list.filter(f).length;

// ================= stropy: nejde je obejít ani náporem, ani chybami =================
console.log('\n— stropy —');
{
  const s = await start('napor', 4243, { CODEPSAT_FREE: '50', CODEPSAT_BUSY_IP: '4' });
  let from = asked.length;
  let r = await Promise.all([...Array(20)].map((_, i) => press(s, { id: idFor(`napor-${i}`), plan: { delay: 500 }, n: i })));
  ok('dvacet snímků naráz z jedné sítě: píšou se jen čtyři, ostatní počkají', count(r, (x) => x.reply) === 4 && count(r, (x) => x.error === 'busy_ip') === 16 && asked.length - from === 4, [r.map((x) => x.error || 'ok'), asked.length - from]);
  from = asked.length;
  r = await Promise.all([...Array(6)].map((_, i) => press(s, { id: idFor('jeden'), plan: { delay: 400 }, n: 100 + i, ip: `198.51.100.${20 + i}` })));
  ok('…jedna zkratka z několika sítí: nejvýš dvě naráz', count(r, (x) => x.reply) === 2 && asked.length - from === 2, [r.map((x) => x.error || 'ok'), asked.length - from]);
  r = await press(s, { id: idFor('jeden'), n: 120 });
  ok('…a pak zase píše normálně', r.reply === 'jo, kam?', r);
  // telefon zavěsí: hned po odeslání, uprostřed psaní a při čekání na dvojité podržení
  for (const quit of [0, 1, 2, 4, 8, 15, 30, 60, 120, 200]) await press(s, { id: idFor('zavesi'), plan: { delay: 300 }, n: 200, quit, ip: '198.51.100.40' });
  await Promise.all([press(s, { id: idFor('zavesi'), plan: { delay: 500 }, n: 201, ip: '198.51.100.40', quit: 400 }), sleep(60).then(() => press(s, { id: idFor('zavesi'), plan: { delay: 500 }, n: 201, ip: '198.51.100.40', quit: 100 }))]);
  await sleep(700);
  r = await pressIn(3000, s, { id: idFor('zavesi'), n: 201, ip: '198.51.100.40' });
  ok('po zavěšených podrženích nezůstane nic viset: další odpoví hned', r?.reply === 'jo, kam?', r);
  r = await Promise.all([1, 2, 3, 4].map((i) => press(s, { id: idFor(`po-${i}`), n: 300 + i, ip: '198.51.100.40' })));
  ok('…a z té sítě smí zase všichni', count(r, (x) => x.reply) === 4, r.map((x) => x.error || 'ok'));
  s.stop();
}
{
  const s = await start('sit', 4244, { CODEPSAT_FREE: '50', CODEPSAT_PER_IP: '3', CODEPSAT_BUSY_IP: '20' });
  let from = asked.length;
  let r = await Promise.all([...Array(9)].map((_, i) => press(s, { id: idFor(`sit-${i}`), plan: { delay: 200 }, n: i, ip: '198.51.100.50' })));
  ok('strop sítě 3: devět naráz jich víc nedostane', count(r, (x) => x.reply) === 3 && count(r, (x) => x.error === 'ip_cap') === 6 && asked.length - from === 3, [r.map((x) => x.error || 'ok'), asked.length - from]);
  r = [];
  for (let i = 0; i < 4; i += 1) r.push(await press(s, { id: idFor('odmitnuty'), plan: { how: 'refusal' }, n: 20 + i, ip: '198.51.100.51' }));
  const left = await account(s, idFor('odmitnuty'));
  ok('chat, který AI odmítne, se do stropu počítá, i když se odpověď zdarma vrátí', r.map((x) => x.error).join() === 'refusal,refusal,refusal,ip_cap' && left.freeLeft === 50, [r, left.freeLeft]);
  for (let i = 0; i < 3; i += 1) await press(s, { id: idFor('zavesil'), plan: { delay: 400 }, n: 30 + i, ip: '198.51.100.52', quit: 200 });
  r = await press(s, { id: idFor('zavesil'), n: 40, ip: '198.51.100.52' });
  ok('zavěšené podržení taky: AI už psala a platí se', r.error === 'ip_cap', r);
  r = [];
  for (let i = 0; i < 4; i += 1) r.push(await press(s, { id: idFor('vypadek'), plan: { how: 'busy' }, n: 50 + i, ip: '198.51.100.53' }));
  r.push(await press(s, { id: idFor('vypadek'), n: 60, ip: '198.51.100.53' }));
  ok('výpadek AI se nepočítá, ten nic nestojí a člověk za něj nemůže', r.map((x) => x.error || 'ok').join() === 'busy,busy,busy,busy,ok', r);
  s.stop();
}
{
  const s = await start('hodina', 4245, { CODEPSAT_FREE: '50', CODEPSAT_HOUR_CAP: '5', CODEPSAT_PLUS_DAILY: '2', CODEPSAT_BUSY_IP: '50' });
  const r = await Promise.all([...Array(12)].map((_, i) => press(s, { id: idFor(`hodina-${i}`), plan: { delay: 150 }, n: i, ip: `198.51.100.${60 + i}` })));
  ok('hodinový strop drží i při náporu z mnoha sítí', count(r, (x) => x.reply) === 5 && count(r, (x) => x.error === 'hour_cap') === 7, r.map((x) => x.error || 'ok'));
  await tell(s, sub('sub_plus', sha(idFor('hodina-0')), 'active', soon));
  const p = [];
  for (let i = 0; i < 3; i += 1) p.push(await press(s, { id: idFor('hodina-0'), n: 30 + i, plan: i === 1 ? { how: 'refusal' } : {} }));
  ok('předplatné má vlastní denní strop a počítá se do něj i odmítnutý chat', p.map((x) => x.error || 'ok').join() === 'ok,refusal,phone_cap', p);
  s.stop();
}

// ================= odpovědi zdarma =================
console.log('\n— odpovědi zdarma —');
{
  const s = await start('zdarma', 4246, { ...inBase, CODEPSAT_FREE: '2', CODEPSAT_DB_WAIT: '200', CODEPSAT_NEW_PER_IP: '1' });
  // databáze se ozve až po limitu, odpověď se mezitím nepovedla
  const slow = (await press(s, { ip: '198.51.100.80' })).id.split('#').at(-1);
  const before = await rowOf(slow);
  Object.assign(trouble, { wait: 700, only: /codepsat_take/ });
  let r = await press(s, { id: slow, plan: { how: 'unreadable' }, n: 1, ip: '198.51.100.80' });
  Object.assign(trouble, { wait: 0, only: null });
  const late = await until(async () => { const x = await rowOf(slow); return x.last_used_at > before.last_used_at && x.free_used === 1; }, 2500);
  ok('pomalá databáze: odpověď, která nepřišla, se vrátí, i když se odečetla až potom', r.error === 'unreadable' && before.free_used === 1 && late, [r, before, await rowOf(slow)]);

  // nová zkratka z plochy: napoprvé tam chat není, podruhé už je to pořád tatáž zkratka
  const desk = await press(s, { plan: { how: 'unreadable' }, n: 2, ip: '198.51.100.81' });
  r = await press(s, { id: desk.id, n: 3, ip: '198.51.100.81' });
  const other = await press(s, { n: 4, ip: '198.51.100.81' });
  ok('nová zkratka se do limitu sítě počítá jednou, i když první odpověď vrátila', r.reply && other.error === 'ip_cap', [desk.error, r, other]);
  // kdo tlačítko používá delší dobu, novou zkratkou není ani po vrácené odpovědi
  await db.query("update public.codepsat_phones set free_used = 0, created_at = now() - interval '2 days' where id = $1", [sha(slow)]);
  const s2 = await start('zdarma2', 4247, { ...inBase, CODEPSAT_FREE: '2', CODEPSAT_NEW_PER_IP: '1' }); // po restartu o ní server nic neví
  await press(s2, { n: 5, ip: '198.51.100.82' });
  r = await press(s2, { id: slow, n: 6, ip: '198.51.100.82' });
  ok('…a stálý člověk na wifi, kde už je dnes nových dost, dostane odpověď', r.reply && !r.error, r);
  s2.stop();

  // dvojité podržení, když odpovědi došly nebo na snímku není chat
  await db.query('update public.codepsat_phones set free_used = 2 where id = $1', [sha(slow)]);
  let from = asked.length;
  let two = await Promise.all([press(s, { id: slow, plan: { delay: 200 }, n: 7, ip: '198.51.100.80' }), sleep(20).then(() => press(s, { id: slow, plan: { delay: 200 }, n: 7, ip: '198.51.100.80' }))]);
  ok('dvojité podržení po poslední zdarma: obě dostanou odkaz na předplatné', two.every((x) => x.error === 'paywall' && /\/ucet#t=/.test(x.url)), two);
  await db.query('update public.codepsat_phones set free_used = 0 where id = $1', [sha(slow)]);
  await press(s, { id: slow, n: 8, ip: '198.51.100.80' });
  from = asked.length;
  two = await Promise.all([press(s, { id: slow, plan: { how: 'unreadable', delay: 300 }, n: 9, ip: '198.51.100.80' }), sleep(80).then(() => press(s, { id: slow, plan: { how: 'unreadable', delay: 300 }, n: 9, ip: '198.51.100.80' }))]);
  ok('…a tam, kde není chat, se AI ptá jen jednou', two.every((x) => x.error === 'unreadable') && asked.length - from === 1 && (await rowOf(slow)).free_used === 1, [two, asked.length - from, (await rowOf(slow)).free_used]);
  s.stop();
}

// ================= pozvánky =================
console.log('\n— pozvánky —');
{
  const s = await start('pozvanky', 4248, { ...inBase, CODEPSAT_FREE: '9' });
  const host = idFor('hostitel');
  await press(s, { id: host });
  const { invite } = await account(s, host);
  await sleep(20);
  const fake = idFor('vymyslene');
  await post(s, '/api/tone', { t: await ticket(s, fake), tone: 'flirt' }); // založí řádek bez jediného podržení
  let a = await account(s, fake, invite.code);
  ok('vymyšlené číslo, ze kterého nikdo nic neposlal, pozvánku neuplatní', a.freeLeft === 9 && !a.invite.claimed, a);
  await press(s, { id: fake });
  a = await account(s, fake, invite.code);
  ok('…po prvním podržení ano', a.invite.claimed && a.freeLeft === 13, a);
  // předplatitel nastavení neotevře, sleva se mu připíše sama, a to i když Stripe napoprvé neodpoví
  await tell(s, sub('sub_host', sha(host), 'active', soon, 'cus_host'));
  for (let i = 0; i < 3; i += 1) await press(s, { id: fake, n: 1 + i });
  creditDown = 2;
  await press(s, { id: host, n: 9 });
  const credits = () => calls.filter((x) => x.path === '/v1/customers/cus_host/balance_transactions');
  ok('předplatitel dostane slevu za kamaráda, i když nastavení neotevřel a Stripe dvakrát selhal', await until(() => credits().length === 3) && credits().at(-1).form.amount === '-500', credits());
  ok('…pokaždé se stejným klíčem, takže se nepřipíše dvakrát', new Set(credits().map((x) => x.once)).size === 1 && Boolean(credits()[0].once), credits().map((x) => x.once));
  await press(s, { id: host, n: 10 }); await account(s, host); await sleep(200);
  ok('…a jen jednou', credits().length === 3, credits().length);
  s.stop();
}

// ================= předplatné =================
console.log('\n— předplatné —');
{
  const s = await start('platby', 4249, { ...inBase, CODEPSAT_FREE: '1' });
  const a = idFor('plati-a');
  await press(s, { id: a });
  let [x, y] = await Promise.all([pay(s, a), pay(s, a)]);
  ok('dvě klepnutí na Předplatit naráz: jedna platba, ne dvě', x.status === 200 && x.body.url === y.body.url && paid().length === 1, [x, y, paid().length]);
  ok('…odkaz platí hodinu, déle si ho server nepamatuje', Math.abs(Number(paid()[0].form.expires_at) - Date.now() / 1000 - 3600) < 30, paid()[0].form.expires_at);

  const b = idFor('plati-b');
  await press(s, { id: b });
  const tb = await ticket(s, b);
  trouble.fail = true;
  x = await post(s, '/api/checkout', { t: tb });
  trouble.fail = false;
  ok('bez databáze se platba nezaloží, předplatné by mohlo už běžet', x.status === 502 && x.body.code === 'storage' && paid().length === 1, [x, paid().length]);

  // karta neprošla: předplatné ve Stripu trvá, opravuje se u něj karta
  for (const [status, end] of [['past_due', past], ['unpaid', soon]]) {
    await tell(s, sub('sub_b', sha(b), status, end, 'cus_b'));
    x = await pay(s, b);
    ok(`nezaplacené předplatné (${status}): vede na opravu karty, ne na druhé předplatné`, x.status === 200 && x.body.url === 'https://portal.test/p' && paid().length === 1, [x, paid().length]);
  }
  await tell(s, sub('sub_b', sha(b), 'canceled', past, 'cus_b'), 'customer.subscription.deleted');
  x = await pay(s, b);
  ok('…po zrušení jde pořídit nové', x.status === 200 && /platba\.test/.test(x.body.url) && paid().length === 2, [x, paid().length]);

  // zpráva o obnovení se ztratila: v databázi předplatné skončilo, ve Stripu běží
  const c = idFor('plati-c');
  await press(s, { id: c });
  await tell(s, sub('sub_c', sha(c), 'active', past, 'cus_c'));
  subs.set('sub_c', sub('sub_c', sha(c), 'active', soon, 'cus_c'));
  let r = await press(s, { id: c, n: 1 });
  ok('ztracená zpráva o obnovení: kdo platí, dostane odpověď, ne výzvu k placení', r.reply && !r.error && /stačí vložit|Jiná odpověď/.test(r.title), r);
  ok('…zapíše se to a v přehledu je vidět, že zprávy ze Stripu nechodí', (await account(s, c)).plus === true && (await problems(s)).includes('stripe_zprava'), await problems(s));
  const d = idFor('plati-d');
  await press(s, { id: d });
  await tell(s, sub('sub_d', sha(d), 'active', past, 'cus_d'));
  subs.set('sub_d', sub('sub_d', sha(d), 'active', soon, 'cus_d'));
  x = await pay(s, d);
  ok('…a druhé předplatné mu server neprodá', x.status === 409 && x.body.code === 'already', x);

  // dvě běžící předplatná jednoho člověka
  await tell(s, sub('sub_d2', sha(d), 'active', soon, 'cus_d'), 'customer.subscription.created');
  ok('dvě běžící předplatná u jednoho člověka jsou vidět v přehledu i v logu', (await problems(s)).includes('dve_predplatna') && /sub_d a sub_d2/.test(logs.platby), [await problems(s), logs.platby.slice(-600)]);
  const label = fs.readFileSync(`${APP}/public/admin.js`, 'utf8');
  ok('…a přehled je umí pojmenovat česky', ['dve_predplatna', 'stripe_zprava', 'sleva_za_pozvani'].every((k) => label.includes(`${k}: '`)));

  // konec předplatného platí hned pro další podržení
  await tell(s, sub('sub_d2', sha(d), 'canceled', past, 'cus_d'), 'customer.subscription.deleted');
  await db.query('update public.codepsat_phones set plus_until = null, sub_status = $2, stripe_subscription = $3 where id = $1', [sha(d), 'canceled', 'sub_d2']);
  r = await press(s, { id: d, n: 2 });
  ok('po konci předplatného přijde odkaz na nové', r.error === 'paywall', r);
  s.stop();
}

// ================= dva podobné chaty a ukázka z návodu =================
console.log('\n— dva podobné chaty a návod —');
{
  const s = await start('chaty', 4250, { ...inBase, CODEPSAT_FREE: '50' });
  const id = idFor('chaty');
  const screen = (name, plan) => { const j = chatScreen(['ahoj jak se mas'], { w: 200, h: 430, gap: 40, name }); const t = Buffer.from(`PLAN:${Buffer.from(JSON.stringify(plan)).toString('base64')};`); const com = Buffer.alloc(4); com[0] = 0xff; com[1] = 0xfe; com.writeUInt16BE(t.length + 2, 2); return Buffer.concat([j.subarray(0, 2), com, t, j.subarray(2)]); };
  const one = await press(s, { id, body: screen('marek n', { reply: 'cau marku', last: [['L', 'ahoj jak se mas']] }) });
  const again = await press(s, { id, body: screen('marek n', { reply: 'cau marku', last: [['L', 'ahoj jak se mas']] }) });
  const from = asked.length;
  const two = await press(s, { id, body: screen('petra z', { reply: 'cau petro', last: [['L', 'cau zlato, ozvi se mi vecer']] }) });
  ok('krátký chat podruhé: jiný nápad', one.reply === 'cau marku' && /^Jiná odpověď/.test(again.title), [one, again]);
  ok('…stejně krátký chat s někým jiným se přečte znovu a dostane vlastní odpověď', two.reply === 'cau petro' && !/^Jiná odpověď/.test(two.title) && asked.slice(from).some((x) => x.image), two);

  const n = reads.length;
  const guide = [['L', 'jak se dneska máš?'], ['P', 'dneska uz toho mam fakt dost xd'], ['L', 'to znám 😅 a co víkend, máš něco v plánu?']];
  const novice = (await press(s, { plan: { last: guide, reply: 'zatim nic, a ty?' }, n: 70 })).id;
  const real = (await press(s, { plan: { last: [['L', 'jdes dneska na trenink?'], ['P', 'asi jo ale prijdu pozdeji']] }, n: 71 })).id;
  await until(() => reads.length > n);
  await sleep(300);
  const saved = async (card) => Number((await db.query('select count(*) as n from public.codepsat_chats where phone = $1', [sha(card.split('#').at(-1))])).rows[0].n);
  ok('ukázkový chat z návodu se neuloží a nic se z něj neučí', await saved(novice) === 0 && !(await rowOf(novice.split('#').at(-1))).style && (await rowOf(novice.split('#').at(-1))).learn === true, [await saved(novice), await rowOf(novice.split('#').at(-1))]);
  ok('…skutečný chat ano', await until(async () => await saved(real) === 1), await saved(real));
  s.stop();
}

console.log(`\nhotovo, neshod ${bad}`);
fs.rmSync(SCRATCH, { recursive: true, force: true });
process.exit(bad ? 1 : 0);
