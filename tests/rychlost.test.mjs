// Rychlost a chování optimalizací:
// 1. vložený vlastní návrh v poli (hned pošle next po poli draft)
// 2. jedno dekódování JPEG ze zkratky (shoda otisku a pixelů)
// 3. KNOWN_FOR 7 dní (zahození při všech změnách + zastaralé left/plus nerozhodují)
// 4. měření nahrani, priprava, kb pro /admin → Provoz
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import jpeg from 'jpeg-js';
import sharp from 'sharp';
import { shrink, smaller, prepare } from '../lib/image.mjs';
import { screenOf } from '../lib/screen.mjs';
import { phoneTime } from '../lib/stats.mjs';
import { database, supabase, trouble } from './supabase-mock.mjs';
import { chatScreen } from './obrazovka.mjs';
import { shortly } from './tvar.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRATCH_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'blynkr-rychlost-'));
const CLAUDE_PORT = 4261, STRIPE_PORT = 4262, SUPA_PORT = 4263, SRV_PORT = 4264;

let bad = 0;
const ok = (label, cond, extra) => { if (!cond) bad += 1; console.log(cond ? 'ok   ' : 'CHYBA', label, cond ? '' : JSON.stringify(extra)?.slice(0, 700)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const median = (arr) => { const s = [...arr].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

// ---------- 1. Falešná Claude API (stream po polích) ----------
let scene = {};
const calls = [];
const claude = http.createServer(async (req, res) => {
  let raw = ''; for await (const c of req) raw += c;
  const body = JSON.parse(raw);
  const props = body.output_config.format.schema.properties;
  const task = props.names ? 'read' : props.za_uzivatele ? 'text' : props.kdo ? 'mine' : 'reply';
  const parts = body.messages.flatMap((m) => (Array.isArray(m.content) ? m.content : []));
  const img = parts.find((p) => p.type === 'image');
  const txt = parts.filter((p) => p.type === 'text').map((p) => p.text).join('\n');
  const rawImg = img ? Buffer.from(img.source.data, 'base64').toString('latin1') : '';
  const plan = JSON.parse(Buffer.from(rawImg.match(/PLAN:([A-Za-z0-9+/=]+);/)?.[1] || 'e30=', 'base64').toString('utf8'));
  const entry = { task, at: Date.now(), text: txt, aborted: false };
  calls.push(entry);
  res.on('close', () => { entry.aborted = !res.writableEnded; });
  const ev = (type, x) => { if (!res.destroyed) res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...x })}\n\n`); };
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  ev('message_start', { message: { id: 'msg_m', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 3000, output_tokens: 1 } } });
  const active = Object.keys(plan).length ? plan : scene;
  const ttft = active.ttft ?? 0;
  const step = active.step ?? 0;
  if (ttft) await sleep(ttft);
  if (res.destroyed) return;
  const lastLines = (active.last || [{ side: 'vlevo', from: 'them', text: 'jdem ven?' }]).map((m) => `${m.side === 'vpravo' ? 'P' : 'L'}: ${m.text}`).join('\n');
  const data = task === 'read' ? { kind: 'chat', app: 'instagram', messages: active.last || [{ side: 'vlevo', from: 'them', text: 'jdem ven?' }], names: [], private: false, title: '' }
    : task === 'text' ? { za_uzivatele: 'nic', reply: active.second || 'treti z textu' }
      : task === 'mine' ? { kdo: 'ja', reply: active.second || 'druhe kolo' }
        : active.unreadable ? shortly({ kind: 'jine', problem: 'Na obrazovce je plocha.' })
          : shortly({ vztah: 'kamarad', ...active, last: lastLines });
  const pieces = Object.entries(data).map(([k, v], i) => `${i ? ', ' : '{'}${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
  for (const piece of pieces) {
    if (res.destroyed) return;
    ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: piece } });
    if (step) await sleep(step);
  }
  if (res.destroyed) return;
  ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: '}' } });
  ev('content_block_stop', { index: 0 });
  ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { input_tokens: 3000, output_tokens: 90 } });
  ev('message_stop', {});
  res.end();
}).listen(CLAUDE_PORT);

// ---------- Bod 1: přímé měření ai.reply ----------
process.env.ANTHROPIC_API_KEY = 'sk-test-nic';
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${CLAUDE_PORT}`;
process.env.CODEPSAT_MODEL = 'claude-sonnet-5-6';
process.env.CODEPSAT_WARM = '0';
process.env.CODEPSAT_SLOW = '5000';
delete process.env.ANTHROPIC_AUTH_TOKEN;

const { createAI } = await import('../lib/ai.mjs');
const { reply } = await createAI();
const dummyImg = { type: 'image/jpeg', data: 'AAAA' };
const L = (text) => [{ side: 'vlevo', from: 'them', text }];

scene = { last: L('jdem ven?'), reply: 'jo, kam?', jina: 'a co treba kino', ttft: 0, step: 0 };
const first = await reply({ image: dummyImg, tone: null, style: null, shown: [], about: null });

calls.length = 0;
scene = { last: L('jdem ven?'), rozepsano: 'jo, kam?', reply: 'jo, kam?', jina: 'neco jineho', ttft: 250, step: 40 };
const t1 = performance.now();
const second = await reply({
  image: dummyImg, tone: null, style: null, shown: [], about: null,
  seen: { last: first.last, texts: [first.reply], info: first.info, next: first.next, same: false },
});
const bod1Ms = Math.round(performance.now() - t1);
await sleep(60);
const bod1Calls = calls.length;
const bod1Tasks = calls.map((c) => c.task);
ok('bod 1: vložený vlastní návrh vrátí next po jednom utnutém volání AI a počítá cenu', second.reply === 'a co treba kino' && second.route === 'predem' && second.same && bod1Calls === 1 && calls[0].aborted && second.spent.length === 1 && bod1Ms < 550, { second, bod1Ms, bod1Calls, aborted: calls[0]?.aborted });

// ---------- Bod 2: 800 × 1739 JPEG, medián z 50 běhů (před vs po) + shoda otisku a pixelů ----------
const W = 800, H = 1739;
const buf = Buffer.alloc(W * H * 4, 255);
for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
  const k = Math.floor(y / 130); const me = k % 2;
  const bubble = y % 130 < 90 && (me ? x > 380 && x < 770 : x > 30 && x < 420);
  const v = bubble ? (me ? 110 : 228) : 250;
  const i = (y * W + x) * 4; buf[i] = buf[i + 1] = buf[i + 2] = v;
}
const shot800 = jpeg.encode({ width: W, height: H, data: buf }, 80).data;

for (let i = 0; i < 3; i += 1) {
  const s = await shrink(shot800, 'image/jpeg');
  await Promise.all([screenOf(s.data, s.type), smaller(s.data, s.type)]);
  await prepare(shot800, 'image/jpeg');
}
const timesOld = [];
const timesNew = [];
for (let i = 0; i < 10; i += 1) {
  const t0 = performance.now();
  const s = await shrink(shot800, 'image/jpeg');
  await Promise.all([screenOf(s.data, s.type), smaller(s.data, s.type)]);
  timesOld.push(performance.now() - t0);
  const t1 = performance.now();
  await prepare(shot800, 'image/jpeg');
  timesNew.push(performance.now() - t1);
}
const [oldSmall] = [await shrink(shot800, 'image/jpeg')];
const [oldFp, oldLighter] = await Promise.all([screenOf(oldSmall.data, oldSmall.type), smaller(oldSmall.data, oldSmall.type)]);
const fast = await prepare(shot800, 'image/jpeg');
const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
ok('bod 2: otisk obrazovky je po jednom dekódování naprosto stejný', fast.fp.w === oldFp.w && fast.fp.h === oldFp.h && fast.fp.flat === oldFp.flat && eq(fast.fp.grid, oldFp.grid) && eq(fast.fp.ink, oldFp.ink) && eq(fast.fp.head, oldFp.head) && eq(fast.fp.over, oldFp.over) && eq(fast.fp.under, oldFp.under));
const [pxOld, pxNew] = await Promise.all([
  sharp(oldLighter.data).toColourspace('srgb').removeAlpha().raw().toBuffer(),
  sharp(fast.lighter.data).toColourspace('srgb').removeAlpha().raw().toBuffer(),
]);
let maxDiff = 0;
for (let i = 0; i < pxOld.length; i += 1) { const d = Math.abs(pxOld[i] - pxNew[i]); if (d > maxDiff) maxDiff = d; }
ok(`bod 2: menší snímek má rozdíl pixelů nejvýš 2 z 255 (${maxDiff}, medián ${median(timesOld).toFixed(1)} → ${median(timesNew).toFixed(1)} ms)`, pxOld.length === pxNew.length && maxDiff <= 2);

// ---------- Celý server pro body 1, 3 a 4 ----------
const stripe = http.createServer(async (req, res) => {
  for await (const _ of req) { /* nic */ }
  const send = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.url.startsWith('/v1/prices/')) return send({ id: 'price_test', object: 'price', unit_amount: 19900, currency: 'czk', recurring: { interval: 'month', interval_count: 1 } });
  if (req.url.startsWith('/v1/billing_portal/configurations')) return send({ object: 'list', data: [{ id: 'bpc_1' }] });
  if (/\/balance_transactions$/.test(req.url)) return send({ id: 'cbtxn_1', object: 'customer_balance_transaction' });
  return send({});
}).listen(STRIPE_PORT);

const db = await database(`${APP}/supabase/schema.sql`);
const { server: supa } = supabase(db, SUPA_PORT);
const PW = 'dlouhe-heslo-rychlost';
const srv = spawn('node', ['server.mjs'], {
  cwd: APP,
  env: {
    ...process.env,
    PORT: String(SRV_PORT),
    ANTHROPIC_API_KEY: 'sk-test-nic',
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${CLAUDE_PORT}`,
    CODEPSAT_MODEL: 'claude-sonnet-5-6',
    CODEPSAT_WARM: '0',
    CODEPSAT_SLOW: '5000',
    CODEPSAT_SIRKA: '800', // ať komentář PLAN zůstane v JPEG pro napodobeninu Claude
    CODEPSAT_FREE: '1',
    CODEPSAT_PER_IP: '0',
    CODEPSAT_NEW_PER_IP: '0',
    CODEPSAT_HOUR_CAP: '0',
    CODEPSAT_API_PER_IP: '0',
    CODEPSAT_SECRET: 'tajne-na-rychlost',
    CODEPSAT_ADMIN_PASSWORD: PW,
    STRIPE_SECRET_KEY: 'sk_test_nic',
    STRIPE_PRICE: 'price_test',
    STRIPE_WEBHOOK_SECRET: 'whsec_test',
    STRIPE_API_BASE: `http://127.0.0.1:${STRIPE_PORT}`,
    SUPABASE_URL: `http://127.0.0.1:${SUPA_PORT}`,
    SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let srvLog = '';
srv.stdout.on('data', (c) => { srvLog += c; });
srv.stderr.on('data', (c) => { srvLog += c; });
for (let i = 0; i < 60; i += 1) { try { if ((await fetch(`http://127.0.0.1:${SRV_PORT}/api/status`)).ok) break; } catch { /* startuje */ } await sleep(100); }

const withPlan = (jpg, plan) => {
  const txt = Buffer.from(`PLAN:${Buffer.from(JSON.stringify(plan)).toString('base64')};`);
  const com = Buffer.alloc(4); com[0] = 0xff; com[1] = 0xfe; com.writeUInt16BE(txt.length + 2, 2);
  return Buffer.concat([jpg.subarray(0, 2), com, txt, jpg.subarray(2)]);
};
const press = async (id, body, headers = {}) => (await fetch(`http://127.0.0.1:${SRV_PORT}/api/reply`, {
  method: 'POST',
  headers: { 'content-type': 'image/jpeg', 'x-codepsat-verze': '5', ...(id ? { 'x-codepsat-id': id } : {}), ...headers },
  body,
})).json();
const postJSON = async (p, body, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${SRV_PORT}${p}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null), cookie: r.headers.get('set-cookie') };
};
const ticketOf = async (id) => (await postJSON('/api/link', {}, { 'x-codepsat-id': id })).body.t;

// ---------- Bod 1 přes celý server (klávesnice posune chat + pravidla writeFor) ----------
{
  const id = 'rychlost-vlozeny-navrh-1';
  await db.query('insert into public.codepsat_phones (id, free_used, plus_until) values ($1, 0, now() + interval \'30 days\')', [sha(id)]);
  const kb = (put) => { for (let y = 500; y < 860; y += 1) for (let x = 0; x < 400; x += 1) put(x, y, 210); };
  const s1 = withPlan(chatScreen(['jdem ven?'], { w: 400, h: 860, name: 'karel n' }), { last: L('jdem ven?'), reply: 'jo, kam?', jina: 'a co treba kino', ttft: 0, step: 0 });
  const s2 = withPlan(chatScreen(['jdem ven?'], { w: 400, h: 860, name: 'karel n', extra: kb }), { last: L('jdem ven?'), rozepsano: 'jo, kam?', reply: 'jo, kam?', second: 'treti z textu', ttft: 40, step: 20 });
  const r1 = await press(id, s1);
  const c0 = calls.length;
  const r2 = await press(id, s2);
  const asked = calls.slice(c0).filter((x) => x.task !== 'read');
  ok('bod 1 (server): klávesnice posunula chat + vložený návrh → pošle next na 1 volání AI', r1.reply === 'jo, kam?' && r2.reply === 'a co treba kino' && /^(Jiná odpověď|Víš to líp)/.test(r2.title) && asked.length === 1 && asked[0].task === 'reply', [r1, r2, asked]);

  // změna tónu mezi podrženími → writeFor nepovolí starý next
  await press(id, s1);
  const tk = await ticketOf(id);
  await postJSON('/api/tone', { t: tk, tone: 'flirt' });
  const c1 = calls.length;
  const rTone = await press(id, s2);
  ok('bod 1 (server): po změně tónu se starý next nepošle', rTone.reply === 'treti z textu' && calls.slice(c1).filter((x) => x.task !== 'read').map((x) => x.task).join() === 'reply,text', [rTone, calls.slice(c1).map((x) => x.task)]);

  // změna „o mně“ → writeFor nepovolí starý next
  await press(id, s1);
  await postJSON('/api/about', { t: tk, about: 'bydlim v brne' });
  const c2 = calls.length;
  const rAbout = await press(id, s2);
  ok('bod 1 (server): po změně „o mně“ se starý next nepošle', rAbout.reply === 'treti z textu' && calls.slice(c2).filter((x) => x.task !== 'read').map((x) => x.task).join() === 'reply,text', [rAbout, calls.slice(c2).map((x) => x.task)]);

  // vypnutí učení → shown smazáno, starý next se nepošle
  await press(id, s1);
  await postJSON('/api/learn', { t: tk, on: false });
  const c3 = calls.length;
  const rLearn = await press(id, s2);
  ok('bod 1 (server): po vypnutí učení se starý next nepošle', rLearn.reply && rLearn.reply !== 'a co treba kino', [rLearn, calls.slice(c3).map((x) => x.task)]);

  // zavěšení klienta po utnutém volání AI (route predem, ale AI se volala): strop se nesmí vrátit přes booked.undo()
  const CAP_PORT = 4265;
  const srvCap = spawn('node', ['server.mjs'], {
    cwd: APP,
    env: {
      ...process.env,
      PORT: String(CAP_PORT),
      ANTHROPIC_API_KEY: 'sk-test-nic',
      ANTHROPIC_BASE_URL: `http://127.0.0.1:${CLAUDE_PORT}`,
      CODEPSAT_MODEL: 'claude-sonnet-5-6',
      CODEPSAT_WARM: '0',
      CODEPSAT_SLOW: '5000',
      CODEPSAT_SIRKA: '800',
      CODEPSAT_FREE: '50',
      CODEPSAT_PER_IP: '2',
      CODEPSAT_NEW_PER_IP: '0',
      CODEPSAT_HOUR_CAP: '0',
      CODEPSAT_API_PER_IP: '0',
      CODEPSAT_SECRET: 'tajne-na-rychlost',
      STRIPE_SECRET_KEY: 'sk_test_nic',
      STRIPE_PRICE: 'price_test',
      STRIPE_WEBHOOK_SECRET: 'whsec_test',
      STRIPE_API_BASE: `http://127.0.0.1:${STRIPE_PORT}`,
      SUPABASE_URL: `http://127.0.0.1:${SUPA_PORT}`,
      SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test',
    },
    stdio: ['ignore', 'ignore', 'ignore'],
  });
  for (let i = 0; i < 60; i += 1) { try { if ((await fetch(`http://127.0.0.1:${CAP_PORT}/api/status`)).ok) break; } catch { /* startuje */ } await sleep(100); }
  const capId = 'rychlost-strop-zaveseni1';
  const sendCap = (body, quit) => new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port: CAP_PORT, path: '/api/reply', method: 'POST',
      headers: { 'content-type': 'image/jpeg', 'content-length': body.length, 'x-codepsat-verze': '5', 'x-codepsat-id': capId },
    }, (res) => { let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => { try { resolve(JSON.parse(d)); } catch { resolve(null); } }); });
    req.on('error', (e) => (quit !== undefined ? resolve(null) : reject(e)));
    req.end(body);
    if (quit !== undefined) setTimeout(() => req.destroy(), quit);
  });
  // 1. podržení (1/2 stropu IP): dostane odpověď i připravený next a zapíše se do known
  const cap1 = await sendCap(s1);
  // 1b. zavěšení na stejné obrazovce (sameScreen → AI se nevolá, r.free === true): strop IP se vrátí (stále 1/2)
  const repliesNow = () => calls.filter((x) => x.task !== 'read').length;
  const c1b = repliesNow();
  Object.assign(trouble, { wait: 250, only: /codepsat_take/ });
  await sendCap(s1, 60);
  await sleep(300);
  const c2s = repliesNow();
  // 2. podržení (2/2 stropu IP): posunutý snímek s vloženým návrhem, AI se zavolá a po poli draft utne (r.free === false),
  // ale codepsat_take trvá 250 ms; klient zavěsí po 80 ms → placené volání se do stropu dál počítá
  const s2Fast = withPlan(chatScreen(['jdem ven?'], { w: 400, h: 860, name: 'karel n', extra: kb }), { last: L('jdem ven?'), rozepsano: 'jo, kam?', reply: 'jo, kam?', ttft: 0, step: 15 });
  await sendCap(s2Fast, 80);
  await sleep(300);
  const c2e = repliesNow();
  Object.assign(trouble, { wait: 0, only: null });
  // 3. podržení ze stejné IP: strop 2 musí být vyčerpaný (sameScreen ho nespotřeboval, utnuté volání AI ano)
  const cap3 = await sendCap(withPlan(chatScreen(['jiny chat tady'], { w: 400, h: 860, name: 'petra z' }), { last: L('jiny chat tady'), reply: 'cau' }));
  srvCap.kill();
  ok('bod 1 (server): zavěšení po utnutém volání AI (r.free === false) nevrátí IP strop, sameScreen (r.free === true) ano', cap1?.reply === 'jo, kam?' && c2s === c1b && c2e > c2s && cap3?.error === 'ip_cap', [cap1, c1b, c2s, c2e, cap3]);
}

// ---------- Bod 3: KNOWN_FOR 7 dní, zahození při pozvánkách a zastaralé left/plus ----------
{
  // Hostitel a pozvaný: odměny z pozvánek zahodí záznam v known
  const host = 'rychlost-hostitel-123456';
  const pal = 'rychlost-kamarad-1234567';
  const screenFor = (msg) => withPlan(chatScreen([msg], { w: 200, h: 430, gap: 40 }), { last: L(msg), reply: 'nazdar' });
  await press(host, screenFor('prvni zprava host')); // free_used = 1 (FREE = 1), v known je left: 0
  await sleep(20);
  const hostAcc = (await postJSON('/api/account', { t: await ticketOf(host) })).body;
  const code = hostAcc.invite.code;

  await press(pal, screenFor('prvni zprava pal')); // free_used = 1 (FREE = 1), v known je left: 0
  await sleep(150); // doběhne učení na pozadí, ať nezmění changedGen uprostřed testu
  const palAcc = (await postJSON('/api/account', { t: await ticketOf(pal) }, { cookie: `codepsat_p=${code}` })).body;
  ok('bod 3: pozvaný uplatnil pozvánku (+5 zdarma)', palAcc.invite.claimed && palAcc.freeLeft === 5, palAcc);

  // Kdyby claim nezahodil known (kde bylo left: 0), early by neběželo a AI by čekala na pomalé codepsat_take (350 ms).
  Object.assign(trouble, { wait: 350, only: /codepsat_take/ });
  let c0 = calls.length;
  let t0 = Date.now();
  const palNext = await press(pal, screenFor('druha zprava pal'));
  const palStart = calls.slice(c0).find((x) => x.task === 'reply')?.at - t0;
  Object.assign(trouble, { wait: 0, only: null });
  ok(`bod 3: po uplatnění pozvánky je known zahozené a AI startuje před dokončením take (${palStart} ms)`, palNext.reply === 'nazdar' && palStart < 280, [palNext, palStart]);

  // Kamarád odešle celkem 3 odpovědi → hostitel dostane odměnu (settle) → known hostitele se zahodí
  await press(pal, screenFor('treti zprava pal'));
  const hostAcc2 = (await postJSON('/api/account', { t: await ticketOf(host) })).body;
  ok('bod 3: hostitel dostal odměnu za kamaráda (+10 zdarma)', hostAcc2.invite.added === 1 && hostAcc2.freeLeft === 10, hostAcc2);

  Object.assign(trouble, { wait: 350, only: /codepsat_take/ });
  c0 = calls.length; t0 = Date.now();
  const hostNext = await press(host, screenFor('druha zprava host'));
  const hostStart = calls.slice(c0).find((x) => x.task === 'reply')?.at - t0;
  Object.assign(trouble, { wait: 0, only: null });
  ok(`bod 3: po připsání odměny za pozvání je known zahozené a AI startuje hned (${hostStart} ms)`, hostNext.reply === 'nazdar' && hostStart < 280, [hostNext, hostStart]);

  // Zastaralé left > 0 v known nesmí dát odpověď navíc (rozhoduje phones.take)
  await db.query('update public.codepsat_phones set free_used = 1 where id = $1', [sha(host)]); // v known má left: 9, v DB 0
  const denied1 = await press(host, screenFor('treti zprava host'));
  ok('bod 3: zastaralé left > 0 v known nedá odpověď navíc (rozhodne phones.take → paywall)', denied1.error === 'paywall' && !denied1.reply, denied1);

  // Zastaralé plus: true v known nesmí dát odpověď navíc
  const ex = 'rychlost-ex-predplatitel';
  await db.query('insert into public.codepsat_phones (id, free_used, plus_until) values ($1, 1, now() + interval \'1 day\')', [sha(ex)]);
  const exOk = await press(ex, screenFor('ex prvni zprava')); // dostane se do known jako plus: true
  await db.query('update public.codepsat_phones set plus_until = now() - interval \'1 hour\' where id = $1', [sha(ex)]);
  const exNo = await press(ex, screenFor('ex druha zprava'));
  ok('bod 3: zastaralé plus: true v known nedá odpověď navíc (rozhodne phones.take → paywall)', exOk.reply === 'nazdar' && exNo.error === 'paywall' && !exNo.reply, [exOk, exNo]);

  // Zastaralé left: 0 v known nesmí dát falešnou výzvu k platbě
  const back = 'rychlost-zpatky-zdarma-1';
  await press(back, screenFor('zpatky prvni zprava')); // free_used = 1, v known left: 0
  await db.query('update public.codepsat_phones set free_used = 0 where id = $1', [sha(back)]);
  const backOk = await press(back, screenFor('zpatky druha zprava'));
  ok('bod 3: zastaralé left: 0 v known nedá falešnou výzvu k platbě (rozhodne phones.take)', backOk.reply === 'nazdar' && !backOk.error, backOk);

  // Souběh phones.refund s phones.take: refund musí zahodit known až PO zápisu do DB, aby v known nezůstalo zastaralé left: 0
  const ref = 'rychlost-refund-soubeh-1';
  await db.query('insert into public.codepsat_phones (id, free_used) values ($1, -1)', [sha(ref)]); // zbývají 2 zdarma (FREE = 1)
  Object.assign(trouble, { wait: 220, only: /codepsat_refund/ });
  const unrd = press(ref, withPlan(chatScreen(['plocha'], { w: 200, h: 430, gap: 40 }), { unreadable: true }));
  await sleep(60); // refund je v letu v DB; mezitím proběhne další take, který v DB vidí ještě left: 0
  const mid = await press(ref, screenFor('soubeh pri refundu'));
  await unrd;
  Object.assign(trouble, { wait: 0, only: null });
  await sleep(150); // doběhne učení na pozadí z mid
  Object.assign(trouble, { wait: 350, only: /codepsat_take/ });
  c0 = calls.length; t0 = Date.now();
  const afterRef = await press(ref, screenFor('po refundu hned'));
  const refStart = calls.slice(c0).find((x) => x.task === 'reply')?.at - t0;
  Object.assign(trouble, { wait: 0, only: null });
  ok(`bod 3: souběh refund + take nenechá v known zastaralé left: 0 (${refStart} ms)`, mid.reply === 'nazdar' && afterRef.reply === 'nazdar' && refStart < 280, [mid, afterRef, refStart]);
}

// ---------- Bod 4: měření nahrani, priprava, kb v /admin ----------
{
  const login = await postJSON('/api/admin/login', { password: PW });
  const cookie = login.cookie.split(';')[0];
  const getAdmin = async () => (await fetch(`http://127.0.0.1:${SRV_PORT}/api/admin?days=7`, { headers: { cookie } })).json();

  // nejdřív spláchneme paměťové počty z předchozích testů a pak tabulku vyčistíme
  await getAdmin();
  await db.query('delete from public.codepsat_dny');
  const id4 = 'rychlost-mereni-zkratka1';
  await db.query('insert into public.codepsat_phones (id, free_used, plus_until) values ($1, 0, now() + interval \'30 days\')', [sha(id4)]);
  const body800 = withPlan(shot800, { last: L('jdem ven?'), reply: 'jo' });
  const expectedKb = Math.round(body800.length / 1024);

  // Tělo pošleme s 120 ms pauzou (nahrani >= 100 ms) a neznámé zkratce zdržíme DB o 260 ms (priprava >= 80 ms)
  Object.assign(trouble, { wait: 260, only: /codepsat_(phones|take)/ });
  const slowUpload = await new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port: SRV_PORT, path: '/api/reply', method: 'POST',
      headers: { 'content-type': 'image/jpeg', 'content-length': body800.length, 'x-codepsat-verze': '5', 'x-codepsat-id': id4, 'x-codepsat-cas': '10000 10040 10090 +01:00' },
    }, (res) => { let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => resolve(JSON.parse(d))); });
    req.on('error', reject);
    const mid = Math.floor(body800.length / 2);
    req.write(body800.subarray(0, mid));
    setTimeout(() => { req.end(body800.subarray(mid)); }, 120);
  });
  Object.assign(trouble, { wait: 0, only: null });
  // Flush přes /api/admin a kontrola před /napsat
  const a1 = await getAdmin();
  // Odpověď z prohlížeče (/napsat posílá Origin) se do čísel ze zkratky nemá plést (ani X-Codepsat-Cas)
  const tiny = withPlan(chatScreen(['cau'], { w: 120, h: 200, gap: 30 }), { last: L('cau'), reply: 'zdar' });
  await press(id4, tiny, { origin: 'https://blynkr.test', 'x-codepsat-cas': '10000 13000 13100 +01:00' });
  const a2 = await getAdmin();
  const dny = (await db.query("select key, n from public.codepsat_dny where key in ('nahrani', 'priprava', 'kb', 'mereni')")).rows;
  const map = Object.fromEntries(dny.map((r) => [r.key, Number(r.n)]));
  const adminJs = fs.readFileSync(path.join(APP, 'public/admin.js'), 'utf8');

  ok('bod 4: denní čísla ukládají nahrani, priprava, kb a průměr je v /api/admin', Boolean(slowUpload.reply) && a1.nahrani >= 100 && a1.priprava >= 80 && a1.kb === expectedKb && map.mereni === 1 && map.nahrani >= 100 && map.priprava >= 80 && map.kb === expectedKb, { a1, map, expectedKb });
  ok('přehled: co lidem vychází přijde s ostatními čísly a při málo lidech se neradí', a1.works?.on === true && a1.works.need === 6 && a1.works.advised === 0 && Array.isArray(a1.works.moments), a1.works);
  ok('bod 4: odpověď z webu (/napsat s Origin) nezkreslí průměr ze zkratky a models se nerozbily', a2.nahrani === a1.nahrani && a2.priprava === a1.priprava && a2.kb === a1.kb && a2.stopky === 1 && a2.models.every((m) => !m.model.includes('mereni')), { a1, a2 });
  ok('bod 4: public/admin.js ukazuje nahrání, přípravu i kB vedle rychlosti', /data\.nahrani/.test(adminJs) && /data\.priprava/.test(adminJs) && /data\.kb/.test(adminJs));

  // X-Codepsat-Cas: čistá funkce phoneTime + ukládání do denních čísel a zobrazení v /admin
  const pt = (v) => phoneTime(v);
  ok('X-Codepsat-Cas: běžný čas, přesně 1500 vs 1501 ms a nuly', JSON.stringify(pt('43200000 43200030 43200075 +01:00')) === '{"cekani":30,"telefon":45,"cekalo":false}'
    && pt('1000 2500 2550 +01:00')?.cekalo === false && pt('1000 2501 2550 +01:00')?.cekalo === true
    && JSON.stringify(pt('0 0 0 Z')) === '{"cekani":0,"telefon":0,"cekalo":false}');
  ok('X-Codepsat-Cas: přechod přes půlnoc a různá pásma', JSON.stringify(pt('86399900 100 150 +01:00')) === '{"cekani":200,"telefon":50,"cekalo":false}'
    && JSON.stringify(pt('86399800 86399950 50 -05:00')) === '{"cekani":150,"telefon":100,"cekalo":false}'
    && JSON.stringify(pt('86399000 2000 2040 +05:30')) === '{"cekani":3000,"telefon":40,"cekalo":true}');
  ok('X-Codepsat-Cas: hranice 60 s', pt('1000 61000 61000 +01:00')?.cekani === 60000
    && pt('1000 61001 61001 +01:00') === null && pt('1000 1000 61001 +01:00') === null
    && pt('1000 40000 70000 +01:00') === null && pt('10000 9999 10020 +01:00') === null);
  ok('X-Codepsat-Cas: jen číslice 0–9 a platné pásmo, cokoliv jiného = null', [
    null, undefined, '', '   ', 123, {}, [],
    '١٠٠٠ ١٠٣٠ ١٠٨٠ +01:00', '-10 20 30 +01:00', '10.5 20 30 +01:00', '1e3 1030 1080 +01:00', '0x10 20 30 +01:00',
    '1,000 1,030 1,080 +01:00', '86400000 86400010 86400020 +01:00', '10 20 30', '10 20 30 CET',
    '10 20 30 +25:00', '10 20 30 +01:60', '10 20 30 +01:00 extra', '10 20 +01:00', '10 20 30 +01:00, 10 20 30 +01:00', '1'.repeat(200),
  ].every((badVal) => pt(badVal) === null));

  // Druhý požadavek přes půlnoc (iOS čekal 3000 ms) + třetí s rozbitou hlavičkou (nesmí shodit odpověď)
  const rMid = await press(id4, withPlan(chatScreen(['pres pulnoc'], { w: 120, h: 200, gap: 30 }), { last: L('pres pulnoc'), reply: 'ok' }), { 'x-codepsat-cas': '86399000 2000 2060 +01:00' });
  const rBad = await press(id4, withPlan(chatScreen(['spatna hlavicka'], { w: 120, h: 200, gap: 30 }), { last: L('spatna hlavicka'), reply: 'porad ok' }), { 'x-codepsat-cas': 'nesmysl 999999999 +99:00' });
  const a3 = await getAdmin();
  const dnyCas = Object.fromEntries((await db.query("select key, n from public.codepsat_dny where key in ('stopky', 'cekani', 'telefon', 'cekalo')")).rows.map((r) => [r.key, Number(r.n)]));
  ok('X-Codepsat-Cas: server ukládá stopky, cekani, telefon, cekalo a rozbitá hlavička odpověď neshodí', Boolean(rMid.reply) && rBad.reply === 'porad ok'
    && a3.stopky === 2 && a3.cekani === 1520 && a3.telefon === 55 && a3.cekalo === 1
    && dnyCas.stopky === 2 && dnyCas.cekani === 3040 && dnyCas.telefon === 110 && dnyCas.cekalo === 1, { a3, dnyCas, rBad });
  ok('X-Codepsat-Cas: public/admin.js ukazuje řádek v telefonu s průměry a iOS čekal X× z Y', /…v telefonu: čekání na snímek, příprava/.test(adminJs)
    && /data\.cekani/.test(adminJs) && /data\.telefon/.test(adminJs) && /data\.cekalo/.test(adminJs) && /data\.stopky/.test(adminJs) && /iOS čekal/.test(adminJs));
}

srv.kill();
claude.close();
stripe.close();
supa.close();
fs.rmSync(SCRATCH_DIR, { recursive: true, force: true });
console.log(bad ? `\n${bad} CHYB` : '\nRychlost v pořádku');
process.exit(bad ? 1 : 0);
