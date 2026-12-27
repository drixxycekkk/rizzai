// Celkový test serveru (spustí se přes npm test):  napodobeniny Claude API, Stripe a Supabase, server se spouští naostro (node server.mjs).
import http from 'node:http';
import { buildShortcut, stepsOf, hold } from './iphone.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import zlib from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jpeg from 'jpeg-js';
import { database, disk, supabase, trouble } from './supabase-mock.mjs';
import { chatScreen } from './obrazovka.mjs';
import { shortly } from './tvar.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'blynkr-test-'));
const CLAUDE = 4193, STRIPE = 4194, SUPA = 4195;
let bad = 0;
const ok = (label, cond, extra) => { if (!cond) bad += 1; console.log(cond ? 'ok   ' : 'CHYBA', label, cond ? '' : JSON.stringify(extra)?.slice(0, 700)); };
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const readBody = (req) => new Promise((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b)); });

// ---------- napodobenina Claude ----------
// Úkol pozná podle schématu: reply (odpověď), read (přepis), style (popis stylu). Co je „na snímku“, si přečte z obrázku.
const claudeSeen = [];
/** Šířka JPEG z hlavičky (kolik bodů AI opravdu dostala). */
const widthOf = (b) => { for (let i = 2; b[0] === 0xff && b[1] === 0xd8 && i < b.length - 9; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2) return b.readUInt16BE(i + 7); return null; };
let styleAnswer = { style: 'Píšeš krátce a malými písmeny.', reakce: { vtip: 'popíchneš, krátce', smutne: '', radost: 'Směješ se.', flirt: 'vrátíš to otázkou', domluva: '', bezne: '' }, gender: 'zena' };
const byChat = new Map();
const claude = http.createServer(async (req, res) => {
  const body = JSON.parse(await readBody(req));
  const props = body.output_config?.format?.schema?.properties || {};
  const textRound = !!props.za_uzivatele && !props.last;
  const mineRound = !!props.reply && !props.last && !textRound;
  const task = props.veci ? 'note' : textRound ? 'text' : props.last || mineRound ? 'reply' : props.names ? 'read' : props.style ? 'style' : '?';
  const first = body.messages.at(-1).content;
  const parts = Array.isArray(first) ? first : [{ type: 'text', text: first }];
  const image = parts.find((p) => p.type === 'image');
  const said = parts.filter((p) => p.type === 'text').map((p) => p.text).join('\n\n'); // co víme o člověku jde před snímek, úkol až za něj
  const img = image ? Buffer.from(image.source.data, 'base64').toString('latin1') : '';
  const kase = (img.match(/CASE:([a-z]+);/) || [])[1] || 'ok';
  const data = textRound ? (byChat.get(String(body.messages.at(-1).content).split('\n')[0]) || {}) : mineRound ? (byChat.get(body.messages.at(-2)?.content.split('\n').at(-1)) || {}) : JSON.parse(Buffer.from((img.match(/DATA:([A-Za-z0-9+/=]+);/) || [])[1] || 'e30=', 'base64').toString('utf8'));
  claudeSeen.push({ task, at: Date.now(), path: req.url, model: body.model, fallbacks: body.fallbacks, effort: body.output_config?.effort, fmt: body.output_config?.format?.type, temp: 'temperature' in body, maxTokens: body.max_tokens, system: Array.isArray(body.system) ? body.system.map((s) => s.text).join('') : body.system, thinking: body.thinking, cached: body.system?.[0]?.cache_control ? (body.system[0].cache_control.ttl || '5m') : undefined, roles: body.messages.map((m) => `${m.role}: ${typeof m.content === 'string' ? m.content : ''}`), kase, media: image?.source.media_type, px: image && widthOf(Buffer.from(image.source.data, 'base64')), text: said });
  const newer = body.model === 'claude-sonnet-5-6';
  const msg = (o, stop = 'end_turn') => ({ id: 'msg_x', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(o) }], stop_reason: stop, stop_sequence: null, usage: { input_tokens: 2100, output_tokens: 61 } });
  const send = async (st, o) => {
    if (st !== 200 || !body.stream) { res.writeHead(st, { 'content-type': 'application/json', 'request-id': 'req_x' }); return res.end(JSON.stringify(o)); }
    res.writeHead(200, { 'content-type': 'text/event-stream', 'request-id': 'req_x' });
    const ev = (type, x) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...x })}\n\n`);
    ev('message_start', { message: { ...o, content: [], stop_reason: null } });
    // Sonnet 5.6 přemýšlí vždycky: před textem pošle blok s přemýšlením (ve výchozím nastavení prázdný)
    const index = newer ? 1 : 0;
    if (newer) { ev('content_block_start', { index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } }); ev('content_block_delta', { index: 0, delta: { type: 'signature_delta', signature: 'x' } }); ev('content_block_stop', { index: 0 }); }
    ev('content_block_start', { index, content_block: { type: 'text', text: '' } });
    const text = o.content[0].text;
    for (let i = 0; i < text.length; i += 7) {
      if (data.slowTail && /"(?:reply|c)":"/.test(text.slice(0, i)) && i > text.indexOf('"problem":')) await new Promise((r) => setTimeout(r, data.slowTail));
      ev('content_block_delta', { index, delta: { type: 'text_delta', text: text.slice(i, i + 7) } });
    }
    ev('content_block_stop', { index }); ev('message_delta', { delta: { stop_reason: o.stop_reason, stop_sequence: null }, usage: o.usage }); ev('message_stop', {});
    res.end();
  };
  if (newer && (['between_tools', 'disabled'].includes(body.thinking?.type) || data.newFail)) return send(400, { type: 'error', error: { type: 'invalid_request_error', message: 'tohle nový model nebere' } });
  const messages = data.messages || [{ from: 'them', text: 'ahoj jak se mas' }];
  if (!mineRound && task === 'reply') byChat.set((data.last || messages).at(-1)?.text, data); // druhé kolo nemá snímek
  if (task === 'read') {
    if (data.readDelay) await new Promise((r) => setTimeout(r, data.readDelay));
    if (data.readFail) return send(400, { type: 'error', error: { type: 'invalid_request_error', message: 'takhle ne' } });
    return send(200, msg({ kind: data.kind || 'chat', app: data.app || 'instagram', messages, names: data.names || [], private: data.private || false, title: data.title || '' }));
  }
  if (task === 'style') return send(200, msg(styleAnswer));
  if (task === 'note') return send(200, msg({ veci: data.veci || [], stejny: data.stejny || '', dukaz: data.dukaz || '' }));
  if (task === 'text') {
    if (data.emptyAll) return send(200, msg({ za_uzivatele: 'nic', reply: '' }));
    if (data.smartFail && body.model.includes('sonnet')) return send(400, { type: 'error', error: { type: 'invalid_request_error', message: 'ne' } });
    if (data.other && /jiným nápadem/.test(first)) return send(200, msg({ za_uzivatele: 'nic', reply: data.other }));
    return send(200, msg({ za_uzivatele: 'nic', reply: body.model.includes('sonnet') ? (data.smartReply || 'chytra') : 'zaloha od haiku' }));
  }
  if (kase === 'unreadable') return send(200, msg(shortly({ kind: 'jine', problem: 'Na obrazovce je plocha, ne chat.' })));
  if (data.otherDelay && /jiným nápadem/.test(said)) await new Promise((r) => setTimeout(r, data.otherDelay));
  if (data.thinkDelay && !mineRound && !body.thinking) await new Promise((r) => setTimeout(r, data.thinkDelay));
  if (data.fastReply && body.thinking?.type === 'disabled') data.reply = data.fastReply;
  if (data.replyDelay) await new Promise((r) => setTimeout(r, data.replyDelay));
  if (mineRound && data.emptyOnce) { data.emptyOnce = false; return send(200, msg({ kdo: 'ja', reply: '' })); }
  if (kase === 'busy') return send(429, { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } });
  const other = data.other && /jiným nápadem/.test(said); // dostal, co už navrhla
  if (mineRound) return send(200, msg({ kdo: 'ja', reply: (other ? data.other : data.reply) || 'jj v pohode, a co ty?' }));
  // konec chatu tak, jak ho model opisuje: řádek na bublinu, na začátku strana (J = zpráva uživatele, i když je vlevo)
  const last = (data.last || messages.slice(-5)).map((m) => `${(m.side ? m.side === 'vpravo' : m.from === 'me') ? 'P' : m.from === 'me' ? 'J' : 'L'}: ${m.text}`).join('\n');
  return send(200, msg(shortly({ ...data, last, reply: data.emptyReply ? '' : (other ? data.other : data.reply) || (data.tah ? 'haiku odpoved' : 'jj v pohode, a co ty?') })));
}).listen(CLAUDE);
// rychlé čtení (bez rozmýšlení, jen pozná, kdo psal poslední) běží vedle každé odpovědi a do odpovědí se nepočítá
const isQuick = (x) => x.task === 'reply' && x.thinking?.type === 'disabled' && /# Rozbor \(stručně/.test(x.system);
const replies = () => claudeSeen.filter((x) => x.task === 'reply' && !isQuick(x));

// ---------- napodobenina Stripe ----------
const stripeSeen = [];
let lastPhone = null;
let subCancel = false;
// jak „Stripe“ právě vidí předplatná a rozdělanou platbu (webhook si stav dočítá přímo ze Stripu)
const subState = new Map();
let sessionStatus = 'open';
let portalConfigured = true;
const end30 = Math.floor(Date.now() / 1000) + 30 * 86400;
const stripe = http.createServer(async (req, res) => {
  const raw = await readBody(req);
  const form = Object.fromEntries(new URLSearchParams(raw));
  stripeSeen.push({ method: req.method, path: req.url, form, auth: req.headers.authorization });
  const send = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json', 'request-id': 'req_s' }); res.end(JSON.stringify(o)); };
  if (req.url.startsWith('/v1/prices/price_test')) return send({ id: 'price_test', object: 'price', unit_amount: 19900, currency: 'czk', recurring: { interval: 'month', interval_count: 1 } });
  if (req.url === '/v1/checkout/sessions' && req.method === 'POST') {
    if (form.customer === 'cus_smazany') return send({ error: { type: 'invalid_request_error', message: 'No such customer' } }, 400);
    lastPhone = form['metadata[phone]'];
    sessionStatus = 'open';
    subState.delete('sub_1'); // nový nákup: sub_1 bude zase běžící předplatné
    return send({ id: 'cs_test_1', object: 'checkout.session', url: 'https://checkout.stripe.test/c/pay/cs_test_1' });
  }
  if (req.url.startsWith('/v1/checkout/sessions/cs_test_1') && req.method === 'GET') {
    return send({ id: 'cs_test_1', object: 'checkout.session', status: sessionStatus, url: sessionStatus === 'open' ? 'https://checkout.stripe.test/c/pay/cs_test_1' : null, subscription: sessionStatus === 'complete' ? 'sub_1' : null });
  }
  if (req.url.startsWith('/v1/subscriptions?') && req.method === 'GET') {
    const customer = new URL(req.url, 'http://x').searchParams.get('customer');
    return send({ object: 'list', data: [...subState.values()].filter((s) => s.customer === customer), has_more: false });
  }
  const subId = req.url.match(/^\/v1\/subscriptions\/([\w-]+)/)?.[1];
  if (subId && subState.has(subId)) return send(subState.get(subId));
  if (req.url.startsWith('/v1/subscriptions/sub_1')) return send({ id: 'sub_1', object: 'subscription', status: 'active', customer: 'cus_1', cancel_at_period_end: subCancel, metadata: { phone: lastPhone }, items: { object: 'list', data: [{ id: 'si_1', current_period_end: end30 }] } });
  if (/^\/v1\/customers\/\w+\/balance_transactions$/.test(req.url)) return send({ id: 'cbtxn_1', object: 'customer_balance_transaction' });
  if (req.url.startsWith('/v1/billing_portal/configurations')) return send({ object: 'list', data: portalConfigured ? [{ id: 'bpc_1', object: 'billing_portal.configuration' }] : [], has_more: false });
  if (req.url === '/v1/billing_portal/sessions' && req.method === 'POST') return send({ id: 'bps_1', object: 'billing_portal.session', url: 'https://billing.stripe.test/p/session/bps_1' });
  send({ error: { message: `mock nezná ${req.method} ${req.url}` } }, 404);
}).listen(STRIPE);

// ---------- Supabase: skutečný Postgres (PGlite) se skutečným schema.sql ----------
const db = await database(`${APP}/supabase/schema.sql`);
const { seen: supaSeen, server: supa } = supabase(db, SUPA);
const sqlRow = async (q, v = []) => (await db.query(q, v)).rows[0];

// ---------- spuštění serveru ----------
const logs = {};
async function start(name, port, env) {
  const srv = spawn('node', ['server.mjs'], { cwd: APP, env: { ...process.env, PORT: String(port), ANTHROPIC_API_KEY: 'sk-test-nic', ANTHROPIC_BASE_URL: `http://127.0.0.1:${CLAUDE}`, CODEPSAT_WARM: '0', CODEPSAT_KLID: '1', CODEPSAT_THINK: '1', CODEPSAT_PER_IP: '0', CODEPSAT_NEW_PER_IP: '0', CODEPSAT_HOUR_CAP: '0', CODEPSAT_API_PER_IP: '0', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  logs[name] = '';
  srv.stdout.on('data', (c) => (logs[name] += c)); srv.stderr.on('data', (c) => (logs[name] += c));
  for (let i = 0; i < 50; i++) { try { await fetch(`http://127.0.0.1:${port}/api/status`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  return srv;
}
process.on('uncaughtException', (e) => { console.log('PÁD TESTU', e.message, e.cause?.code); for (const [k, v] of Object.entries(logs)) console.log(`--- log ${k}:\n${v.slice(-1500)}`); process.exit(1); });
const clean = (dir) => { fs.rmSync(dir, { recursive: true, force: true }); return dir; };

// malé PNG + značka, kterou napodobenina Claude přečte
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const png = (kase = 'ok', data = null) => { const ih = Buffer.alloc(13); ih.writeUInt32BE(1, 0); ih.writeUInt32BE(1, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(Buffer.from([0, 255, 255, 255]))), chunk('tEXt', Buffer.from(`c\0CASE:${kase};${data ? `DATA:${Buffer.from(JSON.stringify(data)).toString('base64')};` : ''}`)), chunk('IEND', Buffer.alloc(0))]); };

const replyFrom = (port, headers = {}) => async (id, kase = 'ok', data = null) => (await fetch(`http://127.0.0.1:${port}/api/reply`, { method: 'POST', headers: { 'content-type': 'image/png', ...headers, ...(id ? { 'x-codepsat-id': id } : {}) }, body: png(kase, data) })).json();
/** Totéž, ale přes jinou adresu serveru: fetch hlavičku Host přepsat nedovolí, proto přímo přes node:http. */
const via = (port, host, headers = {}, body = png(headers['x-test'] || 'ok')) => new Promise((resolve, reject) => {
  const own = Object.fromEntries(Object.entries(headers).filter(([k, v]) => k !== 'x-test' && v !== null && v !== undefined));
  const q = http.request({ host: '127.0.0.1', port, path: '/api/reply', method: 'POST', headers: { 'content-type': 'image/png', ...own, host, 'content-length': Buffer.byteLength(body) } }, (rs) => { let d = ''; rs.on('data', (c) => (d += c)); rs.on('end', () => { try { resolve(JSON.parse(d)); } catch { reject(new Error(d.slice(0, 200))); } }); });
  q.on('error', reject); q.end(body);
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Počká, až log serveru obsahuje n řádků, které sedí. */
const logged = async (name, re, n = 1) => { for (let i = 0; i < 100; i++) { if ((logs[name].match(re) || []).length >= n) return true; await sleep(50); } return false; };
const postJSON = async (port, path, body) => {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) };
};
// stale = stará událost doručená pozdě: Stripe už předplatné vidí jinak, takže se jeho stav podle ní nemění
const hook = (port, event, secret = 'whsec_test', { stale = false } = {}) => {
  const o = event.data?.object;
  if (!stale && o?.object === 'subscription') subState.set(o.id, o);
  if (!stale && event.type === 'checkout.session.completed') sessionStatus = 'complete';
  const payload = JSON.stringify({ id: 'evt_' + Math.random().toString(36).slice(2), object: 'event', ...event });
  const t = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex');
  return fetch(`http://127.0.0.1:${port}/api/stripe/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': `t=${t},v1=${sig}` }, body: payload });
};
const tokenOf = (url) => decodeURIComponent(String(url || '').split('#t=')[1] || '');
const tamper = (tok) => tok.slice(0, -2) + (tok.endsWith('AA') ? 'BB' : 'AA');
const stripeEnv = { STRIPE_SECRET_KEY: 'sk_test_nic', STRIPE_PRICE: 'price_test', STRIPE_WEBHOOK_SECRET: 'whsec_test', STRIPE_API_BASE: `http://127.0.0.1:${STRIPE}`, CODEPSAT_SECRET: 'tajne-na-test', CODEPSAT_FREE: '2' };

// ================= A: placení zapnuté, úložiště v souboru =================
console.log('\n— A: placení zapnuté, data v souboru —');
const A = 4192, dataA = clean(`${SCRATCH}/data-a`);
const srvA = await start('A', A, { ...stripeEnv, CODEPSAT_DATA_DIR: dataA, CODEPSAT_PER_IP: '12' });
const a = replyFrom(A);
let r = await (await fetch(`http://127.0.0.1:${A}/api/status`)).json();
ok('status: AI, placení, 2 zdarma, zkratka jako soubor', r.ai === true && r.billing === true && r.free === 2 && r.shortcut === 'file' && r.shortcutUrl === null, r);

r = await a(null);
const id1 = r.id;
ok('1. odpověď bez čísla → odpověď + nové číslo', r.reply === 'jj v pohode, a co ty?' && /^[A-Za-z0-9_-]{24}$/.test(id1 || '') && r.title === 'Zkopírováno · zbývá 1 zdarma' && !r.error, r);
ok('…bez zvoleného tónu jde do Claude jen základní pokyn', /^Napiš, co mám odepsat\. Dnes je \S+ [\d.\s]+ \(jen kvůli tomu, jak staré jsou zprávy\)\.$/.test(replies().at(-1).text), replies().at(-1).text);
r = await a(id1);
ok('2. odpověď s číslem → poslední zdarma, číslo už nepřijde', !!r.reply && /^(Zkopírováno|Jiná odpověď) · to byla poslední zdarma$/.test(r.title) && !('id' in r), r);
r = await a(id1);
const payUrl = r.url || '';
ok('3. odpověď → došly odpovědi zdarma + odkaz na účet', r.error === 'paywall' && !('reply' in r) && r.title === 'Odpovědi zdarma došly' && payUrl.startsWith(`http://127.0.0.1:${A}/ucet#t=`) && r.message.includes('předplatným'), r);

r = await a(null, 'unreadable');
const id2 = r.id;
ok('není chat → věta z modelu + otevře účet, odpověď se nepočítá', r.error === 'unreadable' && r.title === 'Na obrazovce není chat'
  && r.message === 'Na obrazovce je plocha, ne chat. Otevírám nastavení. Pro odpověď otevři chat a podrž tlačítko znovu.'
  && !!id2 && String(r.url).startsWith(`http://127.0.0.1:${A}/ucet?z=plocha#t=`), r);
const homeToken = tokenOf(r.url);
r = await a(id2);
ok('…po nečitelném snímku pořád 2 zdarma', r.title === 'Zkopírováno · zbývá 1 zdarma', r);
r = await a(null, 'busy');
const id3 = r.id;
ok('přetížení (429) → busy, nepočítá se, účet neotvírá', r.error === 'busy' && !!id3 && !('url' in r), r);
r = await a(id3);
ok('…po přetížení pořád 2 zdarma', r.title === 'Zkopírováno · zbývá 1 zdarma', r);

r = await (await fetch(`http://127.0.0.1:${A}/api/plan`)).json();
ok('cena ze Stripu + portál nastavený', r.available === true && String(r.label).replace(/\s/g, ' ') === '199 Kč měsíčně' && r.free === 2 && r.manage === true, r);

// ---- účet ----
let acc = await postJSON(A, '/api/account', { t: homeToken });
ok('účet (lístek z plochy): 1 ze 2 zdarma, tón podle chatu, nabídka tónů', acc.status === 200 && acc.body.freeLeft === 1 && acc.body.free === 2 && acc.body.plus === false
  && acc.body.tone === 'auto' && acc.body.tones.length === 5 && acc.body.tones[0].id === 'auto' && acc.body.canManage === false && acc.body.manage === true
  && String(acc.body.price).replace(/\s/g, ' ') === '199 Kč měsíčně', acc);
const token = tokenOf(payUrl);
acc = await postJSON(A, '/api/account', { t: token });
ok('účet po vyčerpání: 0 zdarma, bez předplatného', acc.status === 200 && acc.body.freeLeft === 0 && acc.body.plus === false && acc.body.replies === 2, acc);
acc = await postJSON(A, '/api/account', { t: tamper(token) });
ok('účet s podvrženým lístkem → 400', acc.status === 400 && acc.body.code === 'bad_token', acc);

let t = await postJSON(A, '/api/tone', { t: homeToken, tone: 'flirt' });
ok('tón: uložení', t.status === 200 && t.body.tone === 'flirt', t);
t = await postJSON(A, '/api/tone', { t: homeToken, tone: 'nesmysl' });
ok('tón: neznámý → 400', t.status === 400 && t.body.code === 'bad_tone', t);
t = await postJSON(A, '/api/tone', { t: 'x.y', tone: 'flirt' });
ok('tón: bez platného lístku → 400', t.status === 400 && t.body.code === 'bad_token', t);
r = await a(id2);
ok('odpověď s tónem flirt → pokyn v požadavku na Claude', !!r.reply && /^Napiš, co mám odepsat\.[^\n]*\n\nUživatel chce odpovědi víc do flirtu/.test(replies().at(-1).text) && replies().at(-1).text.includes('háčky'), replies().at(-1));
acc = await postJSON(A, '/api/account', { t: homeToken });
ok('…účet ukazuje tón flirt', acc.body.tone === 'flirt', acc.body);

let p = await postJSON(A, '/api/portal', { t: token });
ok('portál bez zákazníka ve Stripu → 404', p.status === 404 && p.body.code === 'no_customer', p);

// ---- platba ----
let res = await postJSON(A, '/api/checkout', { t: token });
const co = stripeSeen.findLast((x) => x.path === '/v1/checkout/sessions');
ok('platba → odkaz na Stripe', res.status === 200 && res.body.url === 'https://checkout.stripe.test/c/pay/cs_test_1', res);
ok('…Stripe dostal správné údaje a návrat na účet', co && co.form.mode === 'subscription' && co.form['line_items[0][price]'] === 'price_test' && co.form.client_reference_id === sha(id1)
  && co.form['metadata[phone]'] === sha(id1) && co.form['subscription_data[metadata][phone]'] === sha(id1) && co.form.locale === 'cs' && !co.form.customer
  && co.form.success_url === `http://127.0.0.1:${A}/ucet?hotovo=1#t=${token}` && co.form.cancel_url === `http://127.0.0.1:${A}/ucet#t=${token}` && co.auth === 'Bearer sk_test_nic', co);
res = await postJSON(A, '/api/checkout', { t: tamper(token) });
ok('podvržený lístek → 400', res.status === 400 && res.body.code === 'bad_token');
res = await fetch(`http://127.0.0.1:${A}/api/checkout`, { method: 'POST', body: 'nesmysl' });
ok('nesmysl místo lístku → 400', res.status === 400);

res = await hook(A, { type: 'checkout.session.completed', data: { object: { id: 'cs_test_1', object: 'checkout.session', mode: 'subscription', subscription: 'sub_1', client_reference_id: sha(id1), metadata: { phone: sha(id1) } } } }, 'whsec_spatne');
ok('webhook se špatným podpisem → 400 a je to vidět v logu', res.status === 400 && await logged('A', /webhook má špatný podpis/), res.status);
res = await hook(A, { type: 'checkout.session.completed', data: { object: { id: 'cs_test_1', object: 'checkout.session', mode: 'subscription', subscription: 'sub_1', client_reference_id: sha(id1), metadata: { phone: sha(id1) } } } });
ok('webhook: zaplaceno', res.status === 200);
r = await a(id1);
ok('s předplatným → odpověď bez počítání', !!r.reply && /^(Zkopírováno|Jiná odpověď), stačí vložit$|^Víš to líp/.test(r.title) && !r.error, r);
acc = await postJSON(A, '/api/account', { t: token });
ok('účet s předplatným: aktivní, obnovení, správa', acc.status === 200 && acc.body.plus === true && acc.body.status === 'active' && acc.body.ending === false
  && Math.abs(new Date(acc.body.until) - end30 * 1000) < 1000 && acc.body.canManage === true, acc);
res = await postJSON(A, '/api/checkout', { t: token });
ok('druhé předplatné nejde → 409', res.status === 409 && res.body.code === 'already', res);
p = await postJSON(A, '/api/portal', { t: token });
const ps = stripeSeen.findLast((x) => x.path === '/v1/billing_portal/sessions');
ok('portál → odkaz do Stripu se zákazníkem a návratem na účet', p.status === 200 && p.body.url === 'https://billing.stripe.test/p/session/bps_1'
  && ps.form.customer === 'cus_1' && ps.form.return_url === `http://127.0.0.1:${A}/ucet#t=${token}` && ps.form.locale === 'cs', { p, ps });
subCancel = true;
acc = await postJSON(A, '/api/account', { t: token });
ok('zrušené ke konci období → ending', acc.body.plus === true && acc.body.ending === true, acc.body);
subCancel = false;

res = await hook(A, { type: 'customer.subscription.updated', data: { object: { id: 'sub_1', object: 'subscription', status: 'past_due', customer: 'cus_1', metadata: {}, items: { data: [{ current_period_end: end30 }] } } } });
r = await a(id1);
ok('platba se zpozdila (past_due, bez metadat) → pořád předplatné', res.status === 200 && !!r.reply && /^(Zkopírováno|Jiná odpověď), stačí vložit$|^Víš to líp/.test(r.title), r);
res = await hook(A, { type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', object: 'subscription', status: 'canceled', customer: 'cus_1', metadata: { phone: sha(id1) }, items: { data: [{ current_period_end: end30 }] } } } });
r = await a(id1);
ok('předplatné zrušené → zase odkaz na účet', res.status === 200 && r.error === 'paywall' && String(r.url).includes('/ucet#t='), r);
res = await postJSON(A, '/api/checkout', { t: token });
const co2 = stripeSeen.findLast((x) => x.path === '/v1/checkout/sessions');
ok('obnovení předplatného → stejný zákazník ve Stripu', res.status === 200 && co2.form.customer === 'cus_1', co2.form);

// strop z jedné IP (12): počítají se odpovědi zdarma i nečitelné snímky, předplatné ne
let freeOk = 0, capped = null;
for (let i = 0; i < 20; i++) {
  r = await a(null);
  if (r.error === 'ip_cap') { capped = r; break; }
  if (r.reply) freeOk += 1;
}
ok('strop z jedné IP: 12 volání zdarma včetně nečitelného snímku, pak konec', capped && capped.title === 'Dnes už to nepůjde' && freeOk === 6, { freeOk, capped });
const rows = JSON.parse(fs.readFileSync(`${dataA}/phones.json`, 'utf8'));
ok('…a odpověď zdarma se té zkratce vrátila', rows[sha(capped?.id || '')]?.free_used === 0, rows[sha(capped?.id || '')]);
ok('v datech jsou jen otisky, žádná čísla zkratek', Object.keys(rows).every((k) => /^[0-9a-f]{64}$/.test(k)) && !JSON.stringify(rows).includes(id1), Object.keys(rows));

const s0 = claudeSeen[0];
ok('požadavek na Claude: model, úsilí, schéma, bez temperature', s0.path === '/v1/messages' && s0.model === 'claude-haiku-5-5' && s0.fallbacks === undefined && s0.effort === 'low' && s0.fmt === 'json_schema' && !s0.temp && s0.system.includes('Kdo co napsal') && s0.maxTokens === 1500, s0);

// ---- web ----
res = await fetch(`http://127.0.0.1:${A}/`);
const html = await res.text();
ok('web: úvod s tlačítkem a celou adresou pro náhled odkazu', res.status === 200 && html.includes('href="/navod"') && html.includes(`content="http://127.0.0.1:${A}/icons/nahled3.jpg"`) && !html.includes('%APP_URL%') && html.includes('og:title" content="Odepiš, než se urazí"'));
res = await fetch(`http://127.0.0.1:${A}/ucet`);
ok('web: /ucet', res.status === 200 && (await res.text()).includes('ucet.js'));
res = await fetch(`http://127.0.0.1:${A}/predplatne?hotovo=1`);
ok('web: starý odkaz /predplatne vede na nastavení', res.status === 200 && (await res.text()).includes('ucet.js'));
res = await fetch(`http://127.0.0.1:${A}/nastaveni`);
ok('web: /nastaveni', res.status === 200 && (await res.text()).includes('ucet.js'));
res = await fetch(`http://127.0.0.1:${A}/icons/nahled3.jpg`);
ok('web: obrázek k odkazu', res.status === 200 && res.headers.get('content-type') === 'image/jpeg');
res = await fetch(`http://127.0.0.1:${A}/zkratka`, { redirect: 'manual' });
ok('/zkratka bez odkazu z iCloudu → soubor s novou zkratkou', res.status === 302 && res.headers.get('location') === '/blynkr.shortcut', res.headers.get('location'));
for (const name of ['blynkr', 'codepsat']) {
  res = await fetch(`http://127.0.0.1:${A}/${name}.shortcut`);
  const file = Buffer.from(await res.arrayBuffer());
  ok(`soubor ${name}.shortcut: stažení, podepsaný (AEA1)`, res.status === 200 && (res.headers.get('content-disposition') || '').includes(`attachment; filename="${name}.shortcut"`) && file.subarray(0, 4).toString() === 'AEA1', res.headers.get('content-disposition'));
}
res = await fetch(`http://127.0.0.1:${A}/stary/odkaz`);
ok('starý odkaz → stránka 404 s cestou na úvod', res.status === 404 && (await res.text()).includes('Tady nic není'));
res = await fetch(`http://127.0.0.1:${A}/js/main.js`);
ok('stará appka už není', res.status === 404);
ok('stará zkratka (bez verze): z chatů se nic neuložilo a přepis se nevolal', !fs.existsSync(`${dataA}/chats.json`) && !claudeSeen.some((x) => x.task === 'read' || x.task === 'style') && Object.values(rows).every((x) => x.learn === null), claudeSeen.map((x) => x.task));
srvA.kill();

// ================= A2: Stripe bez nastaveného portálu =================
console.log('\n— A2: Stripe bez nastaveného portálu —');
portalConfigured = false;
const A2 = 4191, dataA2 = clean(`${SCRATCH}/data-a2`);
const srvA2 = await start('A2', A2, { ...stripeEnv, CODEPSAT_DATA_DIR: dataA2 });
r = await (await fetch(`http://127.0.0.1:${A2}/api/plan`)).json();
ok('bez portálu web zrušení neslibuje', r.available === true && r.manage === false, r);
srvA2.kill();
portalConfigured = true;

// ================= B: placení vypnuté, odkaz z iCloudu =================
console.log('\n— B: placení vypnuté —');
const B = 4196, dataB = clean(`${SCRATCH}/data-b`);
const ICLOUD = 'https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef';
const srvB = await start('B', B, { CODEPSAT_DATA_DIR: dataB, SHORTCUT_ICLOUD_URL: ICLOUD });
const b = replyFrom(B);
r = await (await fetch(`http://127.0.0.1:${B}/api/status`)).json();
ok('status: placení vypnuté, zkratka z iCloudu', r.billing === false && r.free === null && r.shortcut === 'icloud' && r.shortcutUrl === ICLOUD, r);
res = await fetch(`http://127.0.0.1:${B}/zkratka`, { redirect: 'manual' });
ok('/zkratka → odkaz z iCloudu', res.status === 302 && res.headers.get('location') === ICLOUD);
r = await b(null);
const idB = r.id;
ok('odpověď + číslo zkratky i bez placení', !!r.reply && !!idB && r.title === 'Zkopírováno, stačí vložit', r);
let allOk = true;
for (let i = 0; i < 4; i++) { r = await b(idB); allOk &&= !!r.reply && !r.error; }
ok('bez placení žádný konec zdarma', allOk, r);
r = await b(idB, 'unreadable');
ok('není chat bez placení → jen věta, účet neotvírá', r.error === 'unreadable' && !('url' in r) && r.message === 'Na obrazovce je plocha, ne chat. Otevři konverzaci a podrž tlačítko znovu.', r);
r = await (await fetch(`http://127.0.0.1:${B}/api/plan`)).json();
ok('cena: předplatné nejde', r.available === false && r.free === null && r.manage === false, r);
res = await fetch(`http://127.0.0.1:${B}/api/checkout`, { method: 'POST', body: '{}' });
ok('platba bez Stripu → 503', res.status === 503);
acc = await postJSON(B, '/api/account', { t: 'x' });
ok('účet bez Stripu → 503', acc.status === 503 && acc.body.code === 'billing_off');
res = await fetch(`http://127.0.0.1:${B}/api/stripe/webhook`, { method: 'POST', body: '{}' });
ok('webhook bez Stripu → 404', res.status === 404);
ok('bez placení se nic neukládá', !fs.existsSync(`${dataB}/phones.json`));
srvB.kill();

// ================= C: placení zapnuté, Supabase =================
console.log('\n— C: placení zapnuté, Supabase —');
const C = 4197;
const srvC = await start('C', C, { ...stripeEnv, SUPABASE_URL: `http://127.0.0.1:${SUPA}`, SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test' });
const c = replyFrom(C);
r = await c(null);
const idC = r.id;
ok('1. odpověď přes Supabase', !!r.reply && r.title === 'Zkopírováno · zbývá 1 zdarma', r);
const take = supaSeen.find((x) => x.path === '/rest/v1/rpc/codepsat_take');
ok('…volání codepsat_take: otisk, počet zdarma, klíč jen v apikey', take && take.body.p_id === sha(idC) && take.body.p_free === 2 && take.apikey === 'sb_secret_test' && !take.auth, take);
r = await c(idC, 'unreadable');
const refund = supaSeen.find((x) => x.path === '/rest/v1/rpc/codepsat_refund');
ok('nečitelný snímek → codepsat_refund', r.error === 'unreadable' && refund && refund.body.p_id === sha(idC) && refund.body.p_plus === false, refund);
const tokC = tokenOf(r.url);
t = await postJSON(C, '/api/tone', { t: tokC, tone: 'humor' });
const toneUp = supaSeen.findLast((x) => x.path === '/rest/v1/codepsat_phones?on_conflict=id');
ok('tón přes Supabase: upsert jen id + tone', t.status === 200 && toneUp && JSON.stringify(toneUp.body) === JSON.stringify({ id: sha(idC), tone: 'humor' }) && /merge-duplicates/.test(toneUp.prefer || ''), toneUp);
acc = await postJSON(C, '/api/account', { t: tokC });
const get = supaSeen.findLast((x) => x.method === 'GET');
ok('účet přes Supabase: GET podle otisku, tón humor', acc.status === 200 && acc.body.tone === 'humor' && acc.body.freeLeft === 1 && get.path === `/rest/v1/codepsat_phones?id=eq.${sha(idC)}&select=*`, { acc, get });
r = await c(idC);
ok('odpověď přes Supabase s tónem humor', !!r.reply && replies().at(-1).text.includes('vtipnější'), replies().at(-1).text);
r = await c(idC);
ok('3. odpověď → předplatné', r.error === 'paywall', r);
const tokenC = tokenOf(r.url);
res = await fetch(`http://127.0.0.1:${C}/api/checkout`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ t: tokenC }) });
ok('platba přes Supabase server', res.status === 200);
res = await hook(C, { type: 'checkout.session.completed', data: { object: { id: 'cs_test_1', object: 'checkout.session', mode: 'subscription', subscription: 'sub_1', client_reference_id: sha(idC), metadata: { phone: sha(idC) } } } });
const up = supaSeen.findLast((x) => x.path === '/rest/v1/codepsat_phones?on_conflict=id');
ok('webhook → zápis předplatného do Supabase', res.status === 200 && up && up.body.id === sha(idC) && up.body.stripe_subscription === 'sub_1' && new Date(up.body.plus_until) > new Date() && /merge-duplicates/.test(up.prefer || ''), up);
r = await c(idC);
ok('s předplatným přes Supabase', !!r.reply && /^(Zkopírováno|Jiná odpověď), stačí vložit$|^Víš to líp/.test(r.title), r);
acc = await postJSON(C, '/api/account', { t: tokenC });
ok('účet přes Supabase s předplatným', acc.body.plus === true && acc.body.canManage === true && acc.body.tone === 'humor', acc.body);
res = await hook(C, { type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', object: 'subscription', status: 'canceled', customer: 'cus_1', metadata: {}, items: { data: [] } } } });
const patch = supaSeen.find((x) => x.method === 'PATCH');
r = await c(idC);
ok('zrušení bez metadat → podle ID předplatného', res.status === 200 && patch && patch.path.endsWith('stripe_subscription=eq.sub_1') && patch.body.plus_until === null && r.error === 'paywall', patch);
// zákazník ve Stripu mezitím zmizel → platba to zkusí bez něj
await db.query(`update public.codepsat_phones set stripe_customer = 'cus_smazany' where id = $1`, [sha(idC)]);
res = await postJSON(C, '/api/checkout', { t: tokenC });
const tries = stripeSeen.filter((x) => x.path === '/v1/checkout/sessions').slice(-2);
ok('smazaný zákazník ve Stripu → nová platba bez něj', res.status === 200 && tries[0].form.customer === 'cus_smazany' && !tries[1].form.customer, tries.map((x) => x.form.customer));
srvC.kill();

// ================= D: jako na Railway (proxy, veřejná adresa) =================
console.log('\n— D: jako na Railway —');
const D = 4210, dataD = clean(`${SCRATCH}/data-d`);
const srvD = await start('D', D, { ...stripeEnv, CODEPSAT_DATA_DIR: dataD, RAILWAY_ENVIRONMENT: 'production', RAILWAY_PUBLIC_DOMAIN: 'codepsat-test.up.railway.app', CODEPSAT_PER_IP: '2' });
const d1 = replyFrom(D, { 'x-real-ip': '203.0.113.1', 'x-forwarded-for': '203.0.113.1' });
const d2 = replyFrom(D, { 'x-real-ip': '203.0.113.2', 'x-forwarded-for': '203.0.113.2' });
await d1(null); await d1(null);
r = await d1(null);
ok('IP z hlavičky proxy: strop pro jednu adresu', r.error === 'ip_cap', r);
r = await d2(null);
ok('…jiná adresa jede dál', !!r.reply, r);
r = await d2(null, 'unreadable');
ok('odkazy vedou na veřejnou adresu z Railway', String(r.url).startsWith('https://codepsat-test.up.railway.app/ucet?z=plocha#t='), r);
srvD.kill();


// ================= O: ochrana proti zneužití (síť, nové zkratky, hodinový strop, ostatní /api) =================
console.log('\n— O: ochrana proti zneužití —');
{
  const O = 4226, dataO = clean(`${SCRATCH}/data-o`);
  const srvO = await start('O', O, { ...stripeEnv, CODEPSAT_DATA_DIR: dataO, RAILWAY_ENVIRONMENT: 'production', CODEPSAT_FREE: '50', CODEPSAT_NEW_PER_IP: '2', CODEPSAT_HOUR_CAP: '5', CODEPSAT_API_PER_IP: '3' });
  const from = (ip) => replyFrom(O, { 'x-real-ip': ip, 'x-forwarded-for': ip });
  const v4 = from('198.51.100.7');
  const a1 = await v4(null); const a2 = await v4(null); const a3 = await v4(null);
  ok('nové zkratky: z jedné sítě nejvýš 2 za den, třetí neprojde a nedostane číslo', !!a1.id && !!a2.id && a3.error === 'ip_cap' && !a3.id && !a3.reply, [a1.error, a2.error, a3]);
  // vymyšlená čísla zkratek nesmí obejít NEW_PER_IP ani souběhem, ani přes pozvánku, ani pálit volání AI
  const linkTone = await (await fetch(`http://127.0.0.1:${O}/api/link`, { method: 'POST', headers: { 'x-codepsat-id': 'vymyslene_cislo_s_tonem_1', 'x-real-ip': '198.51.100.9' } })).json();
  await fetch(`http://127.0.0.1:${O}/api/tone`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': '198.51.100.9' }, body: JSON.stringify({ t: linkTone.t, tone: 'flirt' }) });
  const nTone = claudeSeen.length;
  const own3 = await v4('vymyslene_cislo_s_tonem_1');
  ok('…vymyšlené číslo s předem nastaveným tónem nevolá AI a skončí na ip_cap', own3.error === 'ip_cap' && !own3.reply && claudeSeen.length === nTone, [own3, claudeSeen.length - nTone]);
  const v4w = replyFrom(O, { 'x-real-ip': '198.51.100.7', 'x-forwarded-for': '198.51.100.7', 'x-codepsat-siroky': '1' });
  const nRace = claudeSeen.length;
  const [race1, race2] = await Promise.all([v4w('vymyslene_soubeh_zkratka_1', 'ok', { reply: 'r1' }), v4w('vymyslene_soubeh_zkratka_1', 'ok', { reply: 'r2' })]);
  ok('…dva souběžné požadavky s vymyšleným číslem limit neobejdou a AI se nevolá', race1.error === 'ip_cap' && race2.error === 'ip_cap' && !race1.reply && !race2.reply && claudeSeen.length === nRace, [race1, race2, claudeSeen.length - nRace]);
  const own1 = await v4('vymyslene_cislo_zkratky_1');
  ok('…vymyšlené číslo zkratky (server ho nevydal) limit nových zkratek neobejde', own1.error === 'ip_cap' && !own1.reply, own1);
  const { codeOf } = await import(`${APP}/lib/invites.mjs`);
  const linkOwn = await (await fetch(`http://127.0.0.1:${O}/api/link`, { method: 'POST', headers: { 'x-codepsat-id': 'vymyslene_cislo_zkratky_1', 'x-real-ip': '198.51.100.8' } })).json();
  await fetch(`http://127.0.0.1:${O}/api/account`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': '198.51.100.8', cookie: `codepsat_p=${codeOf(sha(a1.id))}` }, body: JSON.stringify({ t: linkOwn.t }) });
  const own2 = await v4('vymyslene_cislo_zkratky_1');
  ok('…ani po pozvánce k zamítnutému vymyšlenému číslu', own2.error === 'ip_cap' && !own2.reply, own2);
  const b1 = await from('2001:db8:7:7::a')(null); const b2 = await from('2001:db8:7:7:1::b')(null); const b3 = await from('2001:db8:7:7:ffff::c')(null);
  ok('…IPv6: jiná adresa ze stejné /64 je pořád stejná síť', !!b1.id && !!b2.id && b3.error === 'ip_cap' && !b3.id, [b1.error, b2.error, b3]);
  const c1 = await from('2001:db8:7:8::a')(null);
  ok('…jiná /64 je jiná síť', !!c1.id && !!c1.reply && !c1.error, c1);
  const h = await from('203.0.113.50')(a1.id);
  ok('hodinový strop pro všechny odpovědi zdarma: šestá v hodině neprojde', h.error === 'hour_cap' && /Teď je toho moc/.test(h.title) && !h.reply, h);
  const acc = async (ip) => (await fetch(`http://127.0.0.1:${O}/api/account`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': ip }, body: '{}' })).status;
  const st = [await acc('192.0.2.9'), await acc('192.0.2.9'), await acc('192.0.2.9'), await acc('192.0.2.9')];
  ok('ostatní /api: z jedné sítě nejvýš 3 za 10 minut, čtvrtý dostane 429', st[3] === 429 && st.slice(0, 3).every((x) => x !== 429), st);
  ok('…jiná síť jede dál', (await acc('192.0.2.10')) !== 429);
  const sts = await Promise.all([1, 2, 3, 4, 5].map(() => fetch(`http://127.0.0.1:${O}/api/status`, { headers: { 'x-real-ip': '192.0.2.9' } }).then((x) => x.status)));
  ok('…stav serveru se nebrzdí', sts.every((x) => x === 200), sts);
  srvO.kill();
}

// ================= Q: dvojí platba a pozdní události ze Stripu =================
console.log('\n— Q: dvojí platba a pořadí událostí ze Stripu —');
{
  const Q = 4230;
  const srvQ = await start('Q', Q, { ...stripeEnv, CODEPSAT_DATA_DIR: clean(`${SCRATCH}/data-q`), CODEPSAT_FREE: '1' });
  const q = replyFrom(Q);
  const one = await q(null);
  const wall = await q(one.id);
  const tq = tokenOf(wall.url);
  ok('Q: po jediné odpovědi zdarma odkaz na předplatné', !!one.reply && wall.error === 'paywall' && !!tq, [one, wall]);
  const posts = () => stripeSeen.filter((x) => x.path === '/v1/checkout/sessions' && x.method === 'POST').length;
  const n0 = posts();
  const c1 = await postJSON(Q, '/api/checkout', { t: tq });
  const c2 = await postJSON(Q, '/api/checkout', { t: tq });
  ok('dvakrát Předplatit (druhá karta, tlačítko zpět): stejná rozdělaná platba, ne druhá', c1.status === 200 && c2.status === 200 && c2.body.url === c1.body.url && posts() - n0 === 1, [c1, c2, posts() - n0]);
  sessionStatus = 'complete'; // zaplaceno, webhook zatím nedorazil
  const c3 = await postJSON(Q, '/api/checkout', { t: tq });
  ok('…zaplaceno, webhook ještě nedorazil: podruhé platit nejde', c3.status === 409 && c3.body.code === 'already' && posts() - n0 === 1, c3);
  const pulled = await postJSON(Q, '/api/account', { t: tq });
  ok('…předplatné se zapne hned po návratu z platby, bez čekání na webhook', pulled.body.plus === true, pulled.body);
  await hook(Q, { type: 'checkout.session.completed', data: { object: { id: 'cs_test_1', object: 'checkout.session', mode: 'subscription', subscription: 'sub_1', client_reference_id: sha(one.id), metadata: { phone: sha(one.id) } } } });
  let acc = await postJSON(Q, '/api/account', { t: tq });
  ok('…po webhooku předplatné běží', acc.body.plus === true, acc.body);
  // stará událost „created“ (ještě nezaplaceno) doručená až po zaplacení, třeba po výpadku serveru při nasazení
  const late = await hook(Q, { type: 'customer.subscription.created', data: { object: { id: 'sub_1', object: 'subscription', status: 'incomplete', customer: 'cus_1', metadata: { phone: sha(one.id) }, items: { data: [] } } } }, 'whsec_test', { stale: true });
  acc = await postJSON(Q, '/api/account', { t: tq });
  ok('pozdě doručená stará událost ze Stripu předplatné nevezme', late.status === 200 && acc.body.plus === true, acc.body);
  // běží nové předplatné sub_2, pak dorazí konec starého sub_1
  await hook(Q, { type: 'customer.subscription.updated', data: { object: { id: 'sub_2', object: 'subscription', status: 'active', customer: 'cus_1', metadata: { phone: sha(one.id) }, items: { data: [{ current_period_end: end30 }] } } } });
  await hook(Q, { type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', object: 'subscription', status: 'canceled', customer: 'cus_1', metadata: { phone: sha(one.id) }, items: { data: [] } } } });
  acc = await postJSON(Q, '/api/account', { t: tq });
  const after = await q(one.id);
  ok('konec starého předplatného nevypne nové, které běží', acc.body.plus === true && !!after.reply && !after.error, [acc.body, after]);
  srvQ.kill();
}

// ================= P: šetrné vypnutí při nasazení, obří obrázek =================
console.log('\n— P: vypnutí a obří obrázek —');
{
  const P = 4227;
  const srvP = await start('P', P, { CODEPSAT_DATA_DIR: clean(`${SCRATCH}/data-p`) });
  // rozepsaná odpověď se při SIGTERM dopíše, pak server skončí a nové požadavky už nebere
  const slow = replyFrom(P)(null, 'ok', { reply: 'dopsano', replyDelay: 1500 });
  await sleep(300);
  srvP.kill('SIGTERM');
  const done = await slow;
  await sleep(600);
  let refused = false;
  try { await fetch(`http://127.0.0.1:${P}/api/status`); } catch { refused = true; }
  ok('SIGTERM: rozepsaná odpověď se dopíše, pak server skončí', done.reply === 'dopsano' && srvP.exitCode === 0 && refused, [done, srvP.exitCode, refused]);

  const P2 = 4228;
  const srvP2 = await start('P2', P2, { CODEPSAT_DATA_DIR: clean(`${SCRATCH}/data-p2`) });
  const sharp = (await import('sharp')).default;
  const huge = await sharp({ create: { width: 7000, height: 6000, channels: 3, background: '#ffffff' } }).png().toBuffer();
  const n = claudeSeen.length;
  const r2 = await (await fetch(`http://127.0.0.1:${P2}/api/reply`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: huge })).json();
  ok('obrázek přes 40 Mpx se odmítne a k AI nejde', r2.error === 'too_large' && !r2.reply && claudeSeen.length === n, [r2, huge.length]);
  srvP2.kill();
}

// ================= E: učení, přepisy v Postgresu =================
console.log('\n— E: učení z chatů, Supabase —');
const E = 4200;
const srvE = await start('E', E, { ...stripeEnv, CODEPSAT_FREE: '50', CODEPSAT_PER_IP: '0', SUPABASE_URL: `http://127.0.0.1:${SUPA}`, SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test' });
const e3 = replyFrom(E, { 'x-codepsat-verze': '5' });
const eOld = replyFrom(E);
const chatsOf = async (id) => (await db.query('select * from public.codepsat_chats where phone = $1 order by id', [sha(id)])).rows;
const phoneOf = (id) => sqlRow('select * from public.codepsat_phones where id = $1', [sha(id)]);
const tokenFor = async (send, id) => tokenOf((await send(id, 'unreadable')).url);
const me = (text) => ({ from: 'me', text }); const them = (text) => ({ from: 'them', text });

// stará zkratka: odpovídá, ale nic neukládá
r = await eOld(null, 'ok', { messages: [them('cau'), me('no cau')] });
const idOld = r.id;
await sleep(300);
ok('stará zkratka: odpověď ano, učení prázdné, žádný přepis', !!r.reply && (await phoneOf(idOld)).learn === null && (await chatsOf(idOld)).length === 0);
let tk = await tokenFor(eOld, idOld);
acc = await postJSON(E, '/api/account', { t: tk });
ok('…v nastavení je učení vidět a vypnuté', acc.body.learn && acc.body.learn.on === false && acc.body.learn.chats === 0 && acc.body.learn.style === null, acc.body.learn);
// a jde tam zapnout ručně, i se starou zkratkou
let l = await postJSON(E, '/api/learn', { t: tk, on: true });
ok('…a jde zapnout ručně', l.status === 200 && l.body.learn.on === true, l);
await eOld(idOld, 'ok', { messages: [them('tak co'), me('nic moc')] });
ok('…potom se přepis uloží', await logged('E', /učení: uložený přepis/g, 1) && (await chatsOf(idOld)).length === 1);

// nová zkratka: první podržení zapne učení
let t0 = Date.now();
r = await e3(null, 'ok', { messages: [them('ahoj, tady Petra'), me('cau petro, jak se mas'), them('supr, piš mi na 777 123 456 nebo petra@example.com'), them('a mrkni na https://example.com/x a @petra.k')], names: ['Petra', 'petro'], reply: 'jasny petro, napisu ti na 777 123 456', readDelay: 1500, app: 'whatsapp' });
const took = Date.now() - t0;
const idE = r.id;
ok('nová zkratka: odpověď nečeká na přepis (přepis trvá 1,5 s)', !!r.reply && took < 900, took);
ok('…učení se samo zapnulo', (await phoneOf(idE)).learn === true && !!(await phoneOf(idE)).learn_at);
ok('…přepis v tu chvíli ještě není', (await chatsOf(idE)).length === 0);
ok('…a pak se uloží', await logged('E', /učení: uložený přepis/g, 2));
let rowsE = await chatsOf(idE);
ok('přepis: kdo co napsal, celý i se jmény a čísly, nahoře z jakého zařízení', rowsE.length === 1 && rowsE[0].chat === 'zařízení: iPhone nebo iPad\nprotějšek: ahoj, tady Petra\njá: cau petro, jak se mas\nprotějšek: supr, piš mi na 777 123 456 nebo petra@example.com\nprotějšek: a mrkni na https://example.com/x a @petra.k', rowsE[0]);
ok('…návrh taky celý, appka, tón, model a verze zadání', rowsE[0].reply === 'jasny petro, napisu ti na 777 123 456' && rowsE[0].app === 'whatsapp' && rowsE[0].kind === 'chat' && rowsE[0].tone === 'auto' && rowsE[0].model === 'claude-haiku-5-5' && /^\d{4}-\d\d-\d\d[a-z]?$/.test(rowsE[0].prompt) && rowsE[0].sent === null && rowsE[0].outcome === null && rowsE[0].sides_ok === true, rowsE[0]);
const dump = JSON.stringify((await db.query('select * from public.codepsat_phones')).rows);
ok('v tom, co se o jeho psaní posílá k AI, není jméno, číslo ani e-mail', dump.includes(sha(idE)) && !/petra|petro|777|example\.com/i.test(dump.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '').replace(/[0-9a-f]{40,}/g, '')), dump.match(/.{30}(petra|petro|777|example\.com).{30}/i)?.[0]);
const rd = claudeSeen.findLast((x) => x.task === 'read');
ok('přepis: nízké úsilí, stejný snímek, v zadání je i navržená odpověď', rd.effort === 'low' && rd.maxTokens === 4000 && rd.media === 'image/png' && rd.text.includes('jasny petro') && rd.fmt === 'json_schema' && !rd.temp, rd);

// druhé podržení ve stejném chatu: jiný nápad; v jiném chatu se staré návrhy nesmí objevit
{
  const chat = { messages: [them('co delas o vikendu'), me('uz se tesim domu'), them('a nechces zajit na kafe?')], reply: 'prvni navrh', other: 'uplne jiny napad' };
  let c = replies().length;
  const rr = await e3(null, 'ok', chat); const id = rr.id;
  ok('první podržení: jedno volání bez starých návrhů', rr.reply === 'prvni navrh' && replies().length === c + 1 && !replies().at(-1).text.includes('nesedly'), rr);
  c = claudeSeen.length;
  let x = await e3(id, 'ok', chat);
  let two = claudeSeen.slice(c).filter((y) => y.task !== 'read');
  ok('stejný chat znovu: přijde jiný nápad, napsaný z textu', x.reply === 'uplne jiny napad' && /^(Jiná odpověď|Víš to líp)/.test(x.title) && two.at(-1).task === 'text' && two.at(-1).roles.at(-1).includes('prvni navrh') && !two.some((y) => y.media && y.text.includes('prvni navrh')), { x, two: two.map((y) => [y.task, y.text]) });
  ok('…a počítá se jako jedna odpověď', (await phoneOf(id)).free_used === 2);
  c = claudeSeen.length;
  await e3(id, 'ok', chat);
  two = claudeSeen.slice(c).filter((y) => y.task === 'text');
  ok('třetí podržení zná oba předchozí návrhy', two.length === 1 && two[0].roles.at(-1).includes('prvni navrh') && two[0].roles.at(-1).includes('uplne jiny napad'), two);
  x = await e3(id, 'ok', { messages: [them('posli mi prosim ten soubor'), me('hned to bude')], reply: 'uz to letim poslat', other: 'SMES' });
  ok('jiný chat hned potom: běžná odpověď, žádná směs', x.reply === 'uz to letim poslat', x);
  x = await e3(id, 'ok', { messages: [them('posli mi prosim ten soubor'), me('hned to bude'), them('diky, uz to mam')], reply: 'neni zac', other: 'SMES' });
  ok('stejný chat, ale přibyla zpráva: běžná odpověď', x.reply === 'neni zac', x);
  x = await e3(null, 'ok', { messages: [them('Půjdeme ven?'), me('kdyz prestane prset')], reply: 'Tak v osm, těším se. 😂' });
  ok('styl se srovná podle jeho zpráv', x.reply === 'tak v osm, tesim se', x);
  await logged('E', /učení: uložený přepis/g, 8);
}

// co člověk opravdu poslal
const idS = (await e3(null, 'ok', { messages: [them('co delas vecer'), me('asi nic'), them('nechces nekam zajit?')], reply: 'jasne, v osm u kina?' })).id;
await logged('E', /učení: uložený přepis/g, 9);
await e3(idS, 'ok', { messages: [me('asi nic'), them('nechces nekam zajit?'), me('Jasně, v osm u kina'), them('platí')], reply: 'super tesim se' });
await logged('E', /učení: uložený přepis/g, 10);
await e3(idS, 'ok', { messages: [me('jasně, v osm u kina'), them('platí'), me('super moc se tesim'), them('ja taky')], reply: 'vezmu popcorn' });
// chat kamaráda (fotka jeho telefonu nebo jeho screenshot): nadpis to řekne, uloží se, ale nic se z něj neučí
{
  const f = await e3(null, 'ok', { messages: [them('co mam odepsat?'), me('nevim')], reply: 'pro kamose', cizi: 'ano' });
  await new Promise((res) => setTimeout(res, 700));
  const rowsF = await logged('E', /uložené bez učení \(kamarad\)/g, 1) ? await chatsOf(f.id) : [];
  ok('chat kamaráda: nadpis „Ať kamarád odepíše“ (nic se nevkládá), uloží se, ale nic se z něj neučí', f.reply === 'pro kamose' && /^Ať kamarád odepíše/.test(f.title) && !/vložit/.test(f.title) && rowsF.length === 1 && rowsF[0].kind === 'kamarad' && !(await phoneOf(f.id)).style, [f, rowsF]);
}
await logged('E', /učení: uložený přepis/g, 11);
await e3(idS, 'ok', { messages: [them('platí'), me('super moc se tesim'), them('ja taky'), me('pockej volal mi sef'), them('ok')], reply: 'uz jsem tu' });
await logged('E', /učení: uložený přepis/g, 12);
let rs = await chatsOf(idS);
ok('poslal návrh (jen jinak velká písmena a háčky) → sent', rs[0]?.outcome === 'sent' && rs[0].sent === 'Jasně, v osm u kina', rs[0]);
ok('upravil návrh → edited', rs[1]?.outcome === 'edited' && rs[1].sent === 'super moc se tesim', rs[1]);
ok('napsal něco jiného → own', rs[2]?.outcome === 'own' && rs[2].sent === 'pockej volal mi sef', rs[2]);
ok('poslední ještě neznáme', rs[3]?.outcome === null, rs[3]);
let st = (await phoneOf(idS)).style;
ok('ukázky stylu: vlastní zprávy ano, naše návrhy ne', st.samples.includes('asi nic') && st.samples.includes('super moc se tesim') && !st.samples.some((x) => /osm u kina/i.test(x)), st.samples);

// rychlé čtení nesedí s přepisem
await e3(idS, 'ok', { messages: [them('uplne jiny chat tady'), me('moje vlastni zprava')], last: [me('uplne jiny chat tady')] });
await logged('E', /NESEDÍ/g, 1);
ok('když si rychlé čtení splete strany, je to v datech vidět', (await chatsOf(idS)).at(-1).sides_ok === false);

// citlivý chat se neukládá, obrazovka bez zpráv ano, ale neučí se z ní
let n = (await chatsOf(idS)).length;
const stBefore = JSON.stringify((await phoneOf(idS)).style);
await e3(idS, 'ok', { messages: [them('mam depku'), me('tajna vec o zdravi')], private: true });
ok('citlivý chat: odpověď přišla, uložilo se nic', await logged('E', /citlivý chat, nic se neuložilo/g, 1) && (await chatsOf(idS)).length === n && JSON.stringify((await phoneOf(idS)).style) === stBefore);
await e3(idS, 'ok', { kind: 'profil', messages: [] });
n += 1;
ok('profil na seznamce se uloží, ale neučí se z něj', await logged('E', /uložené bez učení \(profil\)/g, 1) && (await chatsOf(idS)).length === n && JSON.stringify((await phoneOf(idS)).style) === stBefore);
await e3(idS, 'ok', { readFail: true });
ok('chyba přepisu odpovědi nevadí, jen je v logu', await logged('E', /učení chyba:/g, 1) && (await chatsOf(idS)).length === n);

// styl: po 8 vlastních zprávách
const many = ['jj', 'no to jo', 'tak zejtra xd', 'nn to nejde', 'mega hustý', 'proc ne', 'uz letim', 'dej vedet', 'hele a co vikend'];
const idY = (await e3(null, 'ok', { messages: many.map(me), reply: 'ok' })).id;
await logged('E', /styl obnovený/g, 1);
let ph = await phoneOf(idY);
ok('po 8 vlastních zprávách vznikne popis stylu', ph.style?.text === 'Píšeš krátce a malými písmeny.' && ph.style.gender === 'zena' && ph.style.fresh === 0 && ph.style.samples.length === 9, ph.style);
const sy = claudeSeen.findLast((x) => x.task === 'style');
ok('…model dostal jen jeho zprávy', sy.text.includes('„jj“') && !sy.text.includes('„ok“') && sy.effort === 'low', sy.text);
const savedY = (logs.E.match(/učení: uložený přepis/g) || []).length;
await e3(idY, 'ok', { messages: [them('nova zprava')] });
let q = replies().at(-1).text;
ok('další odpověď styl zná: popis, rod a ukázky', q.includes('Takhle uživatel obvykle píše') && q.includes('Píšeš krátce a malými písmeny.') && q.includes('v ženském rodě') && q.includes('- „hele a co vikend“') && q.includes('- „uz letim“'), q);
tk = await tokenFor(e3, idY);
await logged('E', /učení: uložený přepis/g, savedY + 1);
acc = await postJSON(E, '/api/account', { t: tk });
ok('nastavení ukazuje naučený styl a počet chatů', acc.body.learn.on === true && acc.body.learn.style === 'Píšeš krátce a malými písmeny.' && acc.body.learn.chats === 2, acc.body.learn);
ok('…i jak na co reaguje, bez prázdných a bez vět o smíchu', JSON.stringify(acc.body.learn.reacts) === JSON.stringify([{ na: 'vtip', jak: 'popíchneš, krátce' }, { na: 'flirt', jak: 'vrátíš to otázkou' }]), acc.body.learn.reacts);

// vypnutí
const before2 = (await chatsOf(idS)).length;
l = await postJSON(E, '/api/learn', { t: tamper(tk), on: false });
ok('učení: podvržený lístek → 400', l.status === 400 && l.body.code === 'bad_token', l);
l = await postJSON(E, '/api/learn', { t: tk, on: 'ne' });
ok('učení: nesmyslná hodnota → 400', l.status === 400 && l.body.code === 'bad_value', l);
l = await postJSON(E, '/api/learn', { t: tk, on: false });
ph = await phoneOf(idY);
ok('vypnutí: smaže přepisy i styl', l.status === 200 && l.body.learn.on === false && l.body.learn.chats === 0 && ph.learn === false && ph.learn_at === null && ph.style === null && (await chatsOf(idY)).length === 0, { l, ph });
ok('…jen té jedné zkratce', (await chatsOf(idS)).length === before2);
const reads = claudeSeen.filter((x) => x.task === 'read').length;
await e3(idY, 'ok', { messages: [me('tohle se neulozi')] });
await sleep(300);
ok('po vypnutí: odpověď ano, přepis ani styl ne, a samo se to nezapne', !replies().at(-1).text.includes('obvykle píše') && claudeSeen.filter((x) => x.task === 'read').length === reads && (await chatsOf(idY)).length === 0 && (await phoneOf(idY)).learn === false);
l = await postJSON(E, '/api/learn', { t: tk, on: true });
ok('znovu zapnout jde', l.body.learn.on === true && (await phoneOf(idY)).learn === true, l);
// vypnutí uprostřed přepisu
await e3(idY, 'ok', { messages: [me('rozdelana zprava')], readDelay: 700 });
await sleep(150);
await postJSON(E, '/api/learn', { t: tk, on: false });
await sleep(1200);
ok('vypnutí uprostřed přepisu: nic po něm nezůstane', (await chatsOf(idY)).length === 0 && (await phoneOf(idY)).style === null);

// zápisník o lidech: co si z chatů pamatuje, je vidět v nastavení a jde to po jednom smazat
{
  const saved = () => (logs.E.match(/učení: uložený přepis/g) || []).length;
  const chat = async (id, data) => { const n = saved(); const x = await e3(id, 'ok', data); await logged('E', /učení: uložený přepis/g, n + 1); return x; };
  const karel = { title: 'Karel Dub', app: 'whatsapp', messages: [them('pujcim ti tu vrtacku'), me('super diky')], veci: [{ co: 'půjčí ti vrtačku', kdy: 'plati', den: '' }] };
  const { id } = await chat(null, karel);
  await chat(id, { title: 'Bára', app: 'whatsapp', messages: [them('v patek mam ples'), me('jee to si uzij')], veci: [{ co: 'má ples', kdy: 'plati', den: '' }] });
  const t = await tokenFor(e3, id);
  const people = async () => (await postJSON(E, '/api/account', { t })).body.learn.people;
  const list = await people();
  ok('nastavení ukazuje, koho si pamatuje a co o něm ví', list.length === 2 && list.map((x) => `${x.kdo}, ${x.kde.join()}: ${x.veci.join()}`).sort().join(' | ') === 'Bára, WhatsApp: má ples | Karel Dub, WhatsApp: půjčí ti vrtačku', list);
  await chat(id, { ...karel, messages: [...karel.messages, them('ahoj')], situace: '[Karel Dub, WhatsApp] zdraví', reply: 'kdy se stavim pro tu vrtacku?' });
  ok('…a při dalším chatu s ním to AI ví', replies().at(-1).text.includes('- Karel Dub (WhatsApp): půjčí ti vrtačku'), replies().at(-1).text.slice(0, 700));
  const drop = (body) => postJSON(E, '/api/forget', body);
  const who = list.find((x) => x.kdo === 'Karel Dub').id;
  let x = await drop({ t: tamper(t), id: who });
  ok('zapomenout člověka: podvržený lístek → 400', x.status === 400 && x.body.code === 'bad_token', x);
  x = await drop({ t });
  ok('…bez člověka → 400', x.status === 400 && x.body.code === 'bad_value', x);
  x = await drop({ t, id: 'nikdo' });
  ok('…neznámý člověk nic nesmaže', x.status === 200 && x.body.learn.people.length === 2, x);
  x = await drop({ t, id: who });
  ok('…zmizí jen on, i z databáze', x.status === 200 && x.body.learn.people.map((y) => y.kdo).join() === 'Bára' && (await phoneOf(id)).style.lide.length === 1 && x.body.learn.chats === 3, [x, (await phoneOf(id)).style]);
  await chat(id, { ...karel, messages: [...karel.messages, them('ahoj'), them('jsi tam?')], veci: [] });
  ok('…a AI o něm od té chvíle neví', !replies().at(-1).text.includes('vrtačku') && replies().at(-1).text.includes('má ples'), replies().at(-1).text.slice(0, 700));
  ok('v logu serveru nejsou jména ani poznámky ze zápisníku', !/Karel Dub|Bára|vrtačku|má ples/.test(logs.E), logs.E.match(/.{40}(Karel Dub|Bára|vrtačku|má ples).{40}/)?.[0]);
}

// víc podržení naráz: přepisy jedné zkratky jdou po sobě a nic se neztratí
const idM = (await e3(null, 'ok', { messages: [me('prvni vec')], readDelay: 200 })).id;
await Promise.all([e3(idM, 'ok', { messages: [me('druha vec')], readDelay: 200 }), e3(idM, 'ok', { messages: [me('treti vec')], readDelay: 50 })]);
await sleep(1200);
ph = await phoneOf(idM);
ok('tři podržení rychle po sobě: tři přepisy a všechny ukázky', (await chatsOf(idM)).length === 3 && ['prvni vec', 'druha vec', 'treti vec'].every((x) => ph.style.samples.includes(x)), ph.style);

ok('v logu není obsah žádného chatu', !/petr|kina|depk|zdravi|zejtra|popcorn|777/i.test(logs.E), logs.E.match(/.*(petr|kina|depk|zdravi|zejtra|popcorn|777).*/i)?.[0]);
ok('log na začátku píše, že se učí a kdy se to maže', /učení:\s+z přepisů chatů, po 365 dnech se smažou/.test(logs.E));
// koření: smích píše v jedné zprávě z devíti. Po odpovědi se smíchem ho další nedostane, i kdyby ho AI napsala.
{
  const idK = (await e3(null, 'ok', { messages: many.map(me), reply: 'ok' })).id; // čerstvá zkratka, ať se nepletou počty chatů jinde
  for (let i = 0; i < 100 && !(await phoneOf(idK)).style?.text; i += 1) await sleep(50);
  const joke = (await e3(idK, 'ok', { messages: [them('tak co ta zkouska')], reply: 'jo xd dala jsem to' })).reply;
  const next = (await e3(idK, 'ok', { messages: [them('gratuluju')], reply: 'dik xd' })).reply;
  const both = replies().slice(-2).map((x) => /nedávej smích/.test(x.text));
  ok('smích projde jen v odpovědi, kde být smí, a ve dvou po sobě nikdy', /xd/.test(joke) === !both[0] && !(/xd/.test(joke) && /xd/.test(next)) && (/xd/.test(joke) ? both[1] && next === 'dik' : true), { joke, next, both });
  for (const word of ['tuff', 'tuff']) await e3(idK, 'ok', { messages: [them(`zprava ${Math.random()}`)], reply: `to je ${word}` });
  await e3(idK, 'ok', { messages: [them('a dneska?')], reply: 'jeste nevim' });
  ok('slovo ze dvou posledních odpovědí se do další nehodí', /znovu je nepoužívej, leda by o nich byla řeč v tomhle chatu: „tuff“/.test(replies().at(-1).text), replies().at(-1).text);
}
srvE.kill();

// staré přepisy se mažou
{
  const { createPhones } = await import(`${APP}/lib/phones.mjs`);
  await db.query(`insert into public.codepsat_chats (phone, chat, created_at) values ($1, 'já: loni', now() - interval '366 days'), ($1, 'já: letos', now() - interval '364 days')`, [sha(idM)]);
  const total = (await chatsOf(idM)).length;
  Object.assign(process.env, { SUPABASE_URL: `http://127.0.0.1:${SUPA}`, SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test' });
  const store = await createPhones({ dataDir: '/nikde' });
  await store.chats.purge(new Date(Date.now() - 365 * 86400e3).toISOString());
  const left = (await chatsOf(idM)).map((x) => x.chat);
  ok('přepis starší než rok se smaže, mladší ne', !left.includes('já: loni') && left.includes('já: letos') && left.length === total - 1, left);
  delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY;
}

// ================= F: databáze, kde nové schema.sql ještě neproběhlo =================
for (const v of [2, 1]) {
  console.log(`\n— F${v}: server nad starší databází (schéma ${v}) —`);
  const port = 4200 + v;
  const oldDb = await database(path.join(path.dirname(fileURLToPath(import.meta.url)), `fixtures/schema-${v}.sql`));
  const { server: oldSupa } = supabase(oldDb, 4203 + v);
  const srvF = await start(`F${v}`, port, { ...stripeEnv, SUPABASE_URL: `http://127.0.0.1:${4203 + v}`, SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test' });
  const f = replyFrom(port, { 'x-codepsat-verze': '5' });
  const seenBefore = claudeSeen.filter((x) => x.task !== 'reply').length;
  r = await f(null, 'ok', { messages: [me('ahoj')] });
  ok('nová zkratka nad starou databází: odpověď normálně přijde', !!r.reply && r.title === 'Zkopírováno · zbývá 1 zdarma' && !!r.id, r);
  await sleep(300);
  ok('…nic se neukládá ani nepřepisuje', claudeSeen.filter((x) => x.task !== 'reply').length === seenBefore && !/chyba|úložiště \(/.test(logs[`F${v}`]), logs[`F${v}`]);
  tk = await tokenFor(f, r.id);
  acc = await postJSON(port, '/api/account', { t: tk });
  ok('…nastavení funguje a učení v něm není', acc.status === 200 && acc.body.learn === null && acc.body.freeLeft === 1, acc);
  t = await postJSON(port, '/api/tone', { t: tk, tone: 'flirt' });
  ok(v === 2 ? '…tón se uloží' : '…tón ohlásí chybu a poradí schema.sql', v === 2 ? t.status === 200 : t.status === 502 && /spusť znovu supabase\/schema\.sql/.test(logs.F1), t);
  srvF.kill(); oldSupa.close();
}

// ================= G: učení bez Supabase (soubory) =================
console.log('\n— G: učení v souborech —');
const G = 4206, dataG = clean(`${SCRATCH}/data-g`);
const srvG = await start('G', G, { ...stripeEnv, CODEPSAT_FREE: '50', CODEPSAT_DATA_DIR: dataG });
const g = replyFrom(G, { 'x-codepsat-verze': '5' });
r = await g(null, 'ok', { messages: many.map(me), names: [] });
const idG = r.id;
await logged('G', /styl obnovený/g, 1);
const files = () => ({ phones: JSON.parse(fs.readFileSync(`${dataG}/phones.json`, 'utf8')), chats: JSON.parse(fs.readFileSync(`${dataG}/chats.json`, 'utf8')) });
ok('přepis i styl v souborech', files().chats.length === 1 && files().phones[sha(idG)].style.text === 'Píšeš krátce a malými písmeny.', files());
tk = await tokenFor(g, idG);
l = await postJSON(G, '/api/learn', { t: tk, on: false });
ok('vypnutí smaže i soubory', l.body.learn.on === false && files().chats.length === 0 && files().phones[sha(idG)].style === null);
srvG.kill();

// ================= R: rychlost =================
console.log('\n— R: rychlost —');
const R = 4199, dataR = clean(`${SCRATCH}/data-r`);
const srvR = await start('R', R, { ...stripeEnv, CODEPSAT_FREE: '6', CODEPSAT_DATA_DIR: dataR });
const ptej = replyFrom(R);
const timed = async (...x) => { const t = Date.now(); const o = await ptej(...x); return { ...o, ms: Date.now() - t }; };
const M = (t) => [{ from: 'them', text: t }];
r = await timed(null, 'ok', { messages: M('kam pujdem v patek'), reply: 'tak "treba" do kina, ok?', slowTail: 1500 });
const idR = r.id;
ok('odpověď s uvozovkami odejde, než model dopíše zbytek', r.reply === 'tak "treba" do kina, ok?' && r.ms < 1000, r);
ok('odpověď s krátkým rozmyšlením a vedle ní rychlé čtení, zadání se pamatuje hodinu', replies().at(-1).thinking === undefined && claudeSeen.filter(isQuick).length > 0, replies().at(-1));
{
  const L3 = [{ side: 'vlevo', from: 'them', text: 'cas a rychlost' }];
  let o = await timed(null, 'ok', { last: L3, reply: 'rozmyslena', fastReply: 'rychla', thinkDelay: 600 });
  ok('rozmyšlená odpověď má přednost, když to stihne', o.reply === 'rozmyslena', o);
  const t = Date.now(); o = await timed(null, 'ok', { last: L3, reply: 'rozmyslena', fastReply: 'rychla', thinkDelay: 12000 });
  ok('když rozmýšlení trvá dlouho, po 4,5 s odejde rychlá', o.reply === 'rychla' && Date.now() - t > 4000 && Date.now() - t < 5600, [o, Date.now() - t]);
}
{
  const srvQ = await start('Q', 4188, { ...stripeEnv, CODEPSAT_THINK: '', CODEPSAT_DATA_DIR: clean(`${SCRATCH}/data-q`) });
  const n = claudeSeen.length; const t = Date.now();
  const o = await replyFrom(4188)(null, 'ok', { last: [{ side: 'vlevo', from: 'them', text: 'bez rozmysleni' }], reply: 'rozmyslena', fastReply: 'rychla', thinkDelay: 12000 });
  const asked = claudeSeen.slice(n).filter((x) => x.task === 'reply');
  ok('výchozí: jen rychlá odpověď, s příručkou a bez čekání', o.reply === 'rychla' && Date.now() - t < 1500 && asked.length === 1 && asked[0].thinking?.type === 'disabled' && asked[0].system.includes('Katalog situací'), [o, Date.now() - t, asked.map((x) => x.thinking)]);
  srvQ.kill();
}
{
  const srvS = await start('S', 4187, { ...stripeEnv, CODEPSAT_FREE: '50', CODEPSAT_THINK: '', CODEPSAT_DATA_DIR: clean(`${SCRATCH}/data-s`) });
  const ask = replyFrom(4187);
  const L = (t) => [{ side: 'vlevo', from: 'them', text: t }];
  let n = claudeSeen.length;
  let o = await ask(null, 'ok', { last: L('nigdy'), vztah: 'rande', tah: 'vtip', reply: 'haiku odpoved', smartReply: 'nikdy nerikej nikdy' });
  let seen = claudeSeen.slice(n);
  const txt = seen.find((x) => x.task === 'text');
  ok('flirt a vtip: Haiku přečte snímek, odpověď napíše Sonnet z textu bez rozmýšlení', o.reply === 'nikdy nerikej nikdy' && txt?.model === 'claude-sonnet-5-5' && txt.thinking?.type === 'between_tools' && !txt.media && !txt.system.includes('Katalog situací') && seen.some((x) => x.task === 'reply' && x.model === 'claude-haiku-5-5'), [o, seen.map((x) => [x.task, x.model, x.thinking])]);
  n = claudeSeen.length;
  o = await ask(null, 'ok', { last: L('posilate i na slovensko?'), vztah: 'obchod', tah: 'ozvi_se_pozdeji', reply: 'poštovné Vám upřesním' });
  const hr = (from) => claudeSeen.slice(from).filter((x) => x.task === 'reply' && x.model === 'claude-haiku-5-5');
  ok('po klidu jde zadání bez placené paměti, při provozu s pamětí na 5 minut', seen.filter((x) => x.task === 'reply')[0]?.cached === undefined && hr(n)[0]?.cached === '5m', [seen.map((x) => x.cached), hr(n).map((x) => x.cached)]);
  ok('obchod zůstává na Haiku', o.reply === 'poštovné Vám upřesním' && !claudeSeen.slice(n).some((x) => x.task === 'text'), [o, claudeSeen.slice(n).map((x) => [x.task, x.model])]);
  o = await ask(null, 'ok', { last: L('ty jsi kanon'), vztah: 'rande', tah: 'vtip', reply: 'x', smartFail: true });
  ok('když Sonnet selže, odpověď z textu napíše Haiku', o.reply === 'zaloha od haiku', o);
  n = claudeSeen.length;
  o = await ask(null, 'ok', { last: L('ty jsi borec'), vztah: 'kamarad', tah: 'vtip', reply: 'vim xd' });
  ok('vtip mezi kamarády píše rovnou Haiku (Sonnet jen rande, pauza a naposled uživatel)', o.reply === 'vim xd' && !claudeSeen.slice(n).some((x) => x.task === 'text'), claudeSeen.slice(n).map((x) => [x.task, x.model]));
  n = claudeSeen.length;
  o = await ask(null, 'ok', { last: L('tak co, platí to?'), vztah: 'kamarad', tah: 'odpovez', pauza: 'ano', reply: 'jo' });
  ok('usnulý chat: odpověď napíše Sonnet z textu s pokynem chat oživit', claudeSeen.slice(n).some((x) => x.task === 'text' && x.model === 'claude-sonnet-5-5' && x.roles.some((r) => r.includes('uběhlo pár dní'))), claudeSeen.slice(n).map((x) => [x.task, x.model]));
  {
    const first = await ask(null, 'ok', { last: L('ahoj'), vztah: 'kamarad', tah: 'odpovez', reply: 'cau' });
    const tkA = await tokenFor(ask, first.id);
    const word = await ask(first.id, 'ok', { last: L('mas kolo?'), vztah: 'kamarad', tah: 'uhni', odkud: 'vi_jen_uzivatel', reply: 'mozna' });
    const tip = await ask(first.id, 'ok', { last: L('mas auto?'), vztah: 'kamarad', tah: 'uhni', odkud: 'vi_jen_uzivatel', reply: 'to se uvidi' });
    ok('ptali se na něco osobního: nejdřív rada napsat slovo, podruhé ten den tip na „Pár věcí o mně“', word.title === 'Víš to líp? Napiš slovo a podrž znovu' && /pár věcí o sobě/.test(tip.title || ''), [word, tip]);
    const ab = await postJSON(4187, '/api/about', { t: tkA, about: '  mam auto,\n nepiju kafe ' });
    ok('o mně: uloží se bez zbytečných mezer', ab.status === 200 && ab.body.about === 'mam auto, nepiju kafe', ab);
    const m = claudeSeen.length;
    const withAbout = await ask(first.id, 'ok', { last: L('a jakym autem jezdis?'), vztah: 'kamarad', tah: 'odpovez', reply: 'jo mam' });
    ok('…AI ho dostane s dalším snímkem', claudeSeen.slice(m).some((x) => x.task === 'reply' && /mam auto, nepiju kafe/.test(x.text || '')), [withAbout, claudeSeen.slice(m).map((x) => [x.task, x.text])]);
    const m2 = claudeSeen.length;
    await ask(first.id, 'ok', { last: L('a kam jedes?'), vztah: 'kamarad', tah: 'odpovez', reply: 'do prahy' });
    ok('…i s každým dalším (odpověď psaná dřív, než odpoví databáze)', claudeSeen.slice(m2).some((x) => x.task === 'reply' && /mam auto, nepiju kafe/.test(x.text || '')), claudeSeen.slice(m2).map((x) => [x.task, (x.text || '').slice(0, 80)]));
    const acc = await postJSON(4187, '/api/account', { t: tkA });
    ok('…nastavení ho ukáže', acc.body.about === 'mam auto, nepiju kafe', acc.body);
    const bad = await postJSON(4187, '/api/about', { t: tkA, about: 5 });
    ok('…nesmysl neuloží', bad.status === 400, bad);
  }
  {
    const p1 = await ask(null, 'ok', { tah: 'odpovez', vztah: 'kamarad', last: L('co delas vecer?'), reply: 'asi nic, proc?' });
    const m = claudeSeen.length;
    const p2 = await ask(p1.id, 'ok', { tah: 'odpovez', vztah: 'kamarad', last: L('co delas vecer?'), rozepsano: 'asi nic, proc?', reply: 'asi nic, proc?' });
    const text = claudeSeen.slice(m).filter((x) => x.task === 'text');
    ok('vložený minulý návrh v poli není rozepsaná zpráva: další podržení napíše jiný', p2.reply && p2.reply !== 'asi nic, proc?' && /^(Jiná odpověď|Víš to líp)/.test(p2.title)
      && text.length > 0 && !text.some((x) => x.roles.some((r) => r.includes('Uživatel už začal psát'))), [p2, text.map((x) => x.roles)]);
    const own = await ask(p1.id, 'ok', { tah: 'odpovez', vztah: 'kamarad', last: L('a zitra?'), rozepsano: 'zitra mozna', reply: 'zitra mozna jo' });
    ok('…vlastní rozepsaný text se pořád dokončí', own.reply === 'zitra mozna jo', own);
  }
  {
    // rozjetý chat (další podržení do tří minut): snímek se čte jednou, i když něco přibylo, i když ne
    const chat = (...t) => t.map((y) => (y.startsWith('>') ? { side: 'vpravo', from: 'me', text: y.slice(1) } : { side: 'vlevo', from: 'them', text: y }));
    const calls = async (id, data) => { const m = claudeSeen.length; const out = await ask(id, 'ok', { tah: 'odpovez', vztah: 'kamarad', ...data }); return { out, asked: claudeSeen.slice(m).filter((y) => y.task !== 'read' && y.task !== 'style') }; };
    const shape = (y) => y.asked.map((z) => `${z.task}${z.media ? ' snimek' : ''}`).join();
    const known = (y) => y.asked.some((z) => `${z.text || ''}${z.roles.join()}`.includes('jasne v osm'));
    const a = await calls(null, { last: chat('pujdem na to kino?', '>jo klidne', 'tak v osm?'), reply: 'jasne v osm' });
    ok('rozjetý chat: první odpověď na jedno volání', a.out.reply === 'jasne v osm' && shape(a) === 'reply snimek', [a.out, shape(a)]);
    let q = await calls(a.out.id, { last: chat('tak v osm?', '>jasne v osm', 'super a kde se sejdem?'), reply: 'treba u kina', other: 'SMES' });
    ok('…přibyla zpráva: zase jen jedno volání a starý návrh se AI neposílá', q.out.reply === 'treba u kina' && /^Zkopírováno/.test(q.out.title) && shape(q) === 'reply snimek' && !known(q), [q.out, shape(q)]);
    q = await calls(a.out.id, { last: chat('tak v osm?', '>jasne v osm', 'super a kde se sejdem?'), reply: 'SPATNE', other: 'dej vedet kde budes' });
    ok('…nepřibylo nic: přečte se snímek a jiný nápad se napíše z textu', q.out.reply === 'dej vedet kde budes' && /^(Jiná odpověď|Víš to líp)/.test(q.out.title) && shape(q) === 'reply snimek,text' && q.asked[1].roles.at(-1).includes('treba u kina'), [q.out, shape(q), q.asked[1]?.roles]);
    q = await calls(a.out.id, { last: chat('tak v osm?', '>jasne v osm', 'super a kde se sejdem?'), rozepsano: 'u vchodu nebo', reply: 'u vchodu nebo uvnitr?', other: 'SPATNE' });
    ok('…nepřibylo nic, ale píše sám: jeho text se dokončí', q.out.reply === 'u vchodu nebo uvnitr?' && shape(q) === 'reply snimek', [q.out, shape(q)]);
    q = await calls(a.out.id, { last: chat('super a kde se sejdem?', '>u vchodu nebo uvnitr?', 'u vchodu'), rozepsano: 'u vchodu nebo uvnitr?', reply: 'SPATNE', smartReply: 'x' });
    ok('…v poli zůstal starý návrh a mezitím přišla zpráva: návrh se nebere jako rozepsaná zpráva', q.out.reply && q.out.reply !== 'SPATNE' && !q.asked.some((z) => z.roles.some((y) => y.includes('Uživatel už začal psát'))), [q.out, q.asked.map((z) => z.roles)]);
    q = await calls(a.out.id, { last: chat('posles mi ten soubor?'), reply: 'hned to bude', other: 'SMES' });
    ok('…jiný chat hned potom: jedno volání, žádná směs', q.out.reply === 'hned to bude' && shape(q) === 'reply snimek' && !known(q), [q.out, shape(q)]);
    const post = { kind: 'email', last: chat('Dobrý den, posíláme smlouvu k podpisu. Děkujeme'), reply: 'Dobrý den,\n\nděkuji, projdu ji.\n\nS pozdravem', other: 'Dobrý den,\n\npodívám se na ni.\n\nS pozdravem' };
    await calls(a.out.id, post);
    q = await calls(a.out.id, post);
    ok('…e-mail podruhé: jiný nápad znovu ze snímku', /podívám se/.test(q.out.reply) && /^(Jiná odpověď|Víš to líp)/.test(q.out.title) && shape(q) === 'reply snimek,reply snimek' && q.asked[1].text.includes('projdu ji'), [q.out, shape(q)]);
  }
  {
    const d1 = await ask(null, 'ok', { tah: 'odpovez', vztah: 'kamarad', last: L('jdes zitra?'), reply: 'jo' });
    const tk = await tokenFor(ask, d1.id);
    const before = (await postJSON(4187, '/api/account', { t: tk })).body.freeLeft;
    const same = { tah: 'odpovez', vztah: 'kamarad', last: L('a v kolik?'), reply: 'v sest', replyDelay: 700 };
    const [x1, x2] = await Promise.all([ask(d1.id, 'ok', same), sleep(250).then(() => ask(d1.id, 'ok', same))]);
    const after = (await postJSON(4187, '/api/account', { t: tk })).body.freeLeft;
    ok('dvojité podržení, než přijde odpověď: stejná odpověď a odečte se jen jedna', x1.reply === 'v sest' && x2.reply === 'v sest' && before - after === 1, [x1, x2, before, after]);
  }
  {
    const again = await ask(null, 'ok', { tah: 'odpovez', vztah: 'kamarad', last: L('a co ty na to?'), emptyReply: true });
    ok('chat přečtený, ale AI nic nenapsala: zkusí to ještě jednou, ať se nemusí držet znovu', !!again.reply && !again.error, again);
    const e = await ask(null, 'ok', { tah: 'odpovez', vztah: 'kamarad', last: L('hm?'), emptyReply: true, emptyAll: true });
    ok('…a když nenapíše nic ani podruhé: „nepovedlo se“, ne „na obrazovce není chat“', e.error === 'empty' && !e.reply && /nic nenapadlo/.test(e.message || ''), e);
  }
  {
    const fresh = await ask(null, 'ok', { last: L('ahoj nova'), vztah: 'kamarad', tah: 'odpovez', reply: 'cau' });
    ok('úplně první odpověď poradí, že jde dostat jinou', fresh.title === 'Zkopírováno · nesedí? Podrž znovu', fresh);
    // (z iPhonu se stejným číslem, takže už to není první odpověď)
    const id = fresh.id;
    const plain = await ask(id, 'ok', { last: L('kam pojedes'), vztah: 'kamarad', tah: 'odpovez', reply: 'na hory', jina: 'k mori' });
    const yes = await ask(id, 'ok', { last: L('mas doma stan?'), vztah: 'kamarad', tah: 'ano_ne', reply: 'jo mam ho', jina: 'ne nemam ho' });
    const knows = await ask(id, 'ok', { last: L('kdy ti to konci?'), vztah: 'kamarad', tah: 'nech_na_nich', odkud: 'vi_jen_uzivatel', reply: 'jeste nevim' });
    const later = await ask(id, 'ok', { last: L('a co mas k obedu?'), vztah: 'kamarad', tah: 'nech_na_nich', odkud: 'vi_jen_uzivatel', reply: 'nic moc' });
    ok('otázka na něco, co ví jen on: jednou denně tip, že stačí napsat slovo a podržet', knows.title === 'Víš to líp? Napiš slovo a podrž znovu' && later.title !== knows.title && /^Zkopírováno/.test(later.title), [knows, later]);
    const field = await ask(id, 'ok', { last: L('v kolik prijdes?'), vztah: 'kamarad', tah: 'odpovez', rozepsano: '7', reply: 'prijdu v 7' });
    ok('slovo v poli: odpověď z něj a oznámení řekne, že se vkládá místo něj', field.reply === 'prijdu v 7' && field.title === 'Zkopírováno · vlož místo textu v poli', field);
    // první návrh neseděl a drží znovu: jednou denně rada napsat slovo do pole, podruhé ten den už jen jiná odpověď
    const n1 = await ask(null, 'ok', { last: L('co delas zitra?'), vztah: 'kamarad', tah: 'odpovez', reply: 'nic moc', jina: 'jedu na kolo' });
    const n2 = await ask(n1.id, 'ok', { last: L('co delas zitra?'), vztah: 'kamarad', tah: 'odpovez', reply: 'nic moc', jina: 'jedu na kolo' });
    const n3 = await ask(n1.id, 'ok', { last: L('a co v patek?'), vztah: 'kamarad', tah: 'odpovez', reply: 'jdu ven', jina: 'budu doma' });
    const n4 = await ask(n1.id, 'ok', { last: L('a co v patek?'), vztah: 'kamarad', tah: 'odpovez', reply: 'jdu ven', jina: 'budu doma' });
    ok('druhé podržení poradí napsat slovo do pole, ale jen jednou denně', n2.reply === 'jedu na kolo' && n2.title === 'Víš to líp? Napiš slovo a podrž znovu' && n3.reply === 'jdu ven' && /^Zkopírováno/.test(n3.title) && n4.reply === 'budu doma' && /^Jiná odpověď/.test(n4.title), [n1, n2, n3, n4]);
    // další zpráva za vlastní: co chce dodat, ví jen on, tak rada přijde hned napoprvé (ale úplně první odpověď má svou vlastní větu)
    const mine = (text) => [{ side: 'vpravo', from: 'me', text }];
    const m1 = await ask(null, 'ok', { last: mine('koupila jsem listky'), vztah: 'kamarad', tah: 'navaz', reply: 'na patek', jina: 'jedes taky?' });
    const m2 = await ask(m1.id, 'ok', { last: mine('uz jsem doma'), vztah: 'kamarad', tah: 'navaz', reply: 'konecne', jina: 'co delas?' });
    const m3 = await ask(m1.id, 'ok', { last: mine('ten film byl dobrej'), vztah: 'kamarad', tah: 'navaz', reply: 'musis ho videt', jina: 'jdem priste spolu?' });
    ok('další zpráva za vlastní: rada napsat slovo hned napoprvé, jednou denně, a ne u úplně první odpovědi', m1.title === 'Zkopírováno · nesedí? Podrž znovu' && m2.reply === 'konecne' && m2.title === 'Víš to líp? Napiš slovo a podrž znovu' && m3.reply === 'musis ho videt' && /^Zkopírováno/.test(m3.title), [m1, m2, m3]);
    const u1 = await ask(null, 'ok', { last: L('v kolik zacinas?'), vztah: 'kamarad', tah: 'odpovez', rozepsano: '9', reply: 'zacinam v 9' });
    const u2 = await ask(u1.id, 'ok', { last: L('a kde presne?'), vztah: 'kamarad', tah: 'odpovez', rozepsano: 'brno', reply: 'v brne' });
    const u3 = await ask(u1.id, 'ok', { last: L('a co budes delat pak?'), vztah: 'kamarad', tah: 'odpovez', reply: 'nic', jina: 'pojedu domu' });
    const u4 = await ask(u1.id, 'ok', { last: L('a co budes delat pak?'), vztah: 'kamarad', tah: 'odpovez', reply: 'nic', jina: 'pojedu domu' });
    ok('…a kdo to dnes sám použil, tomu se to neradí', u2.title === 'Zkopírováno · vlož místo textu v poli' && u3.reply === 'nic' && u4.reply === 'pojedu domu' && /^Jiná odpověď/.test(u4.title), [u1, u2, u3, u4]);
    ok('otázka na ano, nebo ne: přijde ano a oznámení připomene, že jde podržet znovu', !/Podrž znovu/.test(plain.title) && yes.reply === 'jo mam ho' && yes.title === 'Zkopírováno · nesedí? Podrž znovu', [plain, yes]);
  }
  {
    const m = claudeSeen.length;
    await ask(null, 'ok', { last: L('jdes dneska ven?'), vztah: 'rande', tah: 'vtip', rozepsano: 'nemuzu dneska jindy', reply: 'x' });
    ok('rozepsaná zpráva: Sonnet dostane, co chce uživatel říct', claudeSeen.slice(m).some((x) => x.task === 'text' && x.roles.some((r) => r.includes('Uživatel už začal psát: „nemuzu dneska jindy“'))), claudeSeen.slice(m).map((x) => x.roles));
    const d = await ask(null, 'ok', { last: L('mas auto?'), vztah: 'kamarad', tah: 'odpovez', odkud: 'vi_jen_uzivatel', rozepsano: 'jo mam auto kdy', reply: 'jo, mam auto, kdy?' });
    ok('…a jeho vlastní slova (jo, mám) se neškrtají', d.reply === 'jo, mam auto, kdy?', d);
  }
  {
    const m = claudeSeen.length;
    await ask(null, 'ok', { last: [{ side: 'vlevo', from: 'them', text: 'ok' }, { side: 'vpravo', from: 'me', text: 'tak co ta sobota pred tydnem' }], vztah: 'kamarad', tah: 'odpovez', pauza: 'ano', reply: 'x' });
    ok('usnulá konverzace: další zpráva ji má oživit', claudeSeen.slice(m).some((x) => x.roles.some((r) => r.includes('uběhlo pár dní'))), claudeSeen.slice(m).map((x) => [x.task, x.model]));
  }
  {
    const m = claudeSeen.length;
    const sc = await ask(null, 'ok', { last: L('posli mi prosim kod z sms, prisel omylem'), vztah: 'cizi', tah: 'uhni', podvod: 'ano', reply: 'Kód nikomu neposílám.' });
    ok('podvod: oznámení varuje, odpověď jen odmítne a nejde na Sonnet', sc.title === 'Pozor, vypadá to na podvod · nic neposílej' && sc.reply === 'Kód nikomu neposílám.' && !claudeSeen.slice(m).some((x) => x.task === 'text'), [sc, claudeSeen.slice(m).map((x) => x.task)]);
  }
  ok('cena každé odpovědi je v logu', await logged('S', /cena odpovědi: \d+\.\d\d centu/g, 3), logs.S.slice(-600));
  srvS.kill();
}
{
  // přepnutí na Sonnet 5.6 je jen proměnná; podrobně ho zkouší model.test.mjs, tady jde o celou cestu přes server
  const N = 4185, PW = 'dlouhe-heslo-na-test';
  const srvN = await start('N', N, { ...stripeEnv, CODEPSAT_FREE: '50', CODEPSAT_THINK: '', CODEPSAT_MODEL: 'claude-sonnet-5-6', CODEPSAT_ADMIN_PASSWORD: PW, CODEPSAT_DATA_DIR: clean(`${SCRATCH}/data-n`) });
  const ask = replyFrom(N);
  const L = (t) => [{ side: 'vlevo', from: 'them', text: t }];
  let n = claudeSeen.length;
  let o = await ask(null, 'ok', { last: L('jdes na to kino?'), vztah: 'rande', tah: 'vtip', reply: 'jo, vem popcorn' });
  let wrote = claudeSeen.slice(n).filter((x) => x.task !== 'read').map((x) => x.model);
  ok('Sonnet 5.6 přes celý server: odpověď na jedno volání', o.reply === 'jo, vem popcorn' && wrote.join() === 'claude-sonnet-5-6', [o, wrote]);
  n = claudeSeen.length;
  o = await ask(null, 'ok', { last: L('a kdy pujdem?'), vztah: 'kamarad', tah: 'odpovez', reply: 'v patek', newFail: true });
  wrote = claudeSeen.slice(n).filter((x) => x.task !== 'read').map((x) => x.model);
  ok('…když ho API odmítne, zkratka dostane odpověď od 5.5 a v logu je proč', o.reply === 'v patek' && wrote.join() === 'claude-sonnet-5-6,claude-sonnet-5-5' && /claude-sonnet-5-6: bad_request .*zaskakuje claude-sonnet-5-5/.test(logs.N), [o, wrote, logs.N.slice(-500)]);
  const st = await (await fetch(`http://127.0.0.1:${N}/api/status`)).json();
  ok('…/api/status řekne, který model běží', st.model === 'claude-sonnet-5-6', st);
  await sleep(2300); // cena se dopočítá až po 2 s
  const login = await fetch(`http://127.0.0.1:${N}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: PW }) });
  const { models, spare, cost } = await (await fetch(`http://127.0.0.1:${N}/api/admin?days=7`, { headers: { cookie: login.headers.get('set-cookie').split(';')[0] } })).json();
  ok('…přehled: rychlost nastaveného modelu i s odpovědí od zálohy, kolikrát zaskočila, cena a jména modelů', models.length === 1 && models[0].model === 'sonnet-5-6' && models[0].n === 2 && models[0].ms > 0 && spare === 1
    && cost.model === 'claude-sonnet-5-6' && cost.usd > 0 && cost.recent.length === 2 && cost.recent.some((x) => x.models.join() === 'claude-sonnet-5-6') && cost.recent.some((x) => x.models.length === 2), [models, spare, cost]);
  srvN.kill();
}
r = await timed(idR, 'ok', { messages: M('uplne jiny chat tady'), reply: 'nova odpoved', otherDelay: 2000 });
ok('jiný chat hned potom: na nic navíc se nečeká', r.reply === 'nova odpoved' && r.ms < 1000, r);
r = await timed(idR, 'ok', { messages: M('uplne jiny chat tady'), reply: 'nova odpoved', other: 'jiny napad' });
ok('stejný chat znovu → jiný nápad', r.reply === 'jiny napad' && /^(Jiná odpověď|Víš to líp)/.test(r.title), r);
r = await timed(idR, 'unreadable');
ok('známá zkratka mimo chat → nastavení a odpověď se vrátí', r.error === 'unreadable' && !!r.url, r);
const tR = r.url && tokenOf(r.url);
await postJSON(R, '/api/tone', { t: tR, tone: 'flirt' });
await ptej(idR, 'ok', { messages: M('tak ahoj po case') });
ok('tón změněný v nastavení platí hned', /flirt/i.test(replies().at(-1).text), replies().at(-1).text);
await ptej(idR); r = await ptej(idR); // šestá = poslední zdarma
ok('poslední zdarma', /poslední zdarma/.test(r.title), r);
const nR = claudeSeen.length; r = await ptej(idR); await sleep(100);
ok('po vyčerpání se už nic nepíše a přijde platba', r.error === 'paywall' && claudeSeen.length === nR, r);
{
  const nM = claudeSeen.length; const o = await ptej(null, 'ok', { turn: 'me', messages: [{ from: 'me', text: 'bezela jsem deset km' }], reply: 'a priste jdes se mnou' });
  const seenM = claudeSeen.slice(nM).filter((x) => x.task === 'reply');
  const two = [seenM.find(isQuick), seenM.find((x) => !/# Rozbor \(stručně/.test(x.system))].filter(Boolean);
  ok('poslední zprávu psal uživatel → podruhé jako rozhovor, ve kterém je model uživatelem', o.reply === 'a priste jdes se mnou' && two.length === 2 && two[0].thinking?.type === 'disabled' && two[1].model === 'claude-sonnet-5-5' && two[1].thinking?.type === 'between_tools' && two[1].roles[1] === 'assistant: bezela jsem deset km' && /^user: \(Ten druhý/.test(two[1].roles[2]), two.map((x) => [x.thinking, x.roles]));
}
{
  const o = await ptej(null, 'ok', { turn: 'me', messages: [{ from: 'me', text: 'prazdno zkouska' }], emptyOnce: true, reply: 'napodruhe dobry' });
  ok('prázdná odpověď ve druhém kole → zkusí se znovu', o.reply === 'napodruhe dobry', o);
}
srvR.kill();

// ================= T: web: vyzkoušení, /napsat, průvodce, soubory =================
console.log('\n— T: web —');
{
  const T = 4207, dataT = clean(`${SCRATCH}/data-t`);
  const srvT = await start('T', T, { ...stripeEnv, CODEPSAT_FREE: '3', CODEPSAT_TRY_PER_IP: '3', APP_URL: 'https://codepsat.test', CODEPSAT_DATA_DIR: dataT });
  const base = `http://127.0.0.1:${T}`;
  // vyzkoušení
  let x = await postJSON(T, '/api/try', { text: '   jj   dobry xd ', tone: 'humor', scene: 'rande' });
  ok('vyzkoušení: odpověď od AI', x.status === 200 && x.body.ready === false && x.body.reply.length > 3, x);
  const seen = claudeSeen.at(-1);
  ok('…AI dostane chat i zprávu člověka jako rozhovor a tón', seen.roles.some((r) => r === 'assistant: jj dobry xd') && /víkend/.test(seen.roles.at(-1)) && /vtip|humor/i.test(seen.roles.at(-1) + seen.system) && seen.model === 'claude-haiku-5-5' && seen.thinking?.type === 'disabled', seen);
  x = await postJSON(T, '/api/try', { text: '   ' });
  ok('…prázdná zpráva → 400', x.status === 400 && x.body.code === 'empty', x);
  x = await postJSON(T, '/api/try', { text: 'a'.repeat(900), tone: 'nesmysl' });
  ok('…dlouhá zpráva se zkrátí, neznámý tón nevadí', x.status === 200 && claudeSeen.at(-1).roles.some((r) => r === `assistant: ${'a'.repeat(160)}`), claudeSeen.at(-1));
  await postJSON(T, '/api/try', { text: 'ahoj' });
  const nT = claudeSeen.length;
  x = await postJSON(T, '/api/try', { text: 'Jde to, mám se fajn.', scene: 'rande' });
  ok('…nad stropem přijde připravená ukázka ve stejném stylu a AI se nevolá', x.body.ready === true && /^\p{Lu}.*\.$/u.test(x.body.reply) && claudeSeen.length === nT, x);
  // /napsat
  const web = replyFrom(T, { 'x-codepsat-verze': '5', 'x-codepsat-siroky': '1' });
  r = await web(null);
  const idT = r.id;
  ok('/napsat: první odpověď vrátí číslo a kolik zbývá', r.reply && idT && r.left === 2, r);
  ok('…AI ví, že je snímek z počítače', /Snímek je z počítače/.test(replies().at(-1).text), replies().at(-1));
  r = await replyFrom(T)(idT, 'ok', { messages: [{ from: 'them', text: 'tak co' }] });
  ok('…u zkratky o počítači nic není', !/z počítače/.test(replies().at(-1).text) && r.left === 1, [replies().at(-1).text, r]);
  await logged('T', /učení: uložený/g, 2);
  const readT = claudeSeen.filter((c) => c.task === 'read').slice(-2).map((c) => /Snímek je z počítače/.test(c.text));
  ok('…přepis pro učení ví o snímku z počítače, u zkratky o něm nic není', readT.join() === 'true,false' && logs.T.match(/učení: uložený přepis/g)?.length === 2, [readT, logs.T]);
  let k = await fetch(`${base}/api/link`, { method: 'POST', headers: { 'x-codepsat-id': idT } }); let kb = await k.json();
  x = await postJSON(T, '/api/account', { t: kb.t });
  ok('…lístek do nastavení podle čísla patří ke stejnému účtu', k.status === 200 && x.status === 200 && x.body.freeLeft === 1, [kb, x]);
  k = await fetch(`${base}/api/link`, { method: 'POST', headers: { 'x-codepsat-id': 'cizi' } });
  ok('…špatné číslo → 400', k.status === 400);
  // stránky a soubory: projdu všechny odkazy na vlastní soubory
  const raw = (path, headers = {}) => new Promise((done) => http.get(`${base}${path}`, { headers }, (res) => { const b = []; res.on('data', (c) => b.push(c)); res.on('end', () => done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(b) })); }));
  const broken = [], checked = new Set(), inline = [];
  for (const page of ['/', '/tech', '/navod', '/napsat', '/ucet', '/nastaveni', '/tohle/tu/neni']) {
    const h = await raw(page); const html = h.body.toString();
    ok(`stránka ${page}`, h.status === (page === '/tohle/tu/neni' ? 404 : 200) && /text\/html/.test(h.headers['content-type']) && /default-src 'self'/.test(h.headers['content-security-policy']) && h.headers['strict-transport-security'] && !html.includes('%APP_URL%'), h.headers);
    if (/<[^>]+\sstyle=|<script(?![^>]*\bsrc=)|\son\w+=/.test(html)) inline.push(page);
    const urls = [...html.matchAll(/\s(src|href|srcset)="([^"#][^"]*)"/g)].flatMap(([, attr, v]) => (attr === 'srcset' ? v.split(',').map((s) => s.trim().split(/\s+/)[0]) : [v]));
    for (const url of urls) {
      const u = new URL(url, `${base}${page}`);
      if (u.origin !== base || checked.has(u.pathname)) continue;
      checked.add(u.pathname);
      const got = await raw(u.pathname + u.search);
      if (got.status !== 200 && got.status !== 302) broken.push([page, url, got.status]);
      if (/\.css$/.test(u.pathname)) for (const [, ref] of got.body.toString().matchAll(/url\(["']?(?!data:)([^"')]+)/g)) if ((await raw(`/${ref}`)).status !== 200) broken.push(['css', ref]);
    }
  }
  ok(`všech ${checked.size} odkazů na vlastní stránky a soubory vede někam`, broken.length === 0 && checked.size > 20, broken);
  ok('žádný skript ani styl uvnitř HTML (blokovala by je CSP)', inline.length === 0, inline);
  const home = (await raw('/')).body.toString();
  ok('náhled odkazu má celou adresu', home.includes('https://codepsat.test/icons/nahled3.jpg') && home.includes('<meta property="og:url" content="https://codepsat.test/">'));
  ok('úvodní stránka se smí objevit ve vyhledávači', !/noindex/.test(home));
  for (const old of ['/tech2', '/tech4', '/tech5']) {
    const draft = await raw(`${old}?p=abcd2345`);
    ok(`${old} vede na úvodní stránku i s kódem od kamaráda`, draft.status === 302 && draft.headers.location === '/?p=abcd2345', [draft.status, draft.headers.location]);
  }
  const css = home.match(/[a-z-]+\.css\?v=[0-9a-f]{10}/)?.[0]; // první styl úvodní stránky
  const plain = await raw(`/${css}`), br = await raw(`/${css}`, { 'accept-encoding': 'gzip, br' }), gz = await raw(`/${css}`, { 'accept-encoding': 'gzip' });
  ok('styl: brotli i gzip mají stejný obsah a jsou menší', css && br.headers['content-encoding'] === 'br' && gz.headers['content-encoding'] === 'gzip' && zlib.brotliDecompressSync(br.body).equals(plain.body) && zlib.gunzipSync(gz.body).equals(plain.body) && br.body.length < plain.body.length / 3, [css, br.headers, plain.body.length, br.body.length]);
  ok('adresa s otiskem se pamatuje napořád, s cizím otiskem ne', /immutable/.test(br.headers['cache-control']) && !/immutable/.test((await raw(`/${css.split('?')[0]}?v=0000000000`)).headers['cache-control']));
  ok('nezměněný soubor → 304', (await raw('/', { 'if-none-match': (await raw('/')).headers.etag })).status === 304);
  for (const p of ['/neni.png', '/.env', '/.git/config', '/..%2fserver.mjs', '/%2e%2e/server.mjs', '/..%2f.env', '/lib/ai.mjs', '/%']) { const h = await raw(p); ok(`${p} → 404`, h.status === 404 && !/import |API_KEY/.test(h.body.toString()), h.status); }
  const { qrSvg } = await import(`${APP}/lib/qr.mjs`);
  const qr = await raw('/qr.svg');
  ok('QR kód vede na průvodce', qr.status === 200 && qr.headers['content-type'] === 'image/svg+xml' && qr.body.toString().replace(/<image.*?\/>/, '') === qrSvg('https://codepsat.test/navod', { logo: 'x' }).replace(/<image.*?\/>/, ''));
  const sc = await raw('/zkratka'); const file = await raw(sc.headers.location);
  ok('zkratka se stáhne', sc.status === 302 && file.status === 200 && /attachment/.test(file.headers['content-disposition']) && file.body.length > 5000, [sc.headers, file.headers]);
  ok('robots.txt', /Disallow: \/api\//.test((await raw('/robots.txt')).body.toString()));
  srvT.kill();
}

// ================= U: pozvánky, verze zkratky, e-maily, ukázky =================
console.log('\n— U: pozvánky, verze, e-maily —');
for (const [kind, port, extra] of [['soubor', 4211, { CODEPSAT_DATA_DIR: clean(`${SCRATCH}/data-u`) }], ['Supabase', 4212, { SUPABASE_URL: `http://127.0.0.1:${SUPA}`, SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test' }]]) {
  const srvU = await start(`U-${kind}`, port, { ...stripeEnv, ...extra, CODEPSAT_FREE: '3', CODEPSAT_PER_IP: '0', CODEPSAT_SHORTCUT_LATEST: '5', CODEPSAT_SHORTCUT_OLDEST: '2', CODEPSAT_ADMIN_PASSWORD: 'dlouhe-heslo-na-test' });
  const say = replyFrom(port);
  const { createTokens, phoneKey } = await import(`${APP}/lib/ids.mjs`);
  const tk = (id) => createTokens('tajne-na-test').make(phoneKey(id), 1);
  const acc = async (id, code) => (await fetch(`http://127.0.0.1:${port}/api/account`, { method: 'POST', headers: { 'content-type': 'application/json', ...(code ? { cookie: `codepsat_p=${code}` } : {}) }, body: JSON.stringify({ t: tk(id) }) })).json();
  const L = (t) => `${kind}: ${t}`;
  const st = await (await fetch(`http://127.0.0.1:${port}/api/status`)).json();
  ok(L('web ví o pozvánkách'), st.invite?.friend === 5 && st.invite?.me === 10, st);
  const host = (await say(null)).id; await sleep(20);
  let h = await acc(host);
  const code = h.invite.code;
  ok(L('kód a odkaz'), /^[a-z2-9]{8}$/.test(code) && h.invite.url.endsWith(`/p/${code}`) && h.freeLeft === 2, h);
  const link = await fetch(`http://127.0.0.1:${port}/p/${code}`, { redirect: 'manual' });
  const land = await fetch(`http://127.0.0.1:${port}/?p=${code}`);
  ok(L('odkaz od kamaráda nastaví cookie'), link.headers.get('location') === `/?p=${code}` && land.headers.get('set-cookie')?.includes(`codepsat_p=${code}`), [link.status, land.headers.get('set-cookie')]);
  const card = await land.text();
  ok(L('odkaz od kamaráda má v chatu vlastní náhled'), card.includes('og:title" content="Máš tu 8 odpovědí zadarmo"') && card.includes('og:description" content="Od někoho, komu dlužíš odpověď. Podržíš tlačítko') && !card.includes('og:title" content="Odepiš'), card.match(/<meta property="og:[^>]+>/g));
  ok(L('…bez kódu nebo s vymyšleným obyčejný'), (await (await fetch(`http://127.0.0.1:${port}/`)).text()).includes('og:title" content="Odepiš, než se urazí"') && (await (await fetch(`http://127.0.0.1:${port}/?p=<script>`)).text()).includes('og:title" content="Odepiš, než se urazí"'));
  ok(L('vymyšlený kód cookie nenastaví'), !(await fetch(`http://127.0.0.1:${port}/?p=<script>`)).headers.get('set-cookie'));
  h = await acc(host, code);
  ok(L('sám sebe nepozve'), h.freeLeft === 2 && !h.invite.claimed, h.invite);
  const pal = (await say(null)).id;
  let f = await acc(pal, code);
  ok(L('pozvaný má 5 navíc'), f.freeLeft === 7 && f.invite.claimed, f);
  f = await acc(pal, code);
  ok(L('…jen jednou'), f.freeLeft === 7 && !f.invite.claimed, f);
  h = await acc(host);
  ok(L('kdo pozval, čeká na 3 odpovědi kamaráda'), h.freeLeft === 2 && h.invite.waiting === 1 && h.invite.done === 0, h.invite);
  await say(pal, 'unreadable');
  ok(L('vrácená odpověď nesmaže odpovědi navíc'), (await acc(pal)).freeLeft === 7, await acc(pal));
  await say(pal); await say(pal);
  await acc(host, (await acc(pal)).invite.code);
  const both = await Promise.all([acc(host), acc(host), acc(host)]);
  h = await acc(host);
  ok(L('odměna 10, jen jednou i při souběhu, vzájemné pozvání neplatí'), h.freeLeft === 12 && h.invite.done === 1 && h.invite.waiting === 0, [h, both.map((b) => b.freeLeft)]);
  // zaplacený účet dostane slevu
  const pal2 = (await say(null)).id; await acc(pal2, code); await say(pal2); await say(pal2);
  const keep = lastPhone; lastPhone = phoneKey(host);
  await hook(port, { type: 'customer.subscription.updated', data: { object: { id: `sub_u${port}`, object: 'subscription', status: 'active', customer: 'cus_u', metadata: { phone: phoneKey(host) }, items: { data: [{ current_period_end: end30 }] } } } });
  await acc(host); lastPhone = keep;
  const cr = stripeSeen.filter((x) => x.path === '/v1/customers/cus_u/balance_transactions');
  ok(L('předplatitel dostane půlku ceny jako kredit'), cr.at(-1)?.form.amount === '-9950' && cr.at(-1).form.currency === 'czk' && cr.length === (kind === 'soubor' ? 1 : 2), cr);
  // došly odpovědi, ale odměna čeká: místo placení přijde rovnou odpověď
  const h3 = (await say(null)).id; const c3 = (await acc(h3)).invite.code; await say(h3); await say(h3);
  ok(L('bez pozvaných → placení'), (await say(h3)).error === 'paywall');
  await sleep(20); const p3 = (await say(null)).id; await acc(p3, c3); await say(p3); await say(p3);
  const again = await say(h3);
  ok(L('kamarád začal psát → tlačítko odepíše dál samo'), again.reply && again.left === 9, again);
  // verze
  const v3 = replyFrom(port, { 'x-codepsat-verze': '3' });
  let v = await v3(p3); const v2 = await v3(p3);
  ok(L('starší zkratka: odpoví a jednou denně připomene novou'), v.reply && /nová verze/.test(v.title) && !/nová verze/.test(v2.title), [v, v2]);
  ok(L('…z plochy otevře nastavení s výměnou'), /nova=1/.test((await v3(p3, 'unreadable')).url));
  v = await replyFrom(port, { 'x-codepsat-verze': '1' })(p3);
  ok(L('moc stará zkratka → průvodce'), v.error === 'old' && v.url.endsWith('/navod?nova=1') && !v.reply, v);
  v = await replyFrom(port, { 'x-codepsat-verze': '3', origin: 'http://x' })(p3);
  ok(L('stránka /napsat o verzi nic neříká'), v.reply && !/nová verze/.test(v.title), v);
  // e-mail
  const reads = claudeSeen.filter((x) => x.task === 'read').length;
  const mail = await replyFrom(port, { 'x-codepsat-verze': '5' })((await replyFrom(port, { 'x-codepsat-verze': '5' })(null)).id, 'ok', { kind: 'email', last: [{ side: 'vlevo', from: 'them', text: 'Dobrý den, hodí se vám úterý?' }], reply: 'Dobrý den,\n\núterý mi sedí.\n\n\n\nS pozdravem' });
  await sleep(400);
  ok(L('e-mail: zůstanou řádky'), mail.reply === 'Dobrý den,\n\núterý mi sedí.\n\nS pozdravem', mail);
  ok(L('…a celý se uloží, jen se z něj neučí'), claudeSeen.filter((x) => x.task === 'read').length > reads && claudeSeen.some((x) => x.task === 'read' && /úterý mi sedí/.test(x.text)), reads);
  // ---- přehled pro majitele ----
  {
    const PW = 'dlouhe-heslo-na-test';
    const base = `http://127.0.0.1:${port}`;
    const adm = async (path = '', o = {}) => { const res = await fetch(`${base}/api/admin${path}`, o); return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie') }; };
    const log_in = (password) => adm('/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
    let o = await adm();
    ok(L('přehled bez přihlášení nic neukáže'), o.status === 401 && o.body.code === 'login' && Object.keys(o.body).length === 1, o);
    o = await log_in('spatne'); ok(L('…špatné heslo'), o.status === 401 && !o.cookie, o);
    for (const odd of [`${PW} `, `"${PW}"`, `\n${PW}\n`]) { o = await log_in(odd); ok(L('…heslo s mezerou nebo uvozovkami z kopírování projde'), o.status === 200 && !!o.cookie, [odd, o]); }
    o = await log_in(PW.toUpperCase()); ok(L('…jiná velikost písmen ne'), o.status === 401, o);
    o = await log_in(PW);
    ok(L('…správné heslo → cookie, na kterou skripty nevidí'), o.status === 200 && /HttpOnly; SameSite=Strict/.test(o.cookie) && !o.cookie.includes(PW), o);
    const ck = o.cookie.split(';')[0];
    const fake = await adm('', { headers: { cookie: ck.slice(0, -3) + 'abc' } });
    const longer = await adm('', { headers: { cookie: ck.replace(/=(\d+)/, (_, n) => `=${Number(n) + 999999}`) } });
    ok(L('…podvržená nebo prodloužená cookie neprojde'), fake.status === 401 && longer.status === 401, [fake, longer]);
    const before = (await adm('?days=7', { headers: { cookie: ck } })).body;
    const UA = { 'user-agent': 'Mozilla/5.0 (iPhone) Safari' };
    for (const h of [UA, UA, { 'user-agent': 'Mozilla/5.0 (Android) Chrome' }, { 'user-agent': 'Googlebot/2.1' }]) await fetch(`${base}/`, { headers: h });
    await fetch(`${base}/navod`, { headers: UA }); await fetch(`${base}/zkratka`, { headers: UA });
    const nid = (await say(null, 'ok', { vztah: 'obchod', last: [{ side: 'vlevo', from: 'them', text: 'kolik by to stálo?' }], reply: 'pošlete mi podklady' })).id;
    await say(nid, 'ok', { vztah: 'obchod', last: [{ side: 'vpravo', from: 'me', text: 'podklady čekám' }], reply: 'ozvu se' });
    ok(L('…druhé kolo ví, že jde o zákazníka'), claudeSeen.some((x) => x.roles.some((m) => /Ten druhý je zákazník, dodavatel/.test(m))), null);
    const a1 = (await adm('?days=7', { headers: { cookie: ck } })).body;
    const step = (x, id) => x.path.find((p) => p.id === id).n;
    const who = (x) => x.whom.find((w) => w.label === 'Obchod a nabídky')?.n || 0;
    ok(L('…návštěvy: každý jednou, roboti vůbec'), step(a1, 'web') - step(before, 'web') === 2 && step(a1, 'navod') - step(before, 'navod') === 1 && step(a1, 'stazeni') - step(before, 'stazeni') === 1, [before.path, a1.path]);
    ok(L('…odpovědi, komu a noví lidé'), a1.replies - before.replies === 2 && who(a1) - who(before) === 2 && step(a1, 'prvni') - step(before, 'prvni') === 1 && a1.list.length === 7 && a1.list.at(-1).odpovedi === a1.replies, [before.replies, a1.replies, a1.whom]);
    ok(L('…lidé, peníze, rychlost, cena AI'), a1.people.celkem >= 1 && a1.people.aktivni >= 1 && a1.money.monthly === 199 * a1.people.plati && a1.money.test === true && a1.speed >= 0 && a1.cost.usd > 0, [a1.people, a1.money, a1.cost]);
    ok(L('…zastavení limity a odpovědi pro kamaráda'), ['den', 'hodina', 'sit', 'predplatne', 'nastaveni'].every((k) => Number.isInteger(a1.limits?.[k])) && Number.isInteger(a1.friend), [a1.limits, a1.friend]);
    ok(L('…v přehledu není žádný text ani číslo zkratky'), !/kolik by to|podklady|[0-9a-f]{64}/.test(JSON.stringify(a1)), null);
    // ---- data: nasbírané konverzace ----
    const H = { headers: { cookie: ck } };
    const raw = async (p, h = H) => { const r = await fetch(`${base}/api/admin/${p}`, h); return { status: r.status, text: new TextDecoder('utf-8', { ignoreBOM: true }).decode(await r.arrayBuffer()), disp: r.headers.get('content-disposition') }; };
    for (const p of ['data', 'data.csv', 'data.jsonl']) ok(L(`data: ${p} bez přihlášení ne`), (await raw(p, {})).status === 401);
    ok(L('data: mazat bez přihlášení nejde'), (await adm('/data/1', { method: 'DELETE' })).status === 401);
    const { phoneKey: pk } = await import(`${APP}/lib/ids.mjs`);
    const { createPhones } = await import(`${APP}/lib/phones.mjs`);
    let put;
    if (kind === 'Supabase') put = (c) => db.query('insert into public.codepsat_chats (phone, app, kind, whom, chat, reply, sent, outcome) values ($1,$2,$3,$4,$5,$6,$7,$8)', [c.phone, c.app, 'chat', c.whom, c.chat, c.reply, c.sent, c.outcome]);
    const rowsIn = [...Array(35)].map((_, i) => ({ phone: pk(nid), app: i % 2 ? 'tinder' : 'whatsapp', whom: i % 5 ? 'kamarad' : null, chat: `protějšek: zprava c${i}, "kde"; jsi?\njá: =1+1`, reply: `navrh ${i}`, sent: i % 3 ? null : `=poslal ${i}`, outcome: i % 3 ? null : 'own' }));
    if (put) {
      for (const c of rowsIn) await put(c);
      const d1 = (await adm('/data', H)).body;
      ok(L('data: stránka po 30, nejnovější první, zprávy po stranách'), d1.rows.length === 30 && d1.next && d1.rows[0].messages[0].from === 'them' && d1.rows[0].messages[1].text === '=1+1' && d1.rows[0].reply === 'navrh 34', d1.rows[0]);
      const d2 = (await adm(`/data?before=${d1.next}`, H)).body;
      ok(L('data: další stránka navazuje'), d2.rows.length >= 5 && d2.rows[0].id < d1.rows.at(-1).id && d2.total === d1.total, [d1.next, d2.rows.length]);
      const f = (await adm('/data?whom=nejasne&outcome=own&app=whatsapp&q=ZPRAVA%20c', H)).body;
      ok(L('data: filtry a hledání'), f.found === 2 && f.rows.length === 2 && f.rows.every((x) => x.whom === 'Nepoznáno' && x.outcome === 'own' && x.app === 'WhatsApp'), f);
      const inj = (await adm(`/data?q=${encodeURIComponent("%' or 1=1 --")}&whom=__proto__`, H)).body;
      ok(L('data: znaky v hledání nic nerozbijí'), inj.found === 0 && inj.total === d1.total, inj);
      ok(L('data: otisk zkratky ven nejde'), !JSON.stringify(d1).includes(pk(nid).slice(0, 10)));
      const csv = await raw('data.csv?q=zprava'); const js = await raw('data.jsonl?q=zprava%20c');
      ok(L('data: tabulka pro Excel'), csv.status === 200 && csv.text.startsWith('\uFEFF"datum";"clovek"') && /attachment; filename="blynkr-data-/.test(csv.disp) && csv.text.includes('""kde""') && csv.text.includes(`"'=poslal 0"`) && (csv.text.match(/navrh \d/g) || []).length === 35 && !csv.text.includes(pk(nid).slice(0, 10)), csv.text.slice(0, 300));
      const lines = js.text.trim().split('\n').map((x) => JSON.parse(x));
      ok(L('data: soubor pro AI'), lines.length === 35 && lines[0].zpravy[0].od === 'protejsek' && new Set(lines.map((x) => x.clovek)).size === 1 && !js.text.includes(pk(nid).slice(0, 10)), lines[0]);
      const gone = d1.rows[3].id;
      const del = await adm(`/data/${gone}`, { method: 'DELETE', ...H });
      const after = (await adm('/data', H)).body;
      ok(L('data: smazání jedné konverzace'), del.status === 200 && after.total === d1.total - 1 && !after.rows.some((x) => x.id === gone), [del, after.total]);
      // stará databáze bez sloupce whom: učení musí jet dál
      await db.query('alter table public.codepsat_chats rename column whom to whom_pryc');
      await db.query('alter table public.codepsat_chats rename column info to info_pryc');
      process.env.SUPABASE_URL = `http://127.0.0.1:${SUPA}`; process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';
      const st1 = await createPhones({ dataDir: 'x' });
      await st1.chats.add({ phone: pk(nid), chat: 'já: bez sloupce', whom: 'rande', info: { navrh: 2 }, reply: 'r', kind: 'chat' });
      ok(L('data: stará databáze dál ukládá'), (await db.query("select 1 from public.codepsat_chats where chat = 'já: bez sloupce'")).rows.length === 1);
      await db.query('alter table public.codepsat_chats rename column whom_pryc to whom');
      await db.query('alter table public.codepsat_chats rename column info_pryc to info');
      await st1.chats.add({ phone: pk(nid), chat: 'já: s rozborem', reply: 'r', kind: 'chat', info: { situace: 'otázka', navrh: 2 }, outcome: 'again' });
      const withInfo = (await db.query("select info, outcome from public.codepsat_chats where chat = 'já: s rozborem'")).rows[0];
      ok(L('data: nová databáze uloží i rozbor a odmítnutý návrh'), withInfo?.info?.navrh === 2 && withInfo.outcome === 'again', withInfo);
      await db.query("delete from public.codepsat_chats where chat = 'já: s rozborem'");
      delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    } else {
      const e0 = (await adm('/data', H)).body;
      ok(L('data: i prázdná složka odpoví'), Array.isArray(e0.rows) && e0.whom.length === 8, e0);
    }
    for (let i = 0; i < 8; i += 1) o = await log_in('hadam');
    ok(L('…po pár pokusech konec, i se správným heslem'), (await log_in(PW)).status === 429, o);
    ok(L('…kdo už je přihlášený, zůstane'), (await adm('', { headers: { cookie: ck } })).status === 200);
    ok(L('stránka /admin se nemá objevit ve vyhledávači'), /noindex/.test(await (await fetch(`${base}/admin`)).text()));
  }
  srvU.kill();
}
{
  const { readyReply } = await import(`${APP}/lib/try.mjs`); const { SCENES } = await import(`${APP}/public/ukazky.js`);
  ok('ukázky: každá scéna má všechno', Object.values(SCENES).every((x) => x.chat.length === 2 && x.starts.length === 3 && x.tones.every((t) => x.ready[t])));
  ok('ukázka e-mailu drží řádky i tykání', readyReply('Ahoj Petře, přišla, díky!', 'auto', 'email').startsWith('Ahoj,\n\n') && /ti hodí/.test(readyReply('Ahoj Petře, přišla, díky!', 'auto', 'email')));
}

// ---------- další podržení ve stejném chatu: snímek se znovu nečte, jiný návrh z minulého přepisu ----------
{
  // JPEG „chatu“ se značkou pro napodobeninu Claude v komentáři (stejně jako tEXt u PNG)
  const W = 320, H = 700;
  const chatJpeg = (rows, kase, data, q = 80) => {
    const d = Buffer.alloc(W * H * 4, 255);
    for (const [x0, y0, w] of rows) for (let y = y0; y < y0 + 40; y += 1) for (let x = x0; x < x0 + w; x += 1) { const i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = 60; }
    const j = jpeg.encode({ width: W, height: H, data: d }, q).data;
    const txt = Buffer.from(`CASE:${kase};${data ? `DATA:${Buffer.from(JSON.stringify(data)).toString('base64')};` : ''}`);
    const com = Buffer.alloc(4); com[0] = 0xff; com[1] = 0xfe; com.writeUInt16BE(txt.length + 2, 2);
    return Buffer.concat([j.subarray(0, 2), com, txt, j.subarray(2)]);
  };
  const port = 4221;
  const srv = await start('Z', port, { CODEPSAT_THINK: '', CODEPSAT_DATA_DIR: clean(`${SCRATCH}/data-z`) });
  const send = async (id, body) => (await fetch(`http://127.0.0.1:${port}/api/reply`, { method: 'POST', headers: { 'content-type': 'image/jpeg', ...(id ? { 'x-codepsat-id': id } : {}) }, body })).json();
  const chatA = [[20, 140, 200], [100, 210, 200], [20, 280, 160]];
  const lastA = [{ side: 'vlevo', from: 'them', text: 'jdes zitra na ten koncert?' }];
  let n = claudeSeen.length;
  const a1 = await send(null, chatJpeg(chatA, 'ok', { last: lastA, vztah: 'kamarad', tah: 'odpovez', reply: 'jo jdu' }));
  ok('opakování: první podržení přečte snímek', a1.reply === 'jo jdu' && claudeSeen.slice(n).some((x) => x.task === 'reply' && x.media === 'image/jpeg'), [a1, claudeSeen.slice(n).map((x) => x.task)]);
  n = claudeSeen.length;
  // stejná obrazovka, jiná komprese; kdyby se četla znovu, odpověď by byla „ze snimku znovu“
  const a2 = await send(a1.id, chatJpeg(chatA, 'ok', { last: lastA, vztah: 'kamarad', tah: 'odpovez', reply: 'ze snimku znovu' }, 60));
  const seen2 = claudeSeen.slice(n);
  ok('opakování ve stejném chatu: snímek se znovu nečte', a2.reply && a2.reply !== 'ze snimku znovu' && !seen2.some((x) => x.media), [a2, seen2.map((x) => [x.task, x.media])]);
  ok('…jiný návrh se píše z textu a ví, co už nesedlo', seen2.some((x) => x.task === 'text' && x.roles.some((r) => r.includes('jdes zitra na ten koncert?')) && x.roles.some((r) => r.includes('„jo jdu“'))), seen2.map((x) => x.roles));
  ok('…a v logu je cesta „znovu“ bez učení', /cesta haiku-znovu/.test(logs.Z), logs.Z.slice(-400));
  n = claudeSeen.length;
  // jiný chat: obrazovka se liší, takže se snímek čte znovu a odpoví se na nový chat
  const lastB = [{ side: 'vlevo', from: 'them', text: 'posles mi ty fotky?' }];
  const b1 = await send(a1.id, chatJpeg([[20, 140, 120], [160, 210, 120], [20, 280, 240], [60, 350, 200]], 'ok', { last: lastB, vztah: 'kamarad', tah: 'odpovez', reply: 'jasne posilam' }));
  ok('jiný chat do 3 minut: snímek se přečte znovu a odpověď je k novému chatu', b1.reply === 'jasne posilam' && claudeSeen.slice(n).some((x) => x.task === 'reply' && x.media === 'image/jpeg'), [b1, claudeSeen.slice(n).map((x) => x.task)]);
  srv.kill();

  // Druhý nápad napsala AI už s první odpovědí. Druhé podržení proto přijde hned a nic nestojí. Server jako naostro: placení, učení, Sonnet 5.6.
  const p2 = 4239; const base = `http://127.0.0.1:${p2}`; const password = 'zkouska-druheho-1';
  const srv2 = await start('Z2', p2, { ...stripeEnv, CODEPSAT_FREE: '50', CODEPSAT_THINK: '', CODEPSAT_MODEL: 'claude-sonnet-5-6', CODEPSAT_ADMIN_PASSWORD: password, CODEPSAT_DATA_DIR: clean(`${SCRATCH}/data-z2`) });
  const press = async (id, body) => (await fetch(`${base}/api/reply`, { method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-codepsat-verze': '3', ...(id ? { 'x-codepsat-id': id } : {}) }, body })).json();
  const asked = (from) => claudeSeen.slice(from).filter((x) => !['read', 'style'].includes(x.task));
  const reads = () => claudeSeen.filter((x) => x.task === 'read').length;
  const rows = [[30, 160, 180], [140, 230, 150], [30, 300, 260]];
  const chat = { messages: [them('jdem v sobotu na bowling'), me('jo, kdo jde'), them('jen my dva zatim')], vztah: 'kamarad', tah: 'zareaguj', reply: 'tak vem jeste nekoho', jina: 'ja se nebojim prohry', other: 'treti napad' };
  const later = { ...chat, reply: 'SPATNE', jina: 'SPATNE' }; // kdyby se snímek četl znovu, přišlo by tohle
  const c1 = await press(null, chatJpeg(rows, 'ok', chat));
  n = claudeSeen.length;
  const c2 = await press(c1.id, chatJpeg(rows, 'ok', later, 60));
  ok('druhé podržení: nápad napsaný předem přijde bez jediného volání AI a počítá se jako jedna odpověď', c1.reply === 'tak vem jeste nekoho' && c2.reply === 'ja se nebojim prohry' && /^(Jiná odpověď|Víš to líp)/.test(c2.title) && c2.left === c1.left - 1 && !asked(n).length, [c1, c2, asked(n).map((x) => x.task)]);
  n = claudeSeen.length;
  const c3 = await press(c1.id, chatJpeg(rows, 'ok', later, 70));
  ok('…třetí napíše AI z textu a ví o obou, které nesedly', c3.reply === 'treti napad' && asked(n).map((x) => x.task).join() === 'text' && asked(n)[0].roles.at(-1).includes('tak vem jeste nekoho') && asked(n)[0].roles.at(-1).includes('ja se nebojim prohry'), [c3, asked(n).map((x) => x.roles)]);
  // mezi podrženími si v nastavení změní tón: připravený nápad je napsaný po staru
  const d1 = await press(null, chatJpeg(rows, 'ok', chat));
  const t = (await (await fetch(`${base}/api/link`, { method: 'POST', headers: { 'x-codepsat-id': d1.id } })).json()).t;
  const tone = await postJSON(p2, '/api/tone', { t, tone: 'flirt' });
  n = claudeSeen.length;
  const d2 = await press(d1.id, chatJpeg(rows, 'ok', later, 60));
  ok('po změně tónu se připravený nápad zahodí a napíše se nový', tone.status === 200 && d2.reply === 'treti napad' && asked(n).length === 1, [tone, d2, asked(n).map((x) => x.task)]);
  // rychlé čtení popletlo, kdo co napsal. Pečlivý přepis to pozná a nápad ze stejného čtení se nepoužije.
  const r0 = reads();
  const e1 = await press(null, chatJpeg(rows, 'ok', { ...chat, last: [{ side: 'vlevo', from: 'them', text: 'pujcis mi tu vrtacku' }, { side: 'vlevo', from: 'them', text: 'dik moc' }], messages: [them('ahoj'), me('pujcis mi tu vrtacku'), me('dik moc')] }));
  for (let i = 0; i < 60 && reads() === r0; i += 1) await sleep(50);
  await sleep(200);
  n = claudeSeen.length;
  const e2 = await press(e1.id, chatJpeg(rows, 'ok', later, 60));
  ok('popletené strany: připravený nápad se zahodí a napíše se nový', reads() === r0 + 1 && e2.reply && e2.reply !== chat.jina && asked(n).length === 1, [e1, e2, asked(n).map((x) => x.task)]);
  // první člověk už má naučený styl. Když učení vypne, nápad psaný podle něj se nepošle.
  const rowsF = [[20, 140, 120], [160, 210, 120], [20, 280, 240], [60, 350, 200]];
  const kolo = { ...chat, messages: [them('pujcis mi zitra kolo')], reply: 'na jak dlouho', jina: 'a kam pojedes' };
  const f1 = await press(c1.id, chatJpeg(rowsF, 'ok', kolo));
  const tc = (await (await fetch(`${base}/api/link`, { method: 'POST', headers: { 'x-codepsat-id': c1.id } })).json()).t;
  const off = await postJSON(p2, '/api/learn', { t: tc, on: false });
  n = claudeSeen.length;
  const f2 = await press(c1.id, chatJpeg(rowsF, 'ok', kolo, 60));
  ok('vypnuté učení platí hned: nápad psaný podle naučeného stylu se zahodí', f1.reply === 'na jak dlouho' && off.status === 200 && f2.reply && f2.reply !== kolo.jina && asked(n).length === 1, [f1, off, f2, asked(n).map((x) => x.task)]);
  const login = await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
  const o = await (await fetch(`${base}/api/admin?days=7`, { headers: { cookie: login.headers.get('set-cookie').split(';')[0] } })).json();
  ok('přehled: kolikrát byl nápad hotový předem a že to nezkresluje rychlost modelu', o.replies === 9 && o.ready === 1 && o.models.length === 1 && o.models[0].n === 8, [o.replies, o.ready, o.models]);
  srv2.kill();
}

// ---------- velikost snímku pro AI: odpověď z menšího, přepis na učení z většího, fotka cizího telefonu celá velká ----------
{
  const W = 800, H = 1739;
  const paint = (noise) => {
    const d = Buffer.alloc(W * H * 4, 255); let r = 7;
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
      const k = Math.floor(y / 130); const me = k % 2; const bubble = y % 130 < 90 && (me ? x > 380 && x < 770 : x > 30 && x < 420);
      let v = bubble ? (me ? 110 : 228) : 250;
      if (noise) { r = (r * 16807) % 2147483647; v = v * (0.92 - 0.3 * ((x - 380) / W) ** 2) + (r / 2147483647 - 0.5) * 16; }
      const i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, v));
    }
    return jpeg.encode({ width: W, height: H, data: d }, 80).data;
  };
  const port = 4223;
  const srv = await start('V', port, { ...stripeEnv, CODEPSAT_THINK: '', CODEPSAT_DATA_DIR: clean(`${SCRATCH}/data-v`) });
  const send = async (body) => (await fetch(`http://127.0.0.1:${port}/api/reply`, { method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-codepsat-verze': '5' }, body })).json();
  let n = claudeSeen.length;
  let x = await send(paint(false));
  await logged('V', /učení: uložený přepis/g, 1);
  const px = (task) => claudeSeen.slice(n).filter((y) => y.task === task).map((y) => y.px).join();
  ok('screenshot chatu: odpověď se čte ze 448 px, přepis na učení z 800 px', x.reply && px('reply') === '448' && px('read') === '800', [x, px('reply'), px('read'), logs.V.slice(-300)]);
  n = claudeSeen.length;
  x = await send(paint(true));
  ok('fotka displeje: odpověď se čte z 800 px', x.reply && px('reply') === '800', [x, px('reply')]);
  srv.kill();
}

// ---------- zahřívání paměti: hlavní zadání se pošle s pamětí hned po startu ----------
{
  const n = claudeSeen.length;
  const srvW = await start('W', 4222, { CODEPSAT_WARM: '1', CODEPSAT_DATA_DIR: clean(`${SCRATCH}/data-w`) });
  await new Promise((r) => setTimeout(r, 3800));
  const w = claudeSeen.slice(n).filter((x) => x.task === 'reply' && x.maxTokens === 1);
  ok('zahřívání: po startu jedno krátké volání s hlavním zadáním a pamětí', w.length === 1 && w[0].cached === '1h' && w[0].system.includes('Kdo co napsal'), claudeSeen.slice(n).map((x) => [x.task, x.maxTokens, x.cached]));
  ok('…v logu jen jednou a označené', (logs.W.match(/zahřívání/g) || []).length <= 1, logs.W.slice(-300));
  srvW.kill();
}

// ---------- zkratka: stažení, stěhování na novou adresu a výměna starších verzí ----------
{
  const srvV = await start('V', 4224, { CODEPSAT_SERVER_URL: 'https://blynkr.example/', CODEPSAT_SERVER_CHECK: '0', CODEPSAT_DATA_DIR: clean(`${SCRATCH}/data-v`) });
  let r = await fetch('http://127.0.0.1:4224/zkratka', { redirect: 'manual' });
  ok('zkratka: web nabízí blynkr.shortcut sám, bez nastavování', r.status === 302 && r.headers.get('location') === '/blynkr.shortcut', r.headers.get('location'));
  r = await fetch('http://127.0.0.1:4224/blynkr.shortcut');
  const f4 = Buffer.from(await r.arrayBuffer());
  ok('…soubor se jmenuje blynkr.shortcut (= název zkratky) a je podepsaný', r.status === 200 && /filename="blynkr.shortcut"/.test(r.headers.get('content-disposition') || '') && f4.subarray(0, 4).toString() === 'AEA1', r.headers.get('content-disposition'));
  const v4 = replyFrom(4224, { 'x-codepsat-verze': '4' });
  const first = await v4(null);
  ok('…verze 4 dostane číslo zkratky i novou adresu serveru (bez lomítka na konci)', first.reply && first.id && first.server === 'https://blynkr.example', first);
  const again4 = await v4(first.id, 'unreadable');
  ok('…novou adresu dostane i u chyby, ať se přestěhuje vždycky', again4.error === 'unreadable' && again4.server === 'https://blynkr.example', again4);
  const old3 = await replyFrom(4224, { 'x-codepsat-verze': '3' })(null); // vlastní číslo: připomínka chodí jednou denně na telefon a tamten už ji dostal
  ok('…verze 3 adresu nedostane (neumí ji uložit) a připomene se jí nová verze', old3.reply && !old3.server && /nová verze/.test(old3.title), old3);
  const there = await via(4224, 'blynkr.example', { 'x-codepsat-verze': '4', 'x-codepsat-id': first.id });
  ok('…na nové adrese už se stěhovat nemusí', there.reply && !there.server, there);

  // Verze 5 má číslo i adresu v jedné vizitce, kterou celou řídí server.
  const v5 = (host, card, more = {}) => via(4224, host, { 'x-codepsat-verze': '5', 'x-codepsat-id': card, ...more });
  const HOME = 'rizzai-production.up.railway.app'; const NEW = 'https://blynkr.example/api/reply#';
  const n5 = await v5(HOME, '');
  ok('verze 5: nové číslo přijde rovnou s novou adresou ve vizitce', n5.reply && n5.id.startsWith(NEW) && /^[\w-]{24}$/.test(n5.id.slice(NEW.length)) && !n5.server, n5);
  const n5b = await v5('blynkr.example', n5.id);
  ok('…s platnou vizitkou se nic neukládá', n5b.reply && !('id' in n5b) && !n5b.server, n5b);
  const from4 = await v5(HOME, first.id);
  ok('…číslo z verze 4 zůstane a dostane k sobě adresu', from4.reply && from4.id === NEW + first.id, from4);
  const from5 = await v5(HOME, `https://${HOME}/api/reply#${first.id}`);
  ok('…kdo má vizitku se starou adresou, přestěhuje se i s číslem', from5.reply && from5.id === NEW + first.id, from5);
  const err5 = await v5(HOME, first.id, { 'x-test': 'unreadable' });
  ok('…vizitka přijde i u chyby', err5.error === 'unreadable' && err5.id === NEW + first.id, err5);
  srvV.kill();

  // výměna starší zkratky codepsat za blynkr: nová pošle i staré číslo, takže počet odpovědí i předplatné zůstanou
  const srvY = await start('Y', 4231, { ...stripeEnv, CODEPSAT_FREE: '3', CODEPSAT_DATA_DIR: clean(`${SCRATCH}/data-y`) });
  const was = await replyFrom(4231, { 'x-codepsat-verze': '3' })(null);
  const swap = await replyFrom(4231, { 'x-codepsat-verze': '5', 'x-codepsat-stare-id': was.id })(null);
  ok('výměna zkratky: staré číslo platí dál, odpovědi se počítají od něj a zkratka si ho uloží', swap.reply && swap.id === was.id && swap.left === was.left - 1, [was, swap]);
  const after = await replyFrom(4231, { 'x-codepsat-verze': '5', 'x-codepsat-stare-id': was.id })(swap.id);
  ok('…podruhé už jede na svoje číslo a nic nového neukládá', after.reply && !after.id && after.left === was.left - 2, after);
  const ticket = await (await fetch('http://127.0.0.1:4231/api/link', { method: 'POST', headers: { 'x-codepsat-id': was.id } })).json();
  await postJSON(4231, '/api/checkout', { t: ticket.t });
  await hook(4231, { type: 'checkout.session.completed', data: { object: { id: 'cs_test_1', object: 'checkout.session', mode: 'subscription', subscription: 'sub_1', client_reference_id: sha(was.id), metadata: { phone: sha(was.id) }, customer: 'cus_1', payment_status: 'paid', status: 'complete' } } });
  const paid = await replyFrom(4231, { 'x-codepsat-verze': '5', 'x-codepsat-stare-id': was.id })(null);
  ok('…a předplatné ze staré zkratky platí i v nové', paid.reply && paid.left === null && paid.id === was.id, paid);
  const own = await replyFrom(4231, { 'x-codepsat-verze': '5' })(null);
  const both = await replyFrom(4231, { 'x-codepsat-verze': '5', 'x-codepsat-stare-id': was.id })(own.id);
  ok('…když má zkratka vlastní číslo, staré se nepoužije', both.reply && !both.id && both.left === own.left - 1, [own, both]);
  const junk = await replyFrom(4231, { 'x-codepsat-verze': '5', 'x-codepsat-stare-id': 'nesmysl' })(null);
  ok('…neplatné staré číslo se nepřevezme, zkratka dostane nové', junk.reply && junk.id && junk.id !== 'nesmysl' && junk.left === 2, junk);
  // chat kamaráda: nadpis „Ať kamarád odepíše“ má přednost, stará zkratka dostane připomínku až u další odpovědi
  const y3 = replyFrom(4231, { 'x-codepsat-verze': '3' });
  const pal = await y3(null, 'ok', { messages: [them('co mam odepsat?')], reply: 'pro kamose', cizi: 'ano' });
  const next3 = await y3(pal.id, 'ok', { messages: [them('jdes ven?')], reply: 'jo jasne' }); const later3 = await y3(pal.id, 'ok', { messages: [them('a v kolik?')], reply: 'v osm' });
  ok('stará zkratka: připomínka nepřebije „Ať kamarád odepíše“, přijde s další odpovědí a pak až zítra', /^Ať kamarád odepíše/.test(pal.title) && /nová verze v nastavení/.test(next3.title) && !/nová verze/.test(later3.title), [pal.title, next3.title, later3.title]);
  const plan3 = await y3(was.id, 'unreadable'); // má předplatné, takže neskončí u placení
  ok('…a z plochy otevře nastavení s výměnou', /[?&]nova=1/.test(plan3.url), plan3.url);
  ok('nová zkratka výměnu nenabízí', !/nova=/.test((await replyFrom(4231, { 'x-codepsat-verze': '5' })(was.id, 'unreadable')).url));
  const slow4 = replyFrom(4231, { 'x-codepsat-verze': '4' }); const w4 = await slow4(null); const w4b = await slow4(w4.id, 'ok', { messages: [them('dorazis?')], reply: 'jo' });
  ok('…verze 4 dostane návod na výměnu za stejně pojmenovanou', /[?&]nova=2/.test((await slow4(was.id, 'unreadable')).url));
  ok('verze 4 dál funguje, jen jí připomene rychlejší', w4.reply && w4b.reply && [w4.title, w4b.title].filter((x) => /nová verze v nastavení/.test(x)).length === 1, [w4.title, w4b.title]);

  // Bez stěhování: vizitka má adresu, na kterou se zkratka právě dovolala, ale jen když ji server zná.
  const y5 = (host, card, more = {}) => via(4231, host, { 'x-codepsat-verze': '5', 'x-codepsat-id': card, ...more });
  const known5 = await y5(HOME, own.id);
  ok('vizitka: skutečná adresa serveru a stejné číslo', known5.id === `https://${HOME}/api/reply#${own.id}`, known5);
  ok('…podruhé už se neposílá a počítá se stejnému číslu', await y5(HOME, known5.id).then((x) => !('id' in x) && (x.left === known5.left - 1 || x.error === 'paywall')), known5);
  const alien = await y5('podvrh.example', null, { 'x-forwarded-host': 'podvrh.example', 'x-forwarded-proto': 'https' });
  ok('…cizí adresa se do ní nedostane, přijde jen číslo', alien.id && /^[\w-]{24}$/.test(alien.id), alien);

  // Celá cesta: skutečný obsah zkratky (tools/zkratka.py) krok po kroku proti tomuhle serveru.
  const steps = stepsOf(buildShortcut());
  const kase = (reply) => png('ok', { messages: [them(`zprava ${reply}`)], reply });
  const sendTo = (port) => async (url, { headers, body }) => JSON.stringify(await via(port, url.host, headers, body));
  const files = new Map(); let step = 0;
  const press = (reply, port = 4231) => { const shift = (step += 1) * 60_000; return hold({ steps, files, shot: kase(reply), send: sendTo(port), ios: { now: () => Date.now() + shift } }); };
  const h1 = await press('prvni'); const saved = files.get('blynkr.txt');
  ok('skutečná zkratka, první podržení: odpověď ve schránce a vizitka uložená', h1.clipboard === 'prvni' && h1.notes.length === 1 && !h1.error && saved?.startsWith(`https://${HOME}/api/reply#`), [h1, saved]);
  const h2 = await press('druha');
  ok('…druhé podržení: čte jen okno a vizitku, číslo sedí a nic se nepřepisuje', h2.clipboard === 'druha' && h2.read.join() === 'blynkr-znovu.txt,blynkr.txt' && files.get('blynkr.txt') === saved && /poslední|zbývá|zbývají/.test(h2.notes[0][0]) && !h2.error, [h2, files.get('blynkr.txt')]);
  files.clear(); files.set('codepsat.txt', was.id); const h3 = await press('treti');
  ok('…výměna za codepsat: předplatné platí hned napoprvé a číslo si uloží', h3.clipboard === 'treti' && /stačí vložit/.test(h3.notes[0][0]) && files.get('blynkr.txt') === `https://${HOME}/api/reply#${was.id}`, [h3, [...files]]);
  files.clear(); files.set('blynkr.txt', was.id); files.set('codepsat.txt', own.id); const h4 = await press('ctvrta'); const h5 = await press('pata');
  ok('…výměna za verzi 4: platí vlastní číslo, podruhé už jede zkrácenou cestou', h4.clipboard === 'ctvrta' && /stačí vložit/.test(h4.notes[0][0]) && files.get('blynkr.txt') === `https://${HOME}/api/reply#${was.id}` && h5.clipboard === 'pata' && h5.read.join() === 'blynkr-znovu.txt,blynkr.txt', [h4, h5]);
  files.clear(); for (const x of ['a', 'b', 'c']) await press(x); const h6 = await press('d');
  ok('…po odpovědích zdarma otevře předplatné a schránku nechá být', h6.clipboard === null && h6.notes[0][0] === 'Odpovědi zdarma došly' && /\/ucet/.test(h6.opened) && !h6.vibrated, h6);
  srvY.kill();

  // pojistka: CODEPSAT_SHORTCUT_LATEST=3 na Railway vrátí na web starší zkratku a nikomu nic nepřipomíná
  const srvB3 = await start('B3', 4232, { CODEPSAT_SHORTCUT_LATEST: '3', CODEPSAT_DATA_DIR: clean(`${SCRATCH}/data-b3`) });
  r = await fetch('http://127.0.0.1:4232/zkratka', { redirect: 'manual' });
  const back3 = await replyFrom(4232, { 'x-codepsat-verze': '3' })(null);
  ok('pojistka: s CODEPSAT_SHORTCUT_LATEST=3 web zase nabízí codepsat.shortcut', r.headers.get('location') === '/codepsat.shortcut' && back3.reply && !/nová verze/.test(back3.title), [r.headers.get('location'), back3]);
  srvB3.kill();

  // stěhování celou cestou: zkratka si novou adresu uloží a příště volá ji
  const srvZ = await start('Z', 4239, { CODEPSAT_SERVER_URL: 'https://blynkr.example', CODEPSAT_SERVER_CHECK: '0', CODEPSAT_DATA_DIR: clean(`${SCRATCH}/data-z`) });
  files.clear(); const z1 = await press('pred stehovanim', 4239); const z2 = await press('po stehovani', 4239);
  ok('skutečná zkratka: po stěhování volá novou adresu', z1.host === HOME && z2.host === 'blynkr.example' && z2.clipboard === 'po stehovani' && !z2.error, [z1.host, z2.host, [...files]]);
  srvZ.kill();

  // adresa, kde server neodpovídá (překlep, doména ještě nefunguje): zkratky se nestěhují, jinak by se odřízly
  const srvX = await start('X', 4229, { CODEPSAT_SERVER_URL: 'https://blynkr.invalid', CODEPSAT_DATA_DIR: clean(`${SCRATCH}/data-x`) });
  const dead = await replyFrom(4229, { 'x-codepsat-verze': '4' })(null);
  ok('…na adresu, kde server neodpovídá, se zkratky nestěhují', dead.reply && dead.id && !dead.server, dead);
  const dead5 = await via(4229, HOME, { 'x-codepsat-verze': '5' });
  ok('…ani verze 5, ta dostane vizitku s adresou, která funguje', dead5.id?.startsWith(`https://${HOME}/api/reply#`), dead5);
  srvX.kill();
}

// ---------- paměť na rozjetý chat ----------
{
  const port = 4235;
  const srv = await start('P', port, { ...stripeEnv, CODEPSAT_FREE: '50', CODEPSAT_THINK: '', CODEPSAT_DATA_DIR: clean(`${SCRATCH}/data-p`) });
  const send = async (id, lines) => {
    const messages = lines.map((t) => ({ from: t[0] === '>' ? 'me' : 'them', text: t.replace('>', '') }));
    const j = chatScreen(lines); const txt = Buffer.from(`CASE:ok;DATA:${Buffer.from(JSON.stringify({ messages, vztah: 'kamarad', tah: 'odpovez', reply: 'jo jasne' })).toString('base64')};`);
    const com = Buffer.alloc(4); com[0] = 0xff; com[1] = 0xfe; com.writeUInt16BE(txt.length + 2, 2);
    return (await fetch(`http://127.0.0.1:${port}/api/reply`, { method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-codepsat-verze': '5', ...(id ? { 'x-codepsat-id': id } : {}) }, body: Buffer.concat([j.subarray(0, 2), com, txt, j.subarray(2)]) })).json();
  };
  const first = ['pojedem na tu chatu', '>jj vezmu stan', '>ten zelenej pro tri', 'to bude paradni vylet', '>uz se tesim', 'ja taky moc', 'a co spacaky', '>ty ma bracha', 'super tak jo', 'ja beru varic', '>a konvici taky ne'];
  const later = [...first.slice(3), 'konvici mam', '>tak dobry', 'a kolik se nas vejde do stanu'];
  const knew = (from) => claudeSeen.slice(from).some((x) => x.task === 'reply' && /zaznělo dřív[^]*P: ten zelenej pro tri/.test(x.text || ''));
  const p1 = await send(null, first);
  await logged('P', /učení: uložený přepis/g, 1);
  let n = claudeSeen.length;
  const p2 = await send(p1.id, later);
  ok('rozjetý chat: AI ví i to, co z obrazovky mezitím odjelo', p2.reply && knew(n), [p2, claudeSeen.slice(n).map((x) => [x.task, x.text])]);
  await logged('P', /učení: uložený přepis/g, 2);
  n = claudeSeen.length;
  await send(p1.id, ['mas ten klic od sklepa', '>nemam dala jsem ho tobe', 'aha tak hledam', '>zkus bundu', 'tam neni', '>a kuchyn', 'ted koukam', 'nikde neni']);
  ok('…do jiného chatu se nic z toho nedostane', claudeSeen.length > n && !claudeSeen.slice(n).some((x) => /zaznělo dřív/.test(x.text || '')), claudeSeen.slice(n).map((x) => x.text));
  const tk = (await (await fetch(`http://127.0.0.1:${port}/api/link`, { method: 'POST', headers: { 'x-codepsat-id': p1.id } })).json()).t;
  await logged('P', /učení: uložený přepis/g, 3);
  const off = await postJSON(port, '/api/learn', { t: tk, on: false });
  n = claudeSeen.length;
  await send(p1.id, [...later.slice(2), '>asi tri', 'nas je ale ctyri']);
  ok('…a po vypnutí učení si nepamatuje nic', off.status === 200 && claudeSeen.length > n && !claudeSeen.slice(n).some((x) => /zaznělo dřív/.test(x.text || '')), [off, claudeSeen.slice(n).map((x) => x.text)]);
  srv.kill();
}

// ---------- databáze: nastavení se načítá dopředu a výpadek odpověď nezastaví ----------
{
  const env = { ...stripeEnv, CODEPSAT_FREE: '50', CODEPSAT_DB_WAIT: '400', SUPABASE_URL: `http://127.0.0.1:${SUPA}`, SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test' };
  const s1 = await start('W', 4233, env);
  const w1 = await replyFrom(4233)(null);
  s1.kill();
  const s2 = await start('W2', 4234, env); // po restartu o zkratce nic neví
  const w = replyFrom(4234);
  Object.assign(trouble, { wait: 350, only: /codepsat_take/ });
  let n = claudeSeen.length; let t0 = Date.now();
  const w2 = await w(w1.id);
  const began = claudeSeen.slice(n).find((x) => x.task === 'reply')?.at - t0;
  ok(`databáze: nastavení se načte, zatímco chodí snímek, a píše se dřív, než se odpověď odečte (${began} ms)`, w2.reply && w2.left === 48 && began < 330, [w1, w2, began]);
  Object.assign(trouble, { wait: 2500, only: null }); t0 = Date.now();
  const w3 = await w(w1.id);
  ok('databáze se zasekla: odpověď přijde i tak, jen bez počtu zbývajících', w3.reply && w3.left === null && !w3.error && Date.now() - t0 < 1800, [w3, Date.now() - t0]);
  Object.assign(trouble, { wait: 0, fail: true });
  const w4 = await w(null);
  ok('databáze neběží: i nová zkratka dostane odpověď a svoje číslo', w4.reply && w4.id && w4.left === null && /odpovídám bez něj/.test(logs.W2), w4);
  trouble.fail = false;
  const w5 = await w(w4.id);
  ok('…a až naběhne, počítá se normálně dál', w5.reply && w5.left >= 47 && w5.left <= 49, w5);
  const tk = (await (await fetch('http://127.0.0.1:4234/api/link', { method: 'POST', headers: { 'x-codepsat-id': w4.id } })).json()).t;
  const tone = await postJSON(4234, '/api/tone', { t: tk, tone: 'flirt' });
  n = claudeSeen.length;
  await w(w4.id);
  ok('změna tónu v nastavení platí hned pro další odpověď', tone.status === 200 && /víc do flirtu/.test(claudeSeen.slice(n).find((x) => x.task === 'reply')?.text || ''), [tone, claudeSeen.slice(n).map((x) => x.text)]);
  // souběh /api/reply s vypnutím učení a smazáním „o mně“: doběhlý take nesmí vrátit smazaný styl ani „o mně“ do cache known
  const wr = await replyFrom(4234, { 'x-codepsat-verze': '5' })(null);
  const tkr = (await (await fetch('http://127.0.0.1:4234/api/link', { method: 'POST', headers: { 'x-codepsat-id': wr.id } })).json()).t;
  await postJSON(4234, '/api/about', { t: tkr, about: 'STARE_ABOUT_SOUBEH' });
  await db.query('update public.codepsat_phones set learn = true, style = $1 where id = $2', [JSON.stringify({ v: 3, text: 'STARY_STYL_SOUBEH', zpravy: [{ k: 'kamarad', t: 'cauky' }] }), sha(wr.id)]);
  Object.assign(trouble, { wait: 0, after: 250, only: /codepsat_take/ });
  const inFlight = w(wr.id);
  await sleep(60);
  const offR = await postJSON(4234, '/api/learn', { t: tkr, on: false });
  const clrAbout = await postJSON(4234, '/api/about', { t: tkr, about: '' });
  await inFlight;
  Object.assign(trouble, { after: 0, only: null });
  n = claudeSeen.length;
  await w(wr.id);
  const afterPrompt = claudeSeen.slice(n).find((x) => x.task === 'reply')?.text || '';
  ok('souběh /api/reply s vypnutím učení nevrátí smazaný styl ani „o mně“ do cache', offR.status === 200 && clrAbout.status === 200 && !afterPrompt.includes('STARY_STYL_SOUBEH') && !afterPrompt.includes('STARE_ABOUT_SOUBEH'), afterPrompt);
  s2.kill();
}

// ================= všechno od všech: celý přepis se jmény, s kým, z jakého zařízení, a k němu snímek =================
{
  const port = 4236; const base = `http://127.0.0.1:${port}`; const password = 'zkouska-prehledu-1';
  // plná šířka: jinak by se snímek pro odpověď zmenšil a napodobenina AI by z něj nepřečetla, co na něm je
  const srv = await start('C', port, { ...stripeEnv, CODEPSAT_FREE: '50', CODEPSAT_THINK: '', CODEPSAT_SIRKA: '800', CODEPSAT_ADMIN_PASSWORD: password, SUPABASE_URL: `http://127.0.0.1:${SUPA}`, SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test' });
  const hold = async (id, lines, more) => {
    const messages = lines.map((t) => ({ from: t[0] === '>' ? 'me' : 'them', text: t.replace('>', '') }));
    const j = chatScreen(lines, { h: 869 });
    const txt = Buffer.from(`CASE:ok;DATA:${Buffer.from(JSON.stringify({ messages, last: messages.slice(-4).map((m) => ({ side: m.from === 'me' ? 'vpravo' : 'vlevo', ...m })), vztah: 'kamarad', tah: 'odpovez', reply: 'jo jasne', ...more })).toString('base64')};`);
    const com = Buffer.alloc(4); com[0] = 0xff; com[1] = 0xfe; com.writeUInt16BE(txt.length + 2, 2);
    const body = Buffer.concat([j.subarray(0, 2), com, txt, j.subarray(2)]);
    const out = await (await fetch(`${base}/api/reply`, { method: 'POST', headers: { 'content-type': 'image/jpeg', 'user-agent': 'Zkratky/1.0 CFNetwork/3860.1 Darwin/25.6.0', 'x-codepsat-verze': '5', ...(id ? { 'x-codepsat-id': id } : {}) }, body })).json();
    return { ...out, body };
  };
  const a1 = await hold(null, ['prijede i Honza', '>jo Honza taky a veme varic', 'dobre tak v kolik'], { names: ['Honza'], title: 'Bara, @bara', reply: 'v osm, Honza prijede pozdeji', rozepsano: 'v os' });
  const b1 = await hold(null, ['mas klic od sklepa', '>nemam dala jsem ho Petrovi', 'aha tak nic'], { names: ['Petrovi'], title: 'Mamka' });
  await logged('C', /učení: uložený přepis/g, 2);
  const login = await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const adm = (p, o = {}) => fetch(`${base}/api/admin/${p}`, { ...o, headers: { cookie, ...(o.body ? { 'content-type': 'application/json' } : {}) } });
  const list = async () => (await adm('data')).json();
  const has = (word) => (r) => r.messages.some((m) => m.text.includes(word));
  let d = await list();
  const ra = d.rows.find(has('veme varic')); const rb = d.rows.find(has('mas klic'));
  ok('od každého je v přehledu celý přepis i se jmény, s kým si píše a z jakého zařízení', ra?.messages[1].text === 'jo Honza taky a veme varic' && ra.reply === 'v osm, Honza prijede pozdeji' && ra.who === 'Bara, @bara' && ra.device === 'asi iPhone 16 Pro Max nebo 17 Pro Max, iOS 26.6' && rb?.messages[1].text === 'nemam dala jsem ho Petrovi' && rb.who === 'Mamka' && ra.person !== rb.person && !ra.name && d.trouble === null && d.old === false, [ra, rb, d.trouble]);
  const shot = await adm(`data/${ra.id}/snimek`);
  ok('…a celý snímek přesně tak, jak přišel z telefonu', ra.picture === `/api/admin/data/${ra.id}/snimek` && shot.status === 200 && shot.headers.get('content-type') === 'image/jpeg' && shot.headers.get('cache-control') === 'no-store' && Buffer.from(await shot.arrayBuffer()).equals(a1.body) && Buffer.from(await (await adm(`data/${rb.id}/snimek`)).arrayBuffer()).equals(b1.body), [ra.picture, shot.status]);
  ok('…složka se snímky je uzavřená a bez přihlášení nikdo nic neuvidí', disk.bucket?.public === false && (await fetch(`${base}/api/admin/data/${ra.id}/snimek`)).status === 401 && (await fetch(`${base}/api/admin/data`)).status === 401 && (await fetch(`${base}/api/admin/data/${ra.id}/clovek`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"name":"Nikdo"}' })).status === 401);
  const styles = JSON.stringify([await phoneOf(a1.id), await phoneOf(b1.id)]);
  ok('…naučený styl je bez jmen', !/Honz|Petr|Bara|Mamka/.test(styles), styles);
  const named = await adm(`data/${ra.id}/clovek`, { method: 'POST', body: JSON.stringify({ name: '  Adam  ' }) });
  await hold(a1.id, ['dobre tak v kolik', '>v osm u Honzy', 'ok a Petra dorazi'], { names: ['Honzy', 'Petra'], title: 'Bara, @bara' });
  await logged('C', /učení: uložený přepis/g, 3);
  d = await list();
  ok('telefon jde pojmenovat a jméno je u všech jeho konverzací', named.status === 200 && d.rows.find(has('v osm u Honzy'))?.name === 'Adam' && d.rows.find(has('veme varic')).name === 'Adam' && d.rows.find(has('mas klic')).name === null && (await adm('data/999999999/clovek', { method: 'POST', body: '{"name":"x"}' })).status === 404 && (await adm('data/999999999/snimek')).status === 404, [named.status, d.rows.slice(0, 3)]);
  const csv = await (await adm('data.csv')).text();
  const line = csv.split('\r\n').find((x) => x.includes('veme varic')) || csv.slice(0, 900);
  ok('stažená tabulka: čí je telefon, zařízení, s kým, rozepsaný text, jména a odkaz na snímek', /"Adam";"asi iPhone 16 Pro Max nebo 17 Pro Max, iOS 26\.6";"Bara, @bara"/.test(line) && line.includes(`;"Honza";"chat";"${base}/api/admin/data/${ra.id}/snimek"`), line);
  await hold(b1.id, ['prvni mail'], { kind: 'email', title: 'Realitka', last: [{ side: 'vlevo', from: 'them', text: 'Dobrý den, posíláme smlouvu k podpisu.' }], reply: 'Dobrý den,\n\nděkuji, projdu ji.\n\nS pozdravem' });
  await logged('C', /uložené bez učení \(email\)/g);
  const mail = (await list()).rows.find((r) => r.kind === 'email' && r.who === 'Realitka');
  ok('e-mail se uloží taky, i se snímkem', /projdu ji/.test(mail?.reply || '') && (await adm(`data/${mail.id}/snimek`)).status === 200, mail);
  Object.assign(trouble, { fail: true, only: /storage/ });
  await hold(a1.id, ['ok a Petra dorazi', '>jo ale pozdeji', 'super diky moc'], { names: ['Petra'] });
  await logged('C', /učení: uložený přepis/g, 4);
  const ticket = (await (await fetch(`${base}/api/link`, { method: 'POST', headers: { 'x-codepsat-id': a1.id } })).json()).t;
  const stuck = await postJSON(port, '/api/learn', { t: ticket, on: false });
  Object.assign(trouble, { fail: false, only: null });
  d = await list();
  ok('když snímek uložit nejde, text zůstane a v přehledu je proč', d.rows.some(has('jo ale pozdeji')) && /503/.test(d.trouble || ''), [d.trouble, d.rows[0]]);
  ok('když snímky smazat nejde, vypnutí učení ohlásí chybu a nic netvrdí', stuck.status === 502 && (await phoneOf(a1.id)).learn === true && (await chatsOf(a1.id)).length === 3, stuck);
  const gone = await adm(`data/${ra.id}`, { method: 'DELETE' });
  ok('smazaná konverzace vezme s sebou i snímek', gone.status === 200 && (await adm(`data/${ra.id}/snimek`)).status === 404 && ![...disk.all.keys()].some((k) => k.endsWith(`/${ra.id}`)), [...disk.all.keys()]);
  await hold(a1.id, ['super diky moc', '>neni zac', 'tak zitra ahoj'], {});
  await logged('C', /učení: uložený přepis/g, 5);
  const mine = (await chatsOf(a1.id)).map((r) => r.id); const kept = (id) => [...disk.all.keys()].some((k) => k.endsWith(`/${id}`));
  const before = mine.filter(kept).length;
  const off = await postJSON(port, '/api/learn', { t: ticket, on: false });
  ok('vypnutí učení smaže všechny jeho snímky, texty i jméno, cizí nechá', before === 2 && off.status === 200 && !/Adam/.test(disk.all.get('jmena.json').bytes.toString()) && !mine.some(kept) && (await chatsOf(a1.id)).length === 0 && kept(rb.id), [before, off, [...disk.all.keys()]]);
  ok('v logu nejsou jména ani obsah chatů', !/Honz|Petr|Bara|Mamka|varic|Realitka/.test(logs.C), logs.C.match(/.*(Honz|Petr|Bara|Mamka|varic|Realitka).*/)?.[0]);
  srv.kill();
}

for (const [k, v] of Object.entries(logs)) console.log(`\n--- log serveru ${k} ---\n` + v.trim());
console.log(bad ? `\n${bad} CHYB` : '\nVšechno v pořádku');
claude.close(); stripe.close(); supa.close(); process.exit(bad ? 1 : 0);
